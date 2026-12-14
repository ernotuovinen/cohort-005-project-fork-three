// The part of the refund rules that UI copy may quote. Kept apart from
// refunds.server.ts so a component can name the window without pulling the
// database into the browser bundle.

/** The Refund Window: how many days after a purchase a learner may ask for a refund. */
export const REFUND_WINDOW_DAYS = 14;
