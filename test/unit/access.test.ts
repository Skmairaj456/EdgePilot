import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { createAccessVerifier, type VerifyIdentity } from "../../src/worker/auth/access.ts";

const config = { teamDomain: "example.cloudflareaccess.com", audience: "aud-1" };
const now = Math.floor(Date.now() / 1000);
let verify: VerifyIdentity;
let sign: (claims?: Record<string, unknown>, useOtherKey?: boolean) => Promise<string>;

const request = (token?: string) =>
  new Request("https://edgepilot.test/", {
    headers: token ? { "Cf-Access-Jwt-Assertion": token } : {},
  });

beforeAll(async () => {
  const trusted = await generateKeyPair("RS256");
  const other = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(trusted.publicKey)), kid: "k1", alg: "RS256" };
  verify = createAccessVerifier(config, createLocalJWKSet({ keys: [jwk] }));
  sign = (claims = {}, useOtherKey = false) =>
    new SignJWT({
      iss: `https://${config.teamDomain}`,
      aud: [config.audience],
      email: "engineer@example.com",
      exp: now + 600,
      ...claims,
    })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .sign(useOtherKey ? other.privateKey : trusted.privateKey);
});

describe("createAccessVerifier", () => {
  it("returns the identity from a valid token", async () => {
    expect(await verify(request(await sign()))).toEqual({
      email: "engineer@example.com",
      expiresAt: (now + 600) * 1000,
    });
  });

  it.each([
    ["wrong audience", { aud: ["aud-2"] }],
    ["wrong issuer", { iss: "https://attacker.cloudflareaccess.com" }],
    ["expired", { exp: now - 600 }],
    ["no expiry", { exp: undefined }],
    ["service token without an email", { email: undefined, common_name: "ci" }],
  ])("rejects a token with %s", async (_name, claims) => {
    expect(await verify(request(await sign(claims)))).toBeNull();
  });

  it("rejects a token signed by another key, a malformed token, and no token", async () => {
    expect(await verify(request(await sign({}, true)))).toBeNull();
    expect(await verify(request("not.a.token"))).toBeNull();
    expect(await verify(request())).toBeNull();
  });

  it.each([
    { teamDomain: "", audience: "" },
    { teamDomain: config.teamDomain, audience: "" },
    { teamDomain: "attacker.example", audience: "aud-1" },
  ])("rejects everything when configuration is missing or invalid: %j", async (bad) => {
    expect(await createAccessVerifier(bad)(request(await sign()))).toBeNull();
  });
});
