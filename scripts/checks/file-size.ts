export const TOKEN_LIMIT = 5000;

// Generated, installed or binary files: nobody splits these by hand.
const IGNORED = [
  /^package-lock\.json$/,
  /^skills-lock\.json$/,
  /^drizzle\//,
  /^\.agents\//,
  // GitHub reads each workflow as one file, so it cannot be split.
  /^\.github\/workflows\/[^/]+\.yml$/,
  /\.(db|db-shm|db-wal|png|jpe?g|gif|ico|webp|woff2?|ttf|otf)$/,
];

export type TrackedFile = { path: string; bytes: number };

export type FileSizeReport = {
  oversized: { path: string; tokens: number }[];
  staleAllowlistEntries: string[];
};

// A cheap estimate: roughly four bytes per token for code and English prose.
export function estimateTokens(bytes: number): number {
  return Math.ceil(bytes / 4);
}

export function checkFileSizes(
  files: TrackedFile[],
  allowlist: string[]
): FileSizeReport {
  const allowed = new Set(allowlist);
  const checked = files.filter(
    (file) => !IGNORED.some((pattern) => pattern.test(file.path))
  );
  const overLimit = checked
    .map((file) => ({ path: file.path, tokens: estimateTokens(file.bytes) }))
    .filter((file) => file.tokens > TOKEN_LIMIT);
  const overLimitPaths = new Set(overLimit.map((file) => file.path));

  return {
    oversized: overLimit.filter((file) => !allowed.has(file.path)),
    staleAllowlistEntries: allowlist.filter(
      (path) => !overLimitPaths.has(path)
    ),
  };
}
