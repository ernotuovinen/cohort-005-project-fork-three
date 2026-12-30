// Client-safe entry point: the reason limits the refund request form shows
// and enforces, and the parser the action checks them with.
export {
  REFUND_REASON_MIN_LENGTH,
  REFUND_REASON_MAX_LENGTH,
  parseRefundReason,
} from "./lib/refund-reason";
