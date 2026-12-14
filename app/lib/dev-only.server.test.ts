import { afterEach, describe, expect, it } from "vitest";
import { assertDevelopment } from "./dev-only.server";

const originalNodeEnv = process.env.NODE_ENV;

afterEach(() => {
  process.env.NODE_ENV = originalNodeEnv;
});

describe("assertDevelopment", () => {
  it("throws a 404 Response outside development", () => {
    process.env.NODE_ENV = "production";
    try {
      assertDevelopment();
      expect.unreachable("guard should have thrown");
    } catch (thrown) {
      expect(thrown).toBeInstanceOf(Response);
      expect((thrown as Response).status).toBe(404);
    }
  });

  it("does not throw in development", () => {
    process.env.NODE_ENV = "development";
    expect(() => assertDevelopment()).not.toThrow();
  });
});
