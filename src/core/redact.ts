// Secret redaction. Runs over text before it is stored, so credentials never
// land in the durable archive. Conservative by design: better to redact a
// false positive than to persist a live key.

export interface RedactionResult {
  text: string;
  redactions: string[]; // labels of what was redacted
}

interface Rule {
  label: string;
  pattern: RegExp;
  /** Replace the whole match, or a captured group (1). */
  group?: number;
}

const RULES: Rule[] = [
  { label: "private-key-block", pattern: /-----BEGIN[ A-Z]*PRIVATE KEY-----[\s\S]*?-----END[ A-Z]*PRIVATE KEY-----/g },
  { label: "aws-access-key", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { label: "github-token", pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g },
  { label: "slack-token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { label: "openai-key", pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { label: "anthropic-key", pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { label: "google-api-key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { label: "jwt", pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { label: "bearer-token", pattern: /\b[Bb]earer\s+([A-Za-z0-9._-]{20,})/g, group: 1 },
  // KEY=secret / KEY: secret for sensitive-looking keys with a long value.
  {
    label: "env-secret",
    pattern: /\b([A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY)[A-Z0-9_]*)\s*[:=]\s*["']?([^\s"']{8,})["']?/gi,
    group: 2,
  },
];

const PLACEHOLDER = "[REDACTED]";

export function redact(input: string): RedactionResult {
  let text = input;
  const redactions: string[] = [];

  for (const rule of RULES) {
    text = text.replace(rule.pattern, (match, ...groups) => {
      redactions.push(rule.label);
      if (rule.group !== undefined) {
        const captured = groups[rule.group - 1] as string;
        // Replace only the secret portion, keep surrounding context.
        return match.replace(captured, PLACEHOLDER);
      }
      return PLACEHOLDER;
    });
  }

  return { text, redactions };
}
