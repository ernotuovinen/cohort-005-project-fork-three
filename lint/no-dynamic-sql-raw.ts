// Flags sql.raw() called with anything but a fixed string. sql.raw() puts its
// argument into the query unescaped, so a dynamic string is SQL injection.
// sql.raw() with a literal (an ORDER BY direction, a fixed fragment) stays legal.

import { defineRule, type ESTree } from "@oxlint/plugins";

function isSqlRaw(callee: ESTree.Expression): boolean {
  return (
    callee.type === "MemberExpression" &&
    !callee.computed &&
    callee.object.type === "Identifier" &&
    callee.object.name === "sql" &&
    callee.property.type === "Identifier" &&
    callee.property.name === "raw"
  );
}

// A string fixed at write time: a literal, a template with only fixed parts,
// or two of those joined with +.
function isFixedString(node: ESTree.Node): boolean {
  switch (node.type) {
    case "Literal":
      return typeof node.value === "string";
    case "TemplateLiteral":
      return node.expressions.every(isFixedString);
    case "BinaryExpression":
      return (
        node.operator === "+" &&
        isFixedString(node.left) &&
        isFixedString(node.right)
      );
    default:
      return false;
  }
}

export const noDynamicSqlRaw = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow a dynamic string as the argument of sql.raw()",
    },
    messages: {
      dynamicSqlRaw:
        "sql.raw() puts its argument into the query unescaped, so a dynamic string is SQL injection. " +
        "Use drizzle operators (eq, like, or) or the sql`` tag, which bind values as parameters. " +
        "Keep sql.raw() for string literals only.",
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const [argument] = node.arguments;
        if (!isSqlRaw(node.callee) || !argument) return;
        if (!isFixedString(argument)) {
          context.report({ node: argument, messageId: "dynamicSqlRaw" });
        }
      },
    };
  },
});
