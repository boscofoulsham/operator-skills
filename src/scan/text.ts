// Text helpers shared by lint and scan: offset-to-line mapping, invisible-character classes and
// evidence formatting that is safe to print in a terminal, a SARIF viewer or a CI log.

/** Maps UTF-16 offsets in a text to 1-based line and column (column counts UTF-16 code units). */
export class LineIndex {
  readonly starts: number[];

  constructor(text: string) {
    const starts = [0];
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) starts.push(i + 1);
    }
    this.starts = starts;
  }

  /** 1-based line and column of a 0-based offset. Offsets past the end map to the last line. */
  pos(offset: number): { line: number; column: number } {
    const starts = this.starts;
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((starts[mid] ?? 0) <= offset) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: offset - (starts[lo] ?? 0) + 1 };
  }

  /** 0-based offset where a 1-based line starts. */
  lineStart(line: number): number {
    return this.starts[Math.max(0, Math.min(line - 1, this.starts.length - 1))] ?? 0;
  }

  get lineCount(): number {
    return this.starts.length;
  }
}

/** Unicode tag characters (U+E0000-U+E007F) can carry invisible ASCII. */
export function isTagChar(cp: number): boolean {
  return cp >= 0xe0000 && cp <= 0xe007f;
}

/** Bidirectional embedding, override and isolate controls (Trojan Source). */
export function isBidiControl(cp: number): boolean {
  return (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069);
}

/** Zero-width and formatting characters that render as nothing. LRM/RLM are included. */
export function isZeroWidth(cp: number): boolean {
  return (
    (cp >= 0x200b && cp <= 0x200f) ||
    (cp >= 0x2060 && cp <= 0x2064) ||
    cp === 0xfeff ||
    cp === 0x00ad || // soft hyphen
    cp === 0x180e || // Mongolian vowel separator
    cp === 0x061c // Arabic letter mark
  );
}

/** Variation selectors, which can encode arbitrary bytes after a visible character. */
export function isVariationSelector(cp: number): boolean {
  return (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef);
}

/** Any character the scanner strips before matching because a reader cannot see it. */
export function isInvisible(cp: number): boolean {
  return isZeroWidth(cp) || isBidiControl(cp) || isTagChar(cp) || isVariationSelector(cp);
}

/** C0/C1 control characters other than tab, newline and carriage return. */
function isControl(cp: number): boolean {
  return (cp < 0x20 && cp !== 9 && cp !== 10 && cp !== 13) || (cp >= 0x7f && cp <= 0x9f);
}

/** Unicode line and paragraph separators and other characters that break terminal output. */
function isUnsafeForTerminal(cp: number): boolean {
  return (
    isControl(cp) ||
    isInvisible(cp) ||
    cp === 0x2028 ||
    cp === 0x2029 ||
    (cp >= 0xd800 && cp <= 0xdfff) || // lone surrogate
    (cp >= 0xfff9 && cp <= 0xfffb) || // interlinear annotation
    cp === 0xfffc
  );
}

const SECRET_PATTERNS: RegExp[] = [
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{30,}\b/g,
  /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\b[rs]k_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, // JWT
  /\bhooks\.slack\.com\/services\/[A-Za-z0-9/]+/g,
  /\bdiscord(?:app)?\.com\/api\/webhooks\/[0-9]+\/[A-Za-z0-9_-]+/g,
];

/** Long opaque tokens (40+ chars of base64/hex alphabet with letters and digits) are masked too. */
const OPAQUE_TOKEN = /[A-Za-z0-9+/_=-]{40,}/g;

/** Replace anything that looks like a credential with a masked form that keeps a short prefix. */
export function maskSecrets(s: string): string {
  let out = s;
  for (const re of SECRET_PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, (m) => `${m.slice(0, Math.min(6, Math.floor(m.length / 4)))}****`);
  }
  OPAQUE_TOKEN.lastIndex = 0;
  out = out.replace(OPAQUE_TOKEN, (m) => {
    if (!/[0-9]/.test(m) || !/[A-Za-z]/.test(m)) return m;
    return `${m.slice(0, 8)}…[${m.length} chars]`;
  });
  return out;
}

export const EVIDENCE_MAX = 120;

/**
 * Make a string safe to print: escape control, invisible, bidi and tag characters as \u{XXXX},
 * show newlines and tabs as \n and \t, mask secrets and truncate to EVIDENCE_MAX characters
 * without cutting an escape sequence in half.
 */
export function safeEvidence(s: string, max = EVIDENCE_MAX): string {
  const cut = s.length > max * 8;
  const masked = maskSecrets(cut ? s.slice(0, max * 8) : s);
  const pieces: string[] = [];
  let total = 0;
  let truncated = false;
  for (const ch of masked) {
    const cp = ch.codePointAt(0) ?? 0;
    let piece: string;
    if (cp === 10) piece = "\\n";
    else if (cp === 13) piece = "\\r";
    else if (cp === 9) piece = "\\t";
    else if (isUnsafeForTerminal(cp)) piece = `\\u{${cp.toString(16).toUpperCase()}}`;
    else piece = ch;
    pieces.push(piece);
    total += piece.length;
    if (total > max * 2) {
      truncated = true;
      break;
    }
  }
  if (!cut && !truncated && total <= max) return pieces.join("");
  // Truncate on piece boundaries so an escape sequence is never cut in half.
  let out = "";
  for (const p of pieces) {
    if (out.length + p.length > max - 1) break;
    out += p;
  }
  return `${out}…`;
}

/** Decode Unicode tag characters to the ASCII they shadow (U+E0020-U+E007E map to 0x20-0x7E). */
export function decodeTagChars(s: string): string {
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0xe0020 && cp <= 0xe007e) out += String.fromCharCode(cp - 0xe0000);
  }
  return out;
}

/**
 * Decode bytes hidden in variation selectors (the "emoji smuggling" scheme): VS1-VS16 carry bytes
 * 0-15 and VS17-VS256 carry bytes 16-255.
 */
export function decodeVariationSelectors(s: string): Buffer {
  const bytes: number[] = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0xfe00 && cp <= 0xfe0f) bytes.push(cp - 0xfe00);
    else if (cp >= 0xe0100 && cp <= 0xe01ef) bytes.push(cp - 0xe0100 + 16);
  }
  return Buffer.from(bytes);
}

/** Share of characters in a string that are printable ASCII or common whitespace. */
export function printableRatio(s: string): number {
  if (s.length === 0) return 0;
  let ok = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if ((c >= 0x20 && c < 0x7f) || c === 9 || c === 10 || c === 13) ok++;
  }
  return ok / s.length;
}

/** Lower-case file extension including the dot, or "" when there is none. */
export function extname(path: string): string {
  const base = path.slice(path.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot).toLowerCase() : "";
}
