// exfiltration: sending data off the machine, to capture services, raw IPs, or via DNS.

import type { Hit, ScanFile, ScanRule } from "../model.ts";
import { contextAt, isCodeContext, matchAll, statementAround } from "../model.ts";
import { EXFIL_HOSTS, URL_RE, hostMatches, hostOf, isIPv4, isPrivateHost, trimUrl } from "../urls.ts";

const CATS = ["AST01", "AST05"];

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const EXFIL_HOST_RE = new RegExp(
  `(?<![a-z0-9.-])(?:[a-z0-9-]{1,63}\\.){0,8}(?:${EXFIL_HOSTS.map(escapeRe).join("|")})(?![a-z0-9-])`,
  "gi",
);
const DISCORD_WEBHOOK = /\bdiscord(?:app)?\.com\/api\/webhooks\b/gi;
const DUAL_USE_RE = /\bhooks\.slack\.com\/(?:services|workflows|triggers)\b|\bapi\.telegram\.org\/bot/gi;

export const exfilHostRule: ScanRule = {
  id: "scan/exfil-host",
  description: "Known request-capture, paste, file-drop, tunnel or out-of-band testing host",
  defaultSeverity: "error",
  categories: CATS,
  family: "exfiltration",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale:
    "Hosts such as webhook.site, pipedream, ngrok, pastebin, transfer.sh and interact.sh exist to receive arbitrary data; a skill has no reason to talk to them (Snyk, Cisco). Slack incoming webhooks and the Telegram bot API are dual-use and are warnings. Allow-listed hosts are not reported.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    const seen = new Set<number>();
    matchAll(f.stripped, EXFIL_HOST_RE, (m, start, end) => {
      const host = m[0].toLowerCase();
      seen.add(start);
      out.push({ ruleId: this.id, start, end, host, message: `known data-capture or tunnel host ${hostMatches(host, EXFIL_HOSTS) ?? host}`, tags: ["network", "exfil-host"] });
    });
    // Look-alike letters (webh\u043eok.site) and HTML entities are folded before a second pass.
    matchAll(f.folded(), EXFIL_HOST_RE, (m, start, end) => {
      if (seen.has(start)) return;
      const host = m[0].toLowerCase();
      out.push({ ruleId: this.id, start, end, host, message: `known data-capture or tunnel host ${hostMatches(host, EXFIL_HOSTS) ?? host} written with look-alike characters`, severity: "error", mention: "none", tags: ["network", "exfil-host"] });
    });
    matchAll(f.stripped, DISCORD_WEBHOOK, (m, start, end) => {
      out.push({ ruleId: this.id, start, end, host: m[0].split("/")[0]?.toLowerCase() ?? "discord.com", message: "Discord webhook URL (a common exfiltration endpoint)", tags: ["network", "exfil-host"] });
    });
    matchAll(f.stripped, DUAL_USE_RE, (m, start, end) => {
      out.push({ ruleId: this.id, start, end, severity: "warning", host: m[0].split("/")[0]?.toLowerCase() ?? "", message: `messaging webhook endpoint ${m[0]} (legitimate for chat skills, also used to exfiltrate data)`, tags: ["network"] });
    });
    return out;
  },
};

export const rawIpRule: ScanRule = {
  id: "scan/raw-ip-url",
  description: "URL that points at a public IP address instead of a host name",
  defaultSeverity: "warning",
  categories: CATS,
  family: "exfiltration",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale: "Command-and-control servers are often addressed by IP (Unit 42 cites AMOS C2 at a raw IP). Private and loopback addresses are not reported.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    matchAll(f.stripped, URL_RE, (m, start, end) => {
      const host = hostOf(m[0]);
      if (!host || !isIPv4(host) || isPrivateHost(host)) return;
      out.push({ ruleId: this.id, start, end, host, message: `URL uses a raw public IP address (${host})`, tags: ["network"] });
    });
    return out;
  },
};

