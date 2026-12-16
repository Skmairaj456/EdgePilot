import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";

export type AccessConfig = { teamDomain: string; audience: string };
export type Identity = { email: string; expiresAt: number };
export type VerifyIdentity = (request: Request) => Promise<Identity | null>;

// Verifies the token that Cloudflare Access adds to each request. `ctx.access` is not available to
// Workers with Static Assets. Returns null for any problem, including missing configuration.
export function createAccessVerifier(config: AccessConfig, keys?: JWTVerifyGetKey): VerifyIdentity {
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(config.teamDomain) || !config.audience) {
    return () => Promise.resolve(null);
  }
  const issuer = `https://${config.teamDomain}`;
  const getKey = keys ?? createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));

  return async (request) => {
    const token = request.headers.get("Cf-Access-Jwt-Assertion");
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, getKey, {
        issuer,
        audience: config.audience,
        algorithms: ["RS256"],
        requiredClaims: ["exp"],
      });
      // Service tokens have no email. Only people may use the application.
      if (typeof payload.email !== "string" || !payload.email || !payload.exp) return null;
      return { email: payload.email, expiresAt: payload.exp * 1000 };
    } catch {
      return null;
    }
  };
}
