import { describe, expect, it } from "vitest";

import { checkFileSizes, TOKEN_LIMIT } from "./file-size";

const overLimitBytes = (TOKEN_LIMIT + 1) * 4;
const atLimitBytes = TOKEN_LIMIT * 4;

describe("checkFileSizes", () => {
  it("reports a file over the token limit", () => {
    const report = checkFileSizes(
      [{ path: "app/routes/big.tsx", bytes: overLimitBytes }],
      []
    );

    expect(report.oversized).toEqual([
      { path: "app/routes/big.tsx", tokens: TOKEN_LIMIT + 1 },
    ]);
  });

  it("accepts a file exactly at the token limit", () => {
    const report = checkFileSizes(
      [{ path: "app/routes/fine.tsx", bytes: atLimitBytes }],
      []
    );

    expect(report.oversized).toEqual([]);
  });

  it("accepts an oversized file on the allowlist", () => {
    const report = checkFileSizes(
      [{ path: "scripts/seed.ts", bytes: overLimitBytes }],
      ["scripts/seed.ts"]
    );

    expect(report).toEqual({ oversized: [], staleAllowlistEntries: [] });
  });

  it("reports an allowlist entry once its file is under the limit", () => {
    const report = checkFileSizes(
      [{ path: "scripts/seed.ts", bytes: atLimitBytes }],
      ["scripts/seed.ts"]
    );

    expect(report.staleAllowlistEntries).toEqual(["scripts/seed.ts"]);
  });

  it("reports an allowlist entry whose file no longer exists", () => {
    const report = checkFileSizes([], ["app/routes/deleted.tsx"]);

    expect(report.staleAllowlistEntries).toEqual(["app/routes/deleted.tsx"]);
  });

  it("ignores lockfiles, migrations and binary files", () => {
    const report = checkFileSizes(
      [
        { path: "package-lock.json", bytes: overLimitBytes },
        { path: "drizzle/meta/0001_snapshot.json", bytes: overLimitBytes },
        { path: "public/images/hero.png", bytes: overLimitBytes },
      ],
      []
    );

    expect(report.oversized).toEqual([]);
  });

  it("ignores GitHub workflow files, but not other files under .github", () => {
    const report = checkFileSizes(
      [
        { path: ".github/workflows/agent.yml", bytes: overLimitBytes },
        { path: ".github/notes.md", bytes: overLimitBytes },
      ],
      []
    );

    expect(report.oversized.map((file) => file.path)).toEqual([
      ".github/notes.md",
    ]);
  });
});
