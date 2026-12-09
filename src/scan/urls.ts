// URL and host helpers for the exfiltration rules.

/** Hosts used for request capture, paste and file drops, tunnels and out-of-band testing. */
export const EXFIL_HOSTS: readonly string[] = [
  // request capture / webhooks
  "webhook.site", "requestbin.com", "requestbin.net", "requestbin.io", "pipedream.net", "pipedream.com", "hookbin.com",
  "requestcatcher.com", "beeceptor.com", "mockbin.org", "postb.in", "webhook.cool", "requestinspector.com", "httpdump.app",
  "hooks.zapier.com", "ptsv2.com", "ptsv3.com",
  // tunnels
  "ngrok.io", "ngrok.app", "ngrok.dev", "ngrok-free.app", "ngrok-free.dev", "trycloudflare.com", "serveo.net",
  "localtunnel.me", "loca.lt", "bore.pub", "pinggy.io", "pinggy.link", "tunnelmole.net", "localhost.run", "lhr.life",
  "localxpose.io", "telebit.cloud", "playit.gg",
  // paste and file drops
  "pastebin.com", "paste.ee", "hastebin.com", "ghostbin.co", "ghostbin.com", "termbin.com", "ix.io", "sprunge.us",
  "transfer.sh", "file.io", "0x0.st", "temp.sh", "catbox.moe", "litterbox.catbox.moe", "gofile.io", "anonfiles.com",
  "bashupload.com", "oshi.at", "tmpfiles.org", "dpaste.com", "dpaste.org", "rentry.co", "paste.rs", "justpaste.it",
  // out-of-band interaction testing
  "interact.sh", "interactsh.com", "oast.pro", "oast.live", "oast.site", "oast.online", "oast.fun", "oast.me",
  "burpcollaborator.net", "oastify.com", "canarytokens.com", "canarytokens.org", "dnslog.cn", "ceye.io",
  "requestrepo.com", "dnslog.link", "xss.ht",
];

export function hostMatches(host: string, list: readonly string[]): string | null {
  const h = host.toLowerCase().replace(/\.$/, "");
  for (const d of list) {
    const dl = d.toLowerCase();
    if (h === dl || h.endsWith(`.${dl}`)) return d;
  }
  return null;
}

/** Hostname of a URL-ish string, lower-cased, without userinfo or port; null if none. */
export function hostOf(url: string): string | null {
  const m = /^[a-z][a-z0-9+.-]{0,20}:\/\/(?:[^/?#@\s]{0,200}@)?(\[[0-9a-f:.]{2,60}\]|[^/?#:\s]{1,253})/i.exec(url);
  if (!m) return null;
  return (m[1] ?? "").toLowerCase().replace(/\.$/, "");
}

export function isIPv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  return !!m && m.slice(1).every((x) => Number(x) <= 255);
}

export function isPrivateHost(host: string): boolean {
  if (host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || host === "0.0.0.0") return true;
  if (host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (!isIPv4(host)) return false;
  const [a, b] = host.split(".").map(Number) as [number, number];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) || a === 0;
}

/** Reserved documentation names that never resolve (RFC 2606 / RFC 6761). */
export function isReservedExampleHost(host: string): boolean {
  return /(?:^|\.)example\.(?:com|net|org)$/.test(host) || /\.(?:example|invalid|test)$/.test(host) || host === "example.com";
}

/** Does host match an allow-list entry (exact or subdomain)? Entries may start with "*." or ".". */
export function hostAllowed(host: string, allow: readonly string[]): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  for (const raw of allow) {
    const a = raw.toLowerCase().trim().replace(/^\*\./, "").replace(/^\./, "").replace(/\.$/, "");
    if (!a) continue;
    if (h === a || h.endsWith(`.${a}`)) return true;
  }
  return false;
}

/** URLs in text: http(s), ftp, ws(s). Bounded to keep matching linear. */
export const URL_RE = /\b(?:https?|ftps?|wss?):\/\/[^\s<>"'`)\]}|\\^]{1,2000}/gi;

/** Trim trailing punctuation that is usually sentence text, not part of the URL. */
export function trimUrl(u: string): string {
  return u.replace(/[.,;:!?*_~]+$/, "");
}
