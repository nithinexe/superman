import { describe, expect, it } from "vitest";
import { redact } from "../src/core/redact.js";

describe("redact", () => {
  it("leaves ordinary text untouched", () => {
    const { text, redactions } = redact("Billing v2 must preserve webhooks until July.");
    expect(text).toBe("Billing v2 must preserve webhooks until July.");
    expect(redactions).toEqual([]);
  });

  it("redacts AWS access keys", () => {
    const { text, redactions } = redact("key is AKIAIOSFODNN7EXAMPLE here");
    expect(text).toContain("[REDACTED]");
    expect(text).not.toContain("AKIAIOSFODNN7EXAMPLE");
    expect(redactions).toContain("aws-access-key");
  });

  it("redacts GitHub and OpenAI-style tokens", () => {
    const gh = redact("token ghp_" + "a".repeat(36));
    expect(gh.text).toContain("[REDACTED]");
    expect(gh.redactions).toContain("github-token");

    const sk = redact("OPENAI=sk-" + "b".repeat(32));
    expect(sk.text).not.toContain("b".repeat(32));
  });

  it("redacts only the secret value in KEY=value, keeping context", () => {
    const { text, redactions } = redact('DATABASE_PASSWORD="hunter2supersecret"');
    expect(text).toContain("DATABASE_PASSWORD");
    expect(text).toContain("[REDACTED]");
    expect(text).not.toContain("hunter2supersecret");
    expect(redactions).toContain("env-secret");
  });

  it("redacts a bearer token but keeps the word Bearer", () => {
    const { text } = redact("Authorization: Bearer abcdef1234567890ABCDEF");
    expect(text).toContain("Bearer");
    expect(text).toContain("[REDACTED]");
    expect(text).not.toContain("abcdef1234567890ABCDEF");
  });

  it("redacts PEM private key blocks", () => {
    const pem = "-----BEGIN RSA PRIVATE KEY-----\nMIIEdummy\n-----END RSA PRIVATE KEY-----";
    const { text, redactions } = redact(pem);
    expect(text).toBe("[REDACTED]");
    expect(redactions).toContain("private-key-block");
  });
});
