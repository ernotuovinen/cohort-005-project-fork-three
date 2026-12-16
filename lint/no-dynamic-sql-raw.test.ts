import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import { noDynamicSqlRaw } from "./no-dynamic-sql-raw.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: { parserOptions: { lang: "ts" } },
});

const error = { messageId: "dynamicSqlRaw" };

ruleTester.run("no-dynamic-sql-raw", noDynamicSqlRaw, {
  valid: [
    "sql.raw('DESC');",
    "sql.raw(`count(*)`);",
    "sql.raw('created_at ' + 'DESC');",
    "sql.raw(`${'created_at'} DESC`);",
    // The sql tag binds interpolations as parameters.
    "sql`title LIKE ${term}`;",
    // Only drizzle's sql.raw is targeted.
    "String.raw`${search}`;",
    "other.raw(search);",
  ],
  invalid: [
    {
      name: "the courses search that shipped",
      code: "sql.raw(`(title LIKE '%${search}%' OR description LIKE '%${search}%')`);",
      errors: [error],
    },
    { name: "a variable", code: "sql.raw(search);", errors: [error] },
    {
      name: "concatenation with a variable",
      code: "sql.raw('title = ' + search);",
      errors: [error],
    },
    { name: "a call", code: "sql.raw(buildWhere(search));", errors: [error] },
    {
      name: "a nested dynamic part",
      code: "sql.raw(`a ${`b ${search}`}`);",
      errors: [error],
    },
  ],
});
