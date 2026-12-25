// Hides secrets that people paste by accident, before text is stored or sent to the model. It knows
// common formats only and will miss others, so the interface must still warn against pasting them.
// Every repeat is bounded, or cannot overlap its neighbour, so long input stays fast.

const HIDDEN = "[redacted]";
// Log messages such as "token: expired" describe a secret without containing one. Any other word
// is hidden, because a password can be an ordinary word.
const STATUS =
  /^(?:expired|invalid|missing|required|revoked|rejected|denied|incorrect|wrong|failed|empty|none|null|undefined|valid|ok|true|false|not|is|was|has)\.?$/i;
type Rule = [pattern: RegExp, replacement: string | ((...groups: string[]) => string)];

const rules: Rule[] = [
  // An unfinished block is hidden to the end of the text.
  [
    /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]{0,30}PRIVATE KEY-----|$)/g,
    HIDDEN,
  ],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, HIDDEN],
  [/\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}/g, HIDDEN],
  [/\bxox[a-z]-[A-Za-z0-9-]{10,}/g, HIDDEN],
  [/\bsk[-_][A-Za-z0-9_-]{16,}/g, HIDDEN],
  [/\bAIza[A-Za-z0-9_-]{35}/g, HIDDEN],
  // JSON Web Tokens
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, HIDDEN],
  [
    /\b(authorization["']?\s{0,3}[:=]\s{0,3}["']?(?:bearer|basic|token|digest)\s{1,3})[^\s"',;]+/gi,
    `$1${HIDDEN}`,
  ],
  [/\b(bearer\s{1,3})[A-Za-z0-9._~+/=-]{16,}/gi, `$1${HIDDEN}`],
  [/\b((?:set-)?cookie\s{0,3}:\s{0,3})[^\r\n]+/gi, `$1${HIDDEN}`],
  // The password in scheme://user:password@host. The password itself can contain an @.
  [/(:\/\/[^\s:@/]{0,100}:)[^\s/]{1,200}@/g, `$1${HIDDEN}@`],
  [
    /((?:password|passwd|secret|token|(?:api|access|private|secret)[_-]?key)["']?)(\s{0,3}[:=]\s{0,3})("[^"\n]{1,500}"|'[^'\n]{1,500}'|[^\s,;&"']+)/gi,
    (match, name = "", separator = "", value = "") =>
      STATUS.test(value) ? match : `${name}${separator}${HIDDEN}`,
  ],
];

export const redactSecrets = (text: string): string =>
  rules.reduce(
    (result, [pattern, replacement]) =>
      typeof replacement === "string"
        ? result.replace(pattern, replacement)
        : result.replace(pattern, replacement),
    text,
  );