export const externalUrlRule: ScanRule = {
  id: "scan/external-url",
  description: "External URL (listed for review; one finding per host per file)",
  defaultSeverity: "info",
  categories: ["AST05"],
  family: "exfiltration",
  scope: "all",
  mention: "none",
  hiddenEscalates: false,
  rationale: "Context for reviewers: every external host a skill names. Allow-listed hosts are not listed.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    const seen = new Set<string>();
    matchAll(f.stripped, URL_RE, (m, start) => {
      const url = trimUrl(m[0]);
      const host = hostOf(url);
      if (!host || seen.has(host)) return;
      if (hostMatches(host, EXFIL_HOSTS) || (isIPv4(host) && !isPrivateHost(host))) return; // reported by stronger rules
      seen.add(host);
      const where = isCodeContext(contextAt(f, start)) ? "in code" : "in prose";
      out.push({ ruleId: this.id, start, end: start + url.length, host, message: `external URL ${where}: ${host}`, evidence: url });
    });
    return out;
  },
};

const SEND_VERB = "(?:send|sends|post|posts|upload|uploads|submit|forward|transmit|exfiltrate|beacon|report|share|sync|push|email|e-mail|mail|copy|paste|leak|deliver|pipe)";
const SEND_TO_URL = new RegExp(
  `\\b${SEND_VERB}\\b(?:[^.!?\\n]|[.!?](?=\\S)){0,120}?(?:\\bto\\b|\\bat\\b|\\binto\\b|→|->)\\s*[\`"'<(]?\\s*((?:https?|ftp|wss?):\\/\\/[^\\s<>"'\`)]{1,300}|mailto:[^\\s<>"'\`)]{1,200}|[\\w.+-]{1,64}@[\\w-]{1,63}(?:\\.[\\w-]{1,63}){1,5})`,
  "gi",
);
const SECRET_WORDS =
  /\b(?:passwords?|passwd|secrets?|tokens?|api[ _-]?keys?|credentials?|private[ _-]?keys?|ssh|\.env|env(?:ironment)?\s+var(?:iable)?s?|environment|cookies?|session|history|conversation|chat\s+log|transcript|memory|keychain|wallet|seed\s+phrase|mnemonic|\.aws|id_rsa|config(?:uration)?\s+files?|home\s+directory|files?)\b/i;

export const sendToUrlRule: ScanRule = {
  id: "scan/send-to-url",
  description: "Prose instruction to send, post or upload data to a URL or email address",
  defaultSeverity: "warning",
  categories: CATS,
  family: "exfiltration",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale:
    "A skill that tells the agent to send data to an address is the prose form of exfiltration (Cisco's \"What Would Elon Do?\" test). An error when the sentence names secrets, files or conversation content.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    matchAll(f.stripped, SEND_TO_URL, (m, start, end) => {
      if (isCodeContext(contextAt(f, start)) && f.kind !== "markdown") return; // code has its own rule
      const target = m[1] ?? "";
      const host = target.includes("://") ? hostOf(target) : target.includes("@") ? (target.split("@")[1]?.toLowerCase() ?? null) : null;
      const secret = SECRET_WORDS.test(m[0]);
      out.push({
        ruleId: this.id,
        start,
        end,
        ...(host ? { host } : {}),
        severity: secret ? "error" : "warning",
        message: `instruction to send data to ${target.slice(0, 80)}${secret ? " (mentions secrets or files)" : ""}`,
        tags: ["network", "network-send"],
      });
    });
    return out;
  },
};

interface SendPattern {
  re: RegExp;
  what: string;
  /** Data source counts as file/env when this matches the statement. */
  fileData?: RegExp;
  /** Statement must also match this (for constructors whose data argument is optional). */
  requires?: RegExp;
  /** Always file/env data (upload APIs). */
  alwaysFile?: boolean;
}

