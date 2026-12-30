import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Textarea } from "~/components/ui/textarea";
import {
  REFUND_REASON_MAX_LENGTH,
  REFUND_REASON_MIN_LENGTH,
  refundReasonCharactersLeft,
} from "~/modules/refund-requests";

/**
 * The reason box on the refund request form, with a hint that counts down
 * while the learner types and turns green once the reason is long enough.
 */
export function RefundReasonField() {
  const [reason, setReason] = useState("");
  const charactersLeft = refundReasonCharactersLeft(reason);
  const isReady = charactersLeft === 0;

  return (
    <>
      <Textarea
        name="reason"
        rows={3}
        required
        minLength={REFUND_REASON_MIN_LENGTH}
        maxLength={REFUND_REASON_MAX_LENGTH}
        aria-describedby="refund-reason-hint"
        placeholder="What went wrong?"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <p id="refund-reason-hint" className="text-xs text-muted-foreground">
        {isReady ? (
          <span className="flex items-center gap-1 font-medium text-green-700 dark:text-green-400">
            <CheckCircle2 aria-hidden className="size-3.5" />
            Ready to send
          </span>
        ) : charactersLeft === REFUND_REASON_MIN_LENGTH ? (
          `At least ${REFUND_REASON_MIN_LENGTH} characters.`
        ) : (
          `${charactersLeft} more ${charactersLeft === 1 ? "character" : "characters"} needed.`
        )}
      </p>
      {/* Read out once, when the reason becomes ready, not on every key. */}
      <span role="status" className="sr-only">
        {isReady ? "Ready to send" : ""}
      </span>
    </>
  );
}
