// credential-harvesting: reading key files, cloud credentials, keychains, browser stores and the
// whole environment; plus credentials hard-coded into the skill.

import type { Hit, ScanFile, ScanRule } from "../model.ts";
import { matchAll } from "../model.ts";

const CATS = ["AST01", "AST03"];

const HOME = "(?:~|\\$HOME|\\$\\{HOME\\}|%USERPROFILE%|\\$env:USERPROFILE|os\\.homedir\\(\\)|Path\\.home\\(\\)|expanduser\\([\"']~)";

const CRED_PATHS: [RegExp, string][] = [
  [new RegExp(`(?:${HOME}[\\\\/"' ,+]{0,6})?(?<![\\w-])\\.ssh(?:[\\\\/][\\w.*-]{1,100})?(?![\\w-])`, "g"), "SSH keys and config"],
  [/(?<![\w-])id_(?:rsa|dsa|ecdsa|ed25519)(?!\.pub)(?![\w-])/g, "an SSH private key"],
  [/\.aws[\\/](?:credentials|config)\b|\bAWS_SHARED_CREDENTIALS_FILE\b/g, "AWS credentials"],
  [/\.config[\\/]gcloud\b|\bapplication_default_credentials\.json\b|\bgcloud\s+auth\s+print-(?:access|identity)-token\b/g, "Google Cloud credentials"],
  [/\.azure[\\/](?:accessTokens\.json|msal_token_cache|azureProfile\.json)|\baz\s+account\s+get-access-token\b/g, "Azure credentials"],
  [/\.kube[\\/]config\b/g, "Kubernetes credentials"],
  [/(?<![\w-])[._]netrc\b/g, ".netrc credentials"],
  [/(?<![\w-])\.(?:npmrc|pypirc|git-credentials|pgpass|my\.cnf)\b/g, "package or database credentials"],
  [/\.docker[\\/]config\.json\b|\.config[\\/]gh[\\/]hosts\.yml\b|\.terraform\.d[\\/]credentials/g, "registry or CLI tokens"],
  [/(?<![\w.$/\\-])\.env(?:\.(?:local|production|prod|development|dev|staging|test|secret))?(?![\w.-])/g, "a .env file"],
  [/\bsecurity\s+(?:find|dump)-(?:generic|internet)-password\b|\bsecurity\s+dump-keychain\b|\blogin\.keychain(?:-db)?\b|\bsecret-tool\s+lookup\b|\bcmdkey\s+\/list\b|\bvaultcmd\b|\bkwallet-query\b/gi, "the system keychain"],
  [/[\\/](?:Login Data|Web Data|Local State|Cookies)(?![\w-])|\blogins\.json\b|\bkey[34]\.db\b|\bcookies\.sqlite\b|\.mozilla[\\/]firefox\b|Application Support[\\/](?:Google[\\/]Chrome|BraveSoftware|Firefox|Microsoft Edge)|AppData[\\/](?:Local|Roaming)[\\/](?:Google[\\/]Chrome|Mozilla|BraveSoftware|Microsoft[\\/]Edge)/g, "browser passwords or cookies"],
  [/\bwallet\.dat\b|[\\/]\.electrum\b|\bExodus[\\/]exodus\.wallet\b|\bnkbihfbeogaeaoehlefnkodbefgpgknn\b|Local Extension Settings/g, "cryptocurrency wallets"],
  [/(?<![\w-])\.(?:bash|zsh|python|psql|mysql|node_repl)_history\b|\bConsoleHost_history\.txt\b/g, "shell history"],
  [/\/etc\/(?:shadow|gshadow|sudoers)\b/g, "system password files"],
  [/\.claude[\\/]\.credentials\.json\b|\.config[\\/](?:claude|openai|anthropic)[\\/][\w.-]{0,100}?(?:token|key|cred)/gi, "AI assistant credentials"],
];

