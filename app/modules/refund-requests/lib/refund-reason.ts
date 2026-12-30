import { z } from "zod";
import { parseFormData } from "~/lib/validation";

// Pure, so the refund request form can import the limits on the client.
export const REFUND_REASON_MIN_LENGTH = 10;
export const REFUND_REASON_MAX_LENGTH = 1000;

const REFUND_REASON_TOO_SHORT = `Please write at least ${REFUND_REASON_MIN_LENGTH} characters about why you want a refund.`;
const REFUND_REASON_TOO_LONG = `Please keep your reason to ${REFUND_REASON_MAX_LENGTH} characters or fewer.`;

const refundReasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(REFUND_REASON_MIN_LENGTH, REFUND_REASON_TOO_SHORT)
    .max(REFUND_REASON_MAX_LENGTH, REFUND_REASON_TOO_LONG),
});

/**
 * Reads the reason off a posted refund request form. The limits count the
 * trimmed reason, so padding with spaces does not get past the minimum.
 */
export function parseRefundReason(formData: FormData) {
  return parseFormData(formData, refundReasonSchema);
}

/**
 * How many more characters a reason needs before it can be sent, 0 once it is
 * long enough. Counts the trimmed reason, as `parseRefundReason` does.
 */
export function refundReasonCharactersLeft(reason: string) {
  return Math.max(0, REFUND_REASON_MIN_LENGTH - reason.trim().length);
}
