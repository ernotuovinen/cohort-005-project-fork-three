import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "~/db";
import {
  courses,
  notifications,
  purchases,
  refunds,
  users,
  NotificationKind,
  RefundStatus,
  UserRole,
} from "~/db/schema";

// Notifications (see GLOSSARY.md): the only module that touches the
// notifications table. Write sites call `notify` right after writing the row
// the notification refers to; loaders read through the list, count and render
// functions.
//
// Everything that differs between kinds lives in `kinds`: who receives a kind
// and how a row of it renders. Adding a kind is adding its entry there, next to
// the others. A kind without an entry is refused loudly by `rulesFor`, so a
// write site cannot ship ahead of its rules.

export type Notification = typeof notifications.$inferSelect;

/**
 * What a user reads: one line with markdown-style `**bold**` around the actor
 * and the course or lesson, and where opening it takes them.
 */
export type RenderedNotification = { text: string; link: string };

/** How one kind of Notification behaves. A new kind is one entry in `kinds`. */
type KindRules = {
  /** Who should hear about the thing `referenceId` points at. */
  recipients(referenceId: number): number[];
  /** The text and link for a row of this kind, computed when it is read. */
  render(notification: Notification): RenderedNotification;
};

const kinds: Partial<Record<NotificationKind, KindRules>> = {
  [NotificationKind.RefundDecided]: {
    recipients(refundRequestId) {
      const request = db
        .select({ learnerId: purchases.userId })
        .from(refunds)
        .innerJoin(purchases, eq(refunds.purchaseId, purchases.id))
        .where(eq(refunds.id, refundRequestId))
        .get();
      return request ? [request.learnerId] : [];
    },
    // Names no Admin: the learner deals with Cadence, not a person.
    render({ referenceId }) {
      const request = db
        .select({ status: refunds.status, courseTitle: courses.title })
        .from(refunds)
        .innerJoin(purchases, eq(refunds.purchaseId, purchases.id))
        .innerJoin(courses, eq(purchases.courseId, courses.id))
        .where(eq(refunds.id, referenceId))
        .get();
      // Refund Requests and courses are never deleted, so this always finds
      // its row; the fallback only keeps render total.
      if (!request)
        return { text: "Your refund request was decided", link: "/settings" };
      const outcome =
        request.status === RefundStatus.Approved ? "approved" : "declined";
      return {
        text: `Your refund request for **${request.courseTitle}** was ${outcome}`,
        link: "/settings",
      };
    },
  },
  [NotificationKind.RefundRequested]: {
    // Every Admin, so whoever is on duty sees it. `notify` drops the learner
    // who raised it, even when that learner is an Admin.
    recipients() {
      return db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, UserRole.Admin))
        .all()
        .map((admin) => admin.id);
    },
    render({ referenceId }) {
      const link = "/admin/refund-requests";
      const request = db
        .select({ learnerName: users.name, courseTitle: courses.title })
        .from(refunds)
        .innerJoin(purchases, eq(refunds.purchaseId, purchases.id))
        .innerJoin(users, eq(purchases.userId, users.id))
        .innerJoin(courses, eq(purchases.courseId, courses.id))
        .where(eq(refunds.id, referenceId))
        .get();
      // Refund Requests, users and courses are never deleted; the fallback
      // only keeps render total.
      if (!request) return { text: "A refund was requested", link };
      return {
        text: `**${request.learnerName}** requested a refund on **${request.courseTitle}**`,
        link,
      };
    },
  },
};

function rulesFor(kind: NotificationKind): KindRules {
  const rules = kinds[kind];
  if (!rules) throw new Error(`Notification kind "${kind}" has no rules yet`);
  return rules;
}

/**
 * Tells everyone who should hear about something that `actorUserId` just did.
 * Writes one Notification per recipient, never to the actor.
 */
export function notify(
  kind: NotificationKind,
  referenceId: number,
  actorUserId: number
): void {
  const recipients = new Set(rulesFor(kind).recipients(referenceId));
  recipients.delete(actorUserId);
  for (const recipientUserId of recipients) {
    db.insert(notifications)
      .values({ recipientUserId, kind, referenceId, actorUserId })
      .run();
  }
}

/** A user's Notifications, newest first. Listing never marks anything read. */
export function listNotifications(userId: number): Notification[] {
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.recipientUserId, userId))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .all();
}

/** How many Unread Notifications a user has: the number next to the bell. */
export function countUnreadNotifications(userId: number): number {
  const result = db
    .select({ count: sql<number>`count(*)` })
    .from(notifications)
    .where(unreadFor(userId))
    .get();
  return result?.count ?? 0;
}

/**
 * Marks one Notification read, but only if it belongs to `userId`: read state
 * is the recipient's alone. Returns false when the row is not theirs (or does
 * not exist). Marking an already-read row keeps its first read time.
 */
export function markNotificationRead(
  notificationId: number,
  userId: number,
  now: Date = new Date()
): boolean {
  const marked = db
    .update(notifications)
    .set({
      readAt: sql`coalesce(${notifications.readAt}, ${now.toISOString()})`,
    })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.recipientUserId, userId)
      )
    )
    .returning({ id: notifications.id })
    .all();
  return marked.length > 0;
}

/** Marks every Unread Notification of `userId` read. */
export function markAllNotificationsRead(
  userId: number,
  now: Date = new Date()
): void {
  db.update(notifications)
    .set({ readAt: now.toISOString() })
    .where(unreadFor(userId))
    .run();
}

function unreadFor(userId: number) {
  return and(
    eq(notifications.recipientUserId, userId),
    isNull(notifications.readAt)
  );
}

/** Renders a Notification to the text and link a user sees. */
export function renderNotification(
  notification: Notification
): RenderedNotification {
  return rulesFor(notification.kind).render(notification);
}
