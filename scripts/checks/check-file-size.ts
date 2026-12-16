import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";

import { checkFileSizes, TOKEN_LIMIT, type TrackedFile } from "./file-size";

const ALLOWLIST_PATH = "scripts/checks/file-size-allowlist.json";

const SPLIT_GUIDANCE = `How to split an oversized file:

- Split by responsibility, not by line count. Each new file has one reason
  to change, and a name that says what it holds.
- Route module (app/routes/*): move data reads and writes into the module
  that owns the data, through its index.server.ts (see
  app/modules/README.md). Move sections of the page into components in
  app/components/<feature>/. The route keeps the loader, the action and the
  layout that wires them together.
- Module file (app/modules/<name>/lib/*): split lib/ into one file per
  concept. Keep index.server.ts as the only entry point, so no caller changes.
- Test file: split by the behaviour under test, one file per area, next to
  the code it tests.
- Markdown: split by topic into sibling files and link to them from the
  original.

Move code as-is first and run npm run check, then tidy in a separate step.`;

function listTrackedFiles(): TrackedFile[] {
  const output = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" });
  return output
    .split("\0")
    .filter((path) => path !== "" && existsSync(path))
    .map((path) => ({ path, bytes: statSync(path).size }));
}

function readAllowlist(): string[] {
  const parsed: unknown = JSON.parse(readFileSync(ALLOWLIST_PATH, "utf8"));
  if (
    !Array.isArray(parsed) ||
    !parsed.every((entry) => typeof entry === "string")
  ) {
    throw new Error(`${ALLOWLIST_PATH} must be a JSON array of file paths.`);
  }
  return parsed;
}

const report = checkFileSizes(listTrackedFiles(), readAllowlist());

if (report.oversized.length > 0) {
  console.error(
    `These files are over ${TOKEN_LIMIT} tokens (estimated as bytes / 4):\n`
  );
  for (const file of report.oversized) {
    console.error(`  ${file.path}  ~${file.tokens} tokens`);
  }
  console.error(`\n${SPLIT_GUIDANCE}\n`);
  console.error(
    `Split the file. ${ALLOWLIST_PATH} lists files that were already too large when this check was added; it only shrinks.`
  );
}

if (report.staleAllowlistEntries.length > 0) {
  console.error(
    `\nThese files are now under ${TOKEN_LIMIT} tokens or gone. Remove them from ${ALLOWLIST_PATH}:\n`
  );
  for (const path of report.staleAllowlistEntries) {
    console.error(`  ${path}`);
  }
}

if (report.oversized.length > 0 || report.staleAllowlistEntries.length > 0) {
  process.exit(1);
}