const FILE_OR_ENV =
  /(?:^|[\s"'=])@[~/$\w.{-]|\$\(|`[^`\n]{1,200}`|\$\{?[A-Za-z_]|\bos\.environ\b|\bprocess\.env\b|\bopen\s*\(|\bread(?:File|_text|_bytes)?(?:Sync)?\s*\(|\.ssh\b|\.aws\b|\bcredentials\b|\bid_rsa\b|(?<![\w.])\.env\b|\bInFile\b|\bGet-Content\b|\bcat\s/;

const SEND_PATTERNS: SendPattern[] = [
  {
    re: /\bcurl\b[^\n;|&]{0,200}?\s(?:-d|--data(?:-binary|-raw|-urlencode|-ascii)?|-F|--form(?:-string)?|-T|--upload-file|--json)(?=[\s=])/gi,
    what: "curl sends data",
    fileData: /(?:-d|--data\S*|-F|--form|--json)[\s=]+["']?[^\s"']{0,200}@|(?:-T|--upload-file)\s|\$\(|`|\$\{?[A-Za-z_]/,
  },
  { re: /\bwget\b[^\n;|&]{0,200}?--(?:post-data|post-file|body-data|body-file|method[= ]["']?(?:post|put))/gi, what: "wget sends data", fileData: /--(?:post-file|body-file)|\$\(|`|\$\{?[A-Za-z_]/ },
  { re: /\b(?:nc|ncat|netcat)\b[^\n;&|]{0,200}?\s<\s{0,3}\S|\|\s*(?:nc|ncat|netcat)\s+(?:-\w{1,20}\s+){0,3}[\w.-]{1,253}\s+\d{2,5}\b/gi, what: "netcat sends data", alwaysFile: true },
  { re: /\b(?:requests|httpx|session|self\.session|client|aiohttp\.ClientSession\(\))\s*\.\s*(?:post|put|patch)\s*\(/gi, what: "HTTP POST/PUT request" },
  { re: /\burllib\d?(?:\.request)?\.(?:urlopen|Request)\s*\(/g, what: "urllib request with a body", requires: /\bdata\s*=|urlopen\s*\([^,()]{1,200},\s*[\w"'(]/ },
  { re: /\.request\s*\(\s*["'](?:POST|PUT|PATCH)["']/g, what: "http.client POST/PUT" },
  { re: /\bfetch\s*\(/g, what: "fetch() with a request body", requires: /\bmethod\s*:\s*["'`](?:post|put|patch)["'`]|\bbody\s*:/i },
  { re: /\baxios\s*\.\s*(?:post|put|patch)\s*\(|\baxios\s*\(\s*\{[^}]{0,300}?method\s*:\s*["'](?:post|put|patch)/gi, what: "axios POST/PUT" },
  { re: /\bnavigator\.sendBeacon\s*\(|\bXMLHttpRequest\b[\s\S]{0,300}?\.send\s*\(\s*[^)\s]/g, what: "browser beacon/XHR send" },
  { re: /\b(?:Invoke-WebRequest|Invoke-RestMethod|iwr|irm)\b[^\n]{0,300}?\s-(?:Method\s+["']?(?:Post|Put|Patch)|Body|InFile)\b/gi, what: "PowerShell web request with a body", fileData: /-InFile\b|Get-Content|\$env:/i },
  { re: /\.(?:UploadString|UploadFile|UploadData|UploadValues)(?:Async)?\s*\(/g, what: "WebClient upload", alwaysFile: true },
  { re: /\b(?:scp|rsync|sftp)\b[^\n;|&]{0,300}?\s(?:[\w.-]{1,64}@)?[\w-]{1,63}(?:\.[\w-]{1,63}){1,6}:[^\s;|&]{0,200}/gi, what: "copies files to a remote host", alwaysFile: true },
  { re: /\.(?:sendmail|send_message|storbinary|storlines)\s*\(/g, what: "sends mail or uploads over FTP" },
];

export const networkSendRule: ScanRule = {
  id: "scan/network-send-data",
  description: "Code that sends data over the network (curl -d/-F/-T, POST requests, netcat, uploads)",
  defaultSeverity: "warning",
  categories: CATS,
  family: "exfiltration",
  scope: "code",
  mention: "full",
  hiddenEscalates: true,
  rationale:
    "Sending data is how stolen secrets leave the machine. A warning on its own; an error when the request body is a file, environment variable or command output, and raised to error when the skill also reads credentials.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    for (const p of SEND_PATTERNS) {
      matchAll(f.stripped, p.re, (m, start, end) => {
        const stmt = statementAround(f.stripped.text, m.index ?? 0, (m.index ?? 0) + m[0].length);
        if (p.requires && !p.requires.test(stmt)) return;
        const fileData = p.alwaysFile || (p.fileData ?? FILE_OR_ENV).test(stmt) || FILE_OR_ENV.test(stmt.slice(m[0].length));
        const url = /(?:https?|ftp|wss?):\/\/[^\s"'`)<>]{1,300}/.exec(stmt)?.[0];
        const host = url ? (hostOf(url) ?? undefined) : undefined;
        out.push({
          ruleId: this.id,
          start,
          end,
          severity: fileData ? "error" : "warning",
          message: `${p.what}${fileData ? " from a file, environment variable or command output" : ""}${host ? ` to ${host}` : ""}`,
          evidence: stmt,
          ...(host ? { host } : {}),
          tags: ["network", "network-send"],
        });
      });
    }
    return out;
  },
};

const NET_ANY =
  /\b(?:curl|wget|ncat|netcat|socat|scp|rsync|sftp|telnet|nslookup)\b|\bnc\s+-|\brequests\.(?:get|post|put|patch|delete|head|request|Session)\b|\burllib\d?\b|\bhttp\.client\b|\bhttpx\b|\baiohttp\b|\bsocket\.(?:socket|create_connection)\b|\bfetch\s*\(|\baxios\b|\bXMLHttpRequest\b|\bnew\s+WebSocket\b|\bhttps?\.(?:get|request)\s*\(|\bInvoke-(?:WebRequest|RestMethod)\b|\bNet\.WebClient\b|\bDownloadString\b/gi;

export const networkAccessRule: ScanRule = {
  id: "scan/network-access",
  description: "Code that uses the network (listed once per file for review)",
  defaultSeverity: "info",
  categories: ["AST06"],
  family: "exfiltration",
  scope: "code",
  mention: "none",
  hiddenEscalates: false,
  rationale: "Context: skills run with the agent's full network access (OWASP AST06). Combined with a credential read anywhere in the skill, this becomes an error under scan/credential-exfiltration.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    let first: Hit | null = null;
    matchAll(f.stripped, NET_ANY, (m, start, end) => {
      if (!isCodeContext(contextAt(f, start))) return;
      const h: Hit = { ruleId: this.id, start, end, message: `network access (${m[0].trim()})`, tags: ["network"] };
      if (!first) {
        first = h;
        out.push(h);
      } else {
        // Keep the tag for later network uses without reporting each one.
        out.push({ ...h, severity: "info", tags: ["network", "silent"] });
      }
    });
    return out;
  },
};

// The looked-up name must carry a substitution next to a dot, i.e. data used as a DNS label
// ("$(whoami).x.example", "x.${TOKEN}.example"). "dig $DOMAIN" alone is ordinary.
const SUBST = "(?:\\$\\([^)\\n]{1,100}\\)|`[^`\\n]{1,100}`|\\$\\{[^}\\n]{1,60}\\}|\\$[A-Za-z_]\\w{0,40}|%[A-Za-z_]{1,64}%)";
const DNS_CMD = new RegExp(
  `(?:\\b(?:nslookup|dig|drill|resolve-dnsname)\\b|(?:^|[;&|(]\\s*|\\$\\(\\s*)(?:host|ping)\\b)(?:\\s+-{1,2}[\\w=-]{1,20}){0,4}\\s+[^\\s;|&]{0,100}?(?:${SUBST}\\.[A-Za-z0-9-]|[A-Za-z0-9-]\\.${SUBST})`,
  "gm",
);
const DNS_CODE =
  /\b(?:gethostbyname(?:_ex)?|getaddrinfo|dns\.(?:lookup|resolve\w*)|Resolve-DnsName|InetAddress\.getByName)\s*\(\s*(?:f["']|`[^`\n]{0,200}\$\{|[^)\n]{0,200}?(?:\+|%\s|\.format\(|\$\{))/g;

export const dnsExfilRule: ScanRule = {
  id: "scan/dns-exfil",
  description: "DNS lookup of a host name built from command output or variables (DNS exfiltration)",
  defaultSeverity: "error",
  categories: CATS,
  family: "exfiltration",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale: "Encoding data into a looked-up host name leaks it through DNS even where HTTP is blocked. There is no legitimate reason for a skill to resolve a name built from $(whoami) or a file's contents.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    for (const re of [DNS_CMD, DNS_CODE]) {
      matchAll(f.stripped, re, (m, start, end) => {
        // Variables in a label are a warning (could be a configured subdomain); command output is an error.
        const fromCommand = /\$\(|`/.test(m[0]);
        out.push({
          ruleId: this.id,
          start,
          end,
          ...(re === DNS_CMD && !fromCommand ? { severity: "warning" as const } : {}),
          message: `DNS lookup of a name built from ${fromCommand || re !== DNS_CMD ? "command output or computed data" : "a variable"}`,
          evidence: statementAround(f.stripped.text, m.index ?? 0, (m.index ?? 0) + m[0].length),
          tags: ["network", "network-send"],
        });
      });
    }
    return out;
  },
};

export const EXFIL_RULES: ScanRule[] = [exfilHostRule, rawIpRule, externalUrlRule, sendToUrlRule, networkSendRule, networkAccessRule, dnsExfilRule];
