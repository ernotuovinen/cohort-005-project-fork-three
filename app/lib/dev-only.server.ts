/**
 * Guard for routes that exist only for the DevUI panel. Throws a 404 unless
 * the app runs in development. Test counts as development so vitest works.
 * This is the only place that reads the environment for this purpose.
 */
export function assertDevelopment(): void {
  if (process.env.NODE_ENV === "production") {
    throw new Response("Not Found", { status: 404 });
  }
}
