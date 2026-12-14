import { describe, it, expect } from "vitest";
// Tests go through the entry point like every other caller.
import { greet } from "../index";

describe("greet", () => {
  it("greets by name", () => {
    expect(greet("Ada")).toBe("Hello, Ada.");
  });

  it("has a word for nobody", () => {
    expect(greet("   ")).toBe("Hello, stranger.");
  });
});
