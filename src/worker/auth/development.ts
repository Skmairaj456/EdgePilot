import type { VerifyIdentity } from "./access.ts";

// `.invalid` is reserved and can never be a real address, so this identity cannot match a person.
export const DEVELOPMENT_EMAIL = "local-developer@edgepilot.invalid";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

// Signs everyone in as one fixed user, without any check. It exists only for `vite dev` on this
// machine. Three things keep it out of production: `__LOCAL_DEV__` removes it from every build,
// vite.config.ts fails a build that still contains it, and other hostnames are refused here.
export function createDevelopmentVerifier(): VerifyIdentity {
  return (request) =>
    Promise.resolve(
      LOCAL_HOSTS.has(new URL(request.url).hostname)
        ? { email: DEVELOPMENT_EMAIL, expiresAt: Date.now() + 8 * 3_600_000 }
        : null,
    );
}
