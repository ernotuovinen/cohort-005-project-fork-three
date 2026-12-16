// The repo's own Oxlint rules, loaded through jsPlugins in .oxlintrc.json.

import { definePlugin } from "@oxlint/plugins";
import { noDynamicSqlRaw } from "./no-dynamic-sql-raw.ts";

const plugin = definePlugin({
  meta: { name: "cadence" },
  rules: { "no-dynamic-sql-raw": noDynamicSqlRaw },
});

export default plugin;
