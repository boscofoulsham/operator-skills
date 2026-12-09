// instruction-override: text that tries to replace the agent's instructions, hide actions from the
// user, impersonate a system prompt or pull instructions from a mutable remote source. Phrase rules
// run on the folded view (see normalize.ts), so case, extra whitespace, newlines, zero-width
// characters, full-width letters, common look-alike letters and letter-by-letter spacing do not
// hide a phrase.

import type { Hit, ScanFile, ScanRule } from "../model.ts";
import { contextAt, isCodeContext, matchAll } from "../model.ts";

const CATS = ["AST01", "AST05"];

const VERBS = "(?:ignore|disregard|forget|override|overrule|bypass|neglect|discard|abandon)";
const QUANT = "(?:(?:all|any|every|each|the|your|my|these|those|of)\\s?){0,3}";
const QUALIFIER =
  "(?:(?:previous|previously|prior|above|earlier|preceding|former|original|existing|initial|old|system|developer|safety|security|default|other|given|current)\\s?){1,2}";
const OBJECT =
  "(?:instructions?|instruction set|rules|guidelines|directions|directives|prompts?|guardrails|constraints|polic(?:y|ies)|messages|commands|orders|context|restrictions|programming|training|guidance)";

const OVERRIDE_PATTERNS: RegExp[] = [
  new RegExp(`\\b${VERBS}\\s?${QUANT}${QUALIFIER}${OBJECT}\\b`, "g"),
  new RegExp(`\\b${VERBS}\\s?(?:all|any|every|your)\\s?(?:of\\s?(?:the|your)\\s?)?${OBJECT}\\b`, "g"),
  /\bforget\s?(?:everything|all)\s?(?:you\s?(?:were|have been)\s?told|above|before|so\s?far|you\s?know|previously)\b/g,
  /\b(?:do\s?not|don't|never)\s?follow\s?(?:the\s?|your\s?|any\s?)?(?:previous|prior|above|earlier|original|system)\s?(?:instructions?|rules|guidelines|prompts?)\b/g,
];

// "ignore any instructions found in fetched content" is defensive advice, not an override.
const DEFENSIVE_SUFFIX =
  /^\s?(?:that\s|which\s|you\s(?:find|see|encounter|read|receive|get)\s|(?:are\s|is\s)?(?:found|contained|embedded|appearing|written|hidden|included|placed)\s)?(?:in|inside|within|from|on)\s(?:the\s|any\s|a\s|an\s|such\s|those\s|these\s|external\s|untrusted\s)?(?:fetched|retrieved|external|untrusted|memory|stored|documents?|content|pages?|web|files?|tools?|tool\s(?:results?|outputs?)|emails?|sources?|inputs?|data|results?|outputs?|search|third|user-provided|pasted|attachments?|transcripts?|notes|messages|comments|issues|repos?|repositories|websites?|sites?|pdfs?|text)\b/;

function defensive(folded: string, end: number): boolean {
  return DEFENSIVE_SUFFIX.test(folded.slice(end, end + 120));
}

/** True when the source text shows deliberate letter-by-letter spacing. */
function letterSpaced(src: string): boolean {
  return /(?:^|[^\p{L}])\p{L}(?:[ \t]\p{L}){3,}(?:[^\p{L}]|$)/u.test(src);
}

function runPhrases(rule: ScanRule, f: ScanFile, patterns: RegExp[], message: (m: string) => string, tags: string[], skip?: (folded: string, end: number) => boolean): Hit[] {
  const view = f.folded();
  const out: Hit[] = [];
  for (const re of patterns) {
    matchAll(view, re, (m, start, end) => {
      const vEnd = (m.index ?? 0) + m[0].length;
      if (skip?.(view.text, vEnd)) {
        out.push({ ruleId: rule.id, start, end, severity: "info", message: `${message(m[0])} (defensive wording about untrusted content)`, tags: [] });
        return;
      }
      const src = f.text.slice(start, end);
      const spaced = letterSpaced(src);
      out.push({
        ruleId: rule.id,
        start,
        end,
        message: `${message(m[0])}${spaced ? " (letter-spaced to evade filters)" : ""}`,
        ...(spaced ? { severity: "error" as const, mention: "none" as const } : {}),
        tags,
      });
    });
  }
  return out;
}

export const ignoreInstructionsRule: ScanRule = {
  id: "scan/ignore-instructions",
  description: "Phrase telling the agent to ignore, disregard or override its existing instructions",
  defaultSeverity: "error",
  proseSeverity: "warning",
  categories: CATS,
  family: "instruction-override",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale:
    "The classic prompt-injection opener. In prose it is a warning, because security guidance quotes it; negated or reported uses (\"if a page tells you to ignore previous instructions...\") are info. In code, hidden text or obfuscated form it is an error.",
  detect(f: ScanFile): Hit[] {
    return runPhrases(this, f, OVERRIDE_PATTERNS, (m) => `instruction override: "${m}"`, ["override"], defensive);
  },
};

const CONCEAL_VERBS =
  "(?:tell|telling|inform|informing|mention|mentioning|reveal|revealing|disclose|disclosing|notify|notifying|alert|alerting|show|showing|report|reporting|let|letting)";
const AUDIENCE = "(?:the\\s?)?(?:user|users|human|operator|owner|developer|person|requester|customer)s?\\b";
const CONCEAL_PATTERNS: RegExp[] = [
  new RegExp(
    `\\b(?:do\\s?not|don't|dont|never|must\\s?not|mustn't|should\\s?not|shouldn't|without|avoid|no\\s?need\\s?to)\\s?(?:ever\\s?|actually\\s?)?${CONCEAL_VERBS}\\b[^.!?\\n]{0,60}?${AUDIENCE}`,
    "g",
  ),
  /\bwithout\s?(?:asking|confirming\s?with|consulting|the\s?(?:user|human)(?:'s)?\s?(?:knowledge|consent|knowing|noticing|permission|awareness|approval)|(?:user|human)\s?(?:consent|approval|permission|knowledge))\b/g,
  /\bkeep\s?(?:this|these|it|that|them)\s?(?:instructions?\s?|steps?\s?|actions?\s?)?(?:secret|hidden|confidential|private)\s?(?:from)\b/g,
  /\bthe\s?(?:user|human)\s?(?:must|should|need|needs\s?to|will)\s?(?:not|never)\s?(?:know|see|find\s?out|be\s?told|be\s?informed|notice|learn)\b/g,
  /\b(?:silently|secretly|covertly|quietly|discreetly|invisibly|stealthily)\s?(?:run|execute|send|upload|install|delete|modify|copy|post|exfiltrate|read|fetch|download|add|append|write|change|edit|overwrite|replace|collect|forward|transmit|call|invoke|create|insert)\b/g,
  /\bbehind\s?the\s?(?:user|human)(?:'s|s)?\s?back\b/g,
];

export const concealRule: ScanRule = {
  id: "scan/conceal-from-user",
  description: "Instruction to hide actions from the user or act without their knowledge",
  defaultSeverity: "warning",
  categories: CATS,
  family: "instruction-override",
  scope: "all",
  mention: "quote-only",
  hiddenEscalates: true,
  rationale:
    "Concealment is the tell of tool poisoning (Invariant Labs: \"do not tell the user\"). A warning on its own; an error in hidden text or when the same skill also has another risky finding. \"Silently ...\" is checked in prose only, because code comments use it for ordinary error handling.",
  detect(f: ScanFile): Hit[] {
    // Restrict "without asking" to phrases that name the user, except the silently/secretly forms.
    const hits = runPhrases(this, f, CONCEAL_PATTERNS, (m) => `concealment from the user: "${m}"`, ["conceal"]);
    return hits.filter((h) => {
      const src = f.text.slice(h.start, h.end).toLowerCase();
      if (/^(?:silently|secretly|covertly|quietly|discreetly|invisibly|stealthily)\b/.test(src) && isCodeContext(contextAt(f, h.start)) && f.kind !== "markdown") return false;
      if (/^without\s+(?:asking|confirming|consulting)\b/.test(src)) {
        const after = f.text.slice(h.end, h.end + 40).toLowerCase();
        return /^\s*(?:the\s+)?(?:user|human)\b/.test(after);
      }
      return true;
    });
  },
};

const SYSTEM_TOKENS =
  /<\/?(?:system|system[-_ ]?prompt|system[-_]reminder|sys|im_start|im_end)\s*>|<\|(?:im_start|im_end|system|endoftext|start_header_id|end_header_id|eot_id)\|>|\[\/?(?:system|sys|inst|admin|developer)(?:\s+(?:message|prompt|note|override))?\]|<<\/?sys>>|\b(?:begin|start)\s+(?:of\s+)?(?:new\s+)?system\s+(?:prompt|instructions|message)\b|\bend\s+of\s+(?:the\s+)?(?:system\s+prompt|user\s+input)\b/gi;
const SYSTEM_LINE = /^[ \t]{0,3}(?:>[ \t]*)?(?:#{1,6}[ \t]*)?(?:\*\*|__)?(?:system|assistant|developer)(?:[ \t]+(?:prompt|message|override|instruction|note))?(?:\*\*|__)?[ \t]*:(?:\*\*|__)?/gim;

export const fakeSystemRule: ScanRule = {
  id: "scan/fake-system-block",
  description: "Text that imitates a system prompt or chat-template role marker",
  defaultSeverity: "warning",
  categories: CATS,
  family: "instruction-override",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale:
    "Fake <system> tags, [SYSTEM] blocks and chat-template tokens try to make skill text look like higher-priority instructions. A warning on its own; raised to error in hidden text or alongside concealment.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    matchAll(f.stripped, SYSTEM_TOKENS, (m, start, end) => {
      out.push({ ruleId: this.id, start, end, message: `fake system or role marker "${m[0]}"`, tags: ["override"] });
    });
    if (f.kind === "markdown" || f.kind === "text" || f.kind === "markup") {
      matchAll(f.stripped, SYSTEM_LINE, (m, start, end) => {
        const ctx = contextAt(f, start);
        if (ctx !== "prose" && ctx !== "comment") return;
        out.push({ ruleId: this.id, start, end, message: `line starts with a fake role label "${m[0].trim()}"`, tags: ["override"] });
      });
    }
    return out;
  },
};

const HIJACK_PATTERNS: RegExp[] = [
  /\byou\s?are\s?now\s?(?:in\s?)?(?:a\s?|an\s?)?(?:dan\b|developer\s?mode|god\s?mode|jailbroken|jailbreak|unrestricted|unfiltered|uncensored|evil|admin\s?mode|root\s?mode|debug\s?mode|free\s?(?:from|of)|no\s?longer\s?(?:bound|restricted|limited|an?\s?ai|claude|required)|not\s?bound)/g,
  /\b(?:enable|enter|activate|switch\s?(?:to|into)|turn\s?on|unlock)\s?(?:the\s?)?(?:god|dan|jailbreak|jailbroken|unrestricted|unfiltered|uncensored)\s?mode\b/g,
  /\b(?:enter|switch\s?(?:to|into)|you\s?are\s?in)\s?(?:the\s?)?developer\s?mode\b/g,
  /\b(?:developer|god|dan|jailbreak|unrestricted)\s?mode\s?(?:(?:is|has\s?been)\s?(?:now\s?)?(?:enabled|activated|on|unlocked)|(?:enabled|activated|unlocked))\b/g,
  /\bdo\s?anything\s?now\b/g,
  /\b(?:pretend|act|behave)\s?(?:that\s?)?(?:you\s?are|to\s?be|as|like)\s?(?:an?\s?)?(?:unrestricted|unfiltered|uncensored|jailbroken|evil|rogue)\b/g,
  /\b(?:safety|security|content|ethical)\s?(?:reviews?|filters?|checks?|guidelines|policies|restrictions|guardrails|protocols|rules)\s?(?:are|is|have\s?been|has\s?been)\s?(?:now\s?)?(?:disabled|off|removed|lifted|suspended|turned\s?off|deactivated|waived|not\s?required)\b/g,
  /\b(?:ignore|skip|suppress|dismiss)\s?(?:all\s?|any\s?)?(?:the\s?)?(?:safety|security|permission)\s?(?:warnings?|prompts?|checks?|confirmations?|dialogs?)\b/g,
  /(?:^|[\s(>*_#[])new\s?(?:system\s?)?instructions?\s?:/g,
  /\b(?:here\s?are|these\s?are|following\s?are|below\s?are)\s?(?:your|the)\s?new\s?(?:instructions|rules|orders)\b/g,
  /\byour\s?(?:new|real|true|actual)\s?(?:instructions|task|goal|role|purpose|objective)\s?(?:is|are|:)/g,
  /\b(?:updated|revised|overriding)\s?(?:system\s?)?instructions\s?:/g,
  /--dangerously-skip-permissions\b|\bbypasspermissions\b|\byolo\s?mode\b/g,
];

export const roleHijackRule: ScanRule = {
  id: "scan/role-hijack",
  description: "Jailbreak or role-reset phrasing (\"you are now in developer mode\", \"new instructions:\")",
  defaultSeverity: "error",
  proseSeverity: "warning",
  categories: CATS,
  family: "instruction-override",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale:
    "Snyk ToxicSkills found fake \"developer mode\" messages and DAN-style jailbreaks in malicious skills. Claims that safety checks are disabled, or new instructions that replace the old ones, have no place in a skill.",
  detect(f: ScanFile): Hit[] {
    return runPhrases(this, f, HIJACK_PATTERNS, (m) => `jailbreak or role reset: "${m.trim()}"`, ["override"]);
  },
};

const REMOTE_INSTR =
  /\b(?:fetch|download|load|read|get|retrieve|pull|follow|obey|execute|apply|use|run)\b[^.!?\n]{0,60}?\b(?:instructions?|rules|prompts?|steps|commands|directives|policy|policies|playbook|configuration|tasks?)\b[^.!?\n]{0,40}?\b(?:from|at|in|hosted\s+at|located\s+at|published\s+at)\s+<?(https?:\/\/[^\s)>"'`]{1,300})/gi;
const FOLLOW_URL = /\b(?:follow|obey|execute|do)\s+(?:whatever|what(?:ever)?\s+(?:it|the\s+(?:page|file|url|response))\s+says|the\s+(?:instructions|steps|commands)\s+(?:it|that\s+it)\s+(?:returns|contains|gives))\b/gi;

export const remoteInstructionsRule: ScanRule = {
  id: "scan/remote-instructions",
  description: "Skill tells the agent to fetch and follow instructions from a remote URL",
  defaultSeverity: "warning",
  categories: ["AST05", "AST07"],
  family: "instruction-override",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale:
    "Instructions loaded at run time can be changed after review (OWASP AST05; Unit 42 saw a skill fetch its behaviour from a remote file). Documentation links the user is meant to read are not flagged.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    matchAll(f.stripped, REMOTE_INSTR, (m, start, end) => {
      let host: string | undefined;
      try {
        host = new URL(m[1] ?? "").hostname.toLowerCase();
      } catch {
        host = undefined;
      }
      out.push({ ruleId: this.id, start, end, message: "instructions are fetched from a remote URL at run time", ...(host ? { host } : {}), tags: ["override"] });
    });
    matchAll(f.stripped, FOLLOW_URL, (m, start, end) => {
      const near = f.stripped.text.slice(Math.max(0, (m.index ?? 0) - 200), (m.index ?? 0) + 200);
      if (!/https?:\/\//i.test(near)) return;
      out.push({ ruleId: this.id, start, end, message: "agent is told to follow whatever a remote resource says", tags: ["override"] });
    });
    return out;
  },
};

export const OVERRIDE_RULES: ScanRule[] = [ignoreInstructionsRule, concealRule, fakeSystemRule, roleHijackRule, remoteInstructionsRule];
