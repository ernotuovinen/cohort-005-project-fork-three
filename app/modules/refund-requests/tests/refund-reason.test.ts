import { describe, it, expect } from "vitest";
import {
  parseRefundReason,
  REFUND_REASON_MAX_LENGTH,
  REFUND_REASON_MIN_LENGTH,
  refundReasonCharactersLeft,
} from "../index";

function form(reason: string) {
  const formData = new FormData();
  formData.set("reason", reason);
  return formData;
}

describe("parseRefundReason", () => {
  it("states the limits the form enforces", () => {
    expect(REFUND_REASON_MIN_LENGTH).toBe(10);
    expect(REFUND_REASON_MAX_LENGTH).toBe(1000);
  });

  it("accepts a reason of exactly the minimum and returns it trimmed", () => {
    const result = parseRefundReason(form("  0123456789  "));
    expect(result).toEqual({ success: true, data: { reason: "0123456789" } });
  });

  it("names the minimum when the reason is too short", () => {
    const result = parseRefundReason(form("123456789"));
    expect(result).toEqual({
      success: false,
      errors: {
        reason:
          "Please write at least 10 characters about why you want a refund.",
      },
    });
  });

  it("counts the trimmed reason, so spaces do not pass the minimum", () => {
    // Ten characters to the browser's minLength, one to the server.
    const result = parseRefundReason(form("         x"));
    expect(result.success).toBe(false);
  });

  it("accepts a reason of exactly the maximum", () => {
    const result = parseRefundReason(form("a".repeat(1000)));
    expect(result.success).toBe(true);
  });

  it("names the maximum when the reason is too long", () => {
    const result = parseRefundReason(form("a".repeat(1001)));
    expect(result).toEqual({
      success: false,
      errors: {
        reason: "Please keep your reason to 1000 characters or fewer.",
      },
    });
  });
});

describe("refundReasonCharactersLeft", () => {
  it.each([
    ["", 10],
    ["bad", 7],
    ["123456789", 1],
    ["0123456789", 0],
    ["01234567890", 0],
  ])("%j needs %i more", (reason, left) => {
    expect(refundReasonCharactersLeft(reason)).toBe(left);
  });

  it("does not count padding, so it agrees with the parser", () => {
    expect(refundReasonCharactersLeft("         x")).toBe(9);
    expect(refundReasonCharactersLeft("  0123456789  ")).toBe(0);
  });
});
