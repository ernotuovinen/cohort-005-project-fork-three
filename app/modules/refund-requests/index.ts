// Client-safe entry point: the reason limits the refund request form shows
// and enforces, the count behind its live hint, and the parser the action
// checks them with.
export {
  REFUND_REASON_MIN_LENGTH,
  REFUND_REASON_MAX_LENGTH,
  parseRefundReason,
  refundReasonCharactersLeft,
} from "./lib/refund-reason";
