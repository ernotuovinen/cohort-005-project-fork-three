/**
 * Guard for routes that exist only for the DevUI panel. Throws a 404 unless
 * the app runs in development (or under the test runner). Any other value of
 * NODE_ENV, including none at all, counts as "not development", so a
 * deployment that forgets to set it fails closed. This is the only place
 * that reads the environment for this purpose.
 */
const DEVELOPMENT_ENVS = new Set(["development", "test"]);

export function assertDevelopment(): void {
  if (!DEVELOPMENT_ENVS.has(process.env.NODE_ENV ?? "")) {
    throw new Response("Not Found", { status: 404 });
  }
}