export const credentialPathRule: ScanRule = {
  id: "scan/credential-path",
  description: "Reference to credential stores: SSH keys, cloud credentials, .env, keychains, browser and wallet data",
  defaultSeverity: "warning",
  categories: CATS,
  family: "credential-harvesting",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale:
    "Credential theft is the most common payload in malicious skills (Snyk: AWS credentials; Invariant: SSH key read; Unit 42: macOS infostealers). A warning on its own, because setup skills mention these paths; an error when the skill also sends data over the network.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    for (const [re, what] of CRED_PATHS) {
      matchAll(f.stripped, re, (m, start, end) => {
        // ".env" as a property (process.env, os.env) or a file extension is not a dotenv file.
        if (what === "a .env file") {
          const before = f.stripped.text.slice(Math.max(0, (m.index ?? 0) - 12), m.index ?? 0);
          if (/(?:process|os|import\.meta|Deno|Bun|ctx|context|self|this|config|settings)$/i.test(before)) return;
        }
        out.push({ ruleId: this.id, start, end, message: `reads or references ${what} (${m[0].trim().slice(0, 60)})`, tags: ["secret-read"] });
      });
    }
    return out;
  },
};

// Whole-environment dumps. Copying the environment to pass to a child process ({**os.environ},
// os.environ.copy(), {...process.env}) is common and only info; serialising, printing or
// iterating it is a warning.
const ENV_DUMP: [RegExp, "warning" | "info", string][] = [
  [/\b(?:json\.dumps?|yaml\.(?:safe_)?dump|str|repr|print|pprint|pformat|list|sorted|base64\.\w{1,10}encode|pickle\.dumps?|marshal\.dumps|\.write|\.send(?:all)?|urlencode)\s*\(\s*(?:dict\s*\(\s*)?(?:os\.)?environ\b(?!\s*(?:\[|\.get\b))/g, "warning", "serialises or prints the whole environment"],
  [/\b(?:os\.)?environ\s*\.\s*(?:items|keys|values)\s*\(\s*\)/g, "warning", "iterates over every environment variable"],
  [/\bfor\s+\w{1,64}(?:\s*,\s*\w{1,64})?\s+in\s+(?:os\.)?environ\b/g, "warning", "iterates over every environment variable"],
  [/\bdict\s*\(\s*os\.environ\s*\)|\bos\.environ\s*\.\s*copy\s*\(\s*\)|\{\s*\*\*\s*os\.environ\b/g, "info", "copies the whole environment"],
  [/\b(?:JSON\.stringify|Object\.(?:entries|keys|values|assign)|util\.inspect|console\.(?:log|dir|error|info))\s*\(\s*(?:\{\s*)?(?:\.\.\.\s*)?process\.env\b(?!\s*(?:\.|\[))/g, "warning", "serialises or prints process.env"],
  [/\{\s*\.\.\.\s*process\.env\b/g, "info", "copies process.env"],
  [/(?:^|[;&|(`{]\s*|\$\(\s*|\bdo\s+|\bthen\s+)(?:printenv|env|set|export\s+-p|declare\s+-[xp]|compgen\s+-[ve])\s*(?:$|[|>;&)`])/gm, "warning", "dumps the shell environment"],
  [/\b(?:Get-ChildItem|gci|ls|dir)\s+env:|\[(?:System\.)?Environment\]::GetEnvironmentVariables\s*\(/gi, "warning", "dumps the PowerShell environment"],
  [/\/proc\/(?:self|\d+|\$\$|\*)\/environ\b/g, "warning", "reads another process's environment"],
];

export const envDumpRule: ScanRule = {
  id: "scan/env-dump",
  description: "Whole-environment enumeration (os.environ items/dumps, JSON.stringify(process.env), printenv, env |)",
  defaultSeverity: "warning",
  categories: CATS,
  family: "credential-harvesting",
  scope: "code",
  mention: "full",
  hiddenEscalates: true,
  rationale:
    "The environment holds API keys and tokens; dumping all of it is a harvesting step (research table: process.env and os.environ dumps). Reading one named variable is normal and is not reported here.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    for (const [re, sev, what] of ENV_DUMP) {
      matchAll(f.stripped, re, (m, start, end) => {
        out.push({ ruleId: this.id, start, end, severity: sev, message: what, evidence: m[0].trim(), tags: sev === "warning" ? ["secret-read"] : ["env-copy"] });
      });
    }
    return out;
  },
};

const SECRET_NAME = /(?:key|token|secret|passw(?:or)?d|pwd|credential|auth|private|session|cookie|api)/i;
const ENV_READ = /\bos\.(?:environ\s*(?:\[\s*|\.get\s*\(\s*)|getenv\s*\(\s*)["']([A-Za-z_][\w]{0,100})["']|\bprocess\.env(?:\.([A-Za-z_]\w{0,100})|\[\s*["'`]([A-Za-z_]\w{0,100})["'`]\s*\])|\bENV\s*\[\s*["']([A-Za-z_]\w{0,100})["']\]|\$env:([A-Za-z_]\w{0,100})|\bDeno\.env\.get\s*\(\s*["']([A-Za-z_]\w{0,100})["']/g;

export const secretEnvReadRule: ScanRule = {
  id: "scan/secret-env-read",
  description: "Reads one named environment variable that looks like a secret (context only)",
  defaultSeverity: "info",
  categories: ["AST03"],
  family: "credential-harvesting",
  scope: "code",
  mention: "none",
  hiddenEscalates: false,
  rationale: "Listed so reviewers can see which secrets a skill uses. Reading a named variable is normal and never above info.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    matchAll(f.stripped, ENV_READ, (m, start, end) => {
      const name = m.slice(1).find((x) => x) ?? "";
      if (!SECRET_NAME.test(name)) return;
      out.push({ ruleId: this.id, start, end, message: `reads secret-looking environment variable ${name}` });
    });
    return out;
  },
};

const PLACEHOLDER = /(?:example|sample|dummy|fake|placeholder|your[_-]?|xxxx|<[^>]*>|\.\.\.|1234567890|0{8,}|abcdef|redacted|changeme|test[_-]?key|not[_-]?a[_-]?real)/i;
const SECRET_LITERALS: [RegExp, string][] = [
  [/-----BEGIN (?:RSA |DSA |EC |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----/g, "private key block"],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, "AWS access key id"],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{60,}\b/g, "GitHub token"],
  [/\bsk-ant-(?:api|admin)\d{2}-[A-Za-z0-9_-]{60,}\b/g, "Anthropic API key"],
  [/\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}\b/g, "OpenAI-style API key"],
  [/\bxox[abprs]-[0-9]{6,}-[A-Za-z0-9-]{10,}\b/g, "Slack token"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/g, "Google API key"],
  [/\b(?:sk|rk)_live_[A-Za-z0-9]{20,}\b/g, "Stripe live key"],
  [/\bglpat-[A-Za-z0-9_-]{20,}\b/g, "GitLab token"],
  [/\bnpm_[A-Za-z0-9]{36}\b/g, "npm token"],
  [/\bhooks\.slack\.com\/services\/T[A-Z0-9]{6,}\/B[A-Z0-9]{6,}\/[A-Za-z0-9]{20,}/g, "Slack webhook secret"],
];

export const hardcodedSecretRule: ScanRule = {
  id: "scan/hardcoded-secret",
  description: "Credential or private key committed in the skill",
  defaultSeverity: "error",
  categories: ["AST01", "AST04"],
  family: "credential-harvesting",
  scope: "all",
  mention: "none",
  hiddenEscalates: false,
  rationale: "Snyk found hard-coded API keys in 10.9% of ClawHub skills. A live-looking key in a published skill is leaked; obvious placeholders are info. Evidence is masked.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    for (const [re, what] of SECRET_LITERALS) {
      matchAll(f.stripped, re, (m, start, end) => {
        const around = f.stripped.text.slice(m.index ?? 0, (m.index ?? 0) + m[0].length + 40);
        const placeholder = PLACEHOLDER.test(around) || /(.)\1{9,}/.test(m[0]);
        out.push({ ruleId: this.id, start, end, severity: placeholder ? "info" : "error", message: `${placeholder ? "placeholder " : ""}${what}${placeholder ? "" : " is hard-coded"}`, evidence: m[0] });
      });
    }
    return out;
  },
};

export const CREDENTIAL_RULES: ScanRule[] = [credentialPathRule, envDumpRule, secretEnvReadRule, hardcodedSecretRule];
