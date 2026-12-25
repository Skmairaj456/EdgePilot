import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createDevelopmentVerifier } from "../../src/worker/auth/development.ts";
import { redactSecrets } from "../../src/worker/security/redact.ts";

describe("redactSecrets", () => {
  // Invented values, joined here so that secret scanners do not report this file.
  const body = "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9";
  it.each([
    ["AWS key", "AKIA" + "ABCDEFGHIJKLMNOP"],
    ["GitHub token", "ghp_" + body],
    ["Slack token", "xoxb-" + body],
    ["secret key", "sk-" + body],
    ["Google key", "AIza" + body.slice(0, 35)],
    ["JSON Web Token", `eyJ${body}.${body}.${body}`],
  ])("hides a %s", (_name, secret) => {
    expect(redactSecrets(`before ${secret} after`)).toBe("before [redacted] after");
  });

  it.each([
    ["Authorization: Bearer abc123", "Authorization: Bearer [redacted]"],
    ["postgres://app:hunter2@db:5432/x", "postgres://app:[redacted]@db:5432/x"],
    ["postgres://app:p@ss@db:5432/x", "postgres://app:[redacted]@db:5432/x"],
    ["password: letmein", "password: [redacted]"],
    ["DB password : swordfish", "DB password : [redacted]"],
    ["client_secret: abcdef", "client_secret: [redacted]"],
    ["Set-Cookie: session=abc123; Path=/\nnext line", "Set-Cookie: [redacted]\nnext line"],
    ["DB_PASSWORD=hunter2 retry=3", "DB_PASSWORD=[redacted] retry=3"],
    ['{"api_key": "abc 123", "a": 1}', '{"api_key": [redacted], "a": 1}'],
    ["-----BEGIN RSA PRIVATE KEY-----\nabc\ndef", "[redacted]"],
  ])("hides the value in %j", (input, output) => {
    expect(redactSecrets(input)).toBe(output);
  });

  it.each([
    "token: expired",
    "password: incorrect for user app",
    "2026-12-15T14:06:11Z ERROR redis pool timed out after 5000ms (E1)",
    "GET https://shop.example/cart?id=42 returned 503 for user@example.com",
    "commit 22f879c broke the tokenizer, max_tokens: 4096 reached",
  ])("leaves %j alone", (text) => {
    expect(redactSecrets(text)).toBe(text);
  });

  it("is stable when applied twice", () => {
    const once = redactSecrets(
      "password=a1 postgres://u:p@h Authorization: Bearer abcdefghijklmnopq",
    );
    expect(redactSecrets(once)).toBe(once);
  });

  it("stays fast on hostile input", () => {
    const start = performance.now();
    for (const piece of [
      "-----BEGIN ",
      "-----BEGIN PRIVATE KEY-----",
      "password",
      "://a:",
      "eyJ",
      "bearer ",
      '"',
    ]) {
      redactSecrets(piece.repeat(Math.ceil(20_000 / piece.length)));
    }
    expect(performance.now() - start).toBeLessThan(1_000);
  });
});

describe("development identity", () => {
  const verify = createDevelopmentVerifier();
  it.each(["localhost:5173", "127.0.0.1", "[::1]:5173"])("works on %s", async (host) => {
    expect((await verify(new Request(`http://${host}/`)))?.email).toMatch(/\.invalid$/);
  });
  it.each(["edgepilot.example.com", "localhost.attacker.example", "192.168.1.5"])(
    "refuses %s",
    async (host) => {
      expect(await verify(new Request(`http://${host}/`))).toBeNull();
    },
  );
});

// The AI evaluation applies only to these exact files. Change a hash only after repeating it.
it.each([
  ["src/worker/ai/tasks.ts", "78d6a4769db70154"],
  ["src/worker/ai/parse.ts", "203ee548692a143c"],
  ["src/shared/stages.ts", "9c08b758d4dfc11f"],
])("%s is the evaluated version", (path, hash) => {
  const text = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
  expect(createHash("sha256").update(text).digest("hex").slice(0, 16)).toBe(hash);
});
