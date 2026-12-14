import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "~/db";
import {
  comments,
  coupons,
  courses,
  lessons,
  modules,
  notifications,
  purchases,
  refunds,
  teamMembers,
  users,
  NotificationKind,
  RefundStatus,
  TeamMemberRole,
  UserRole,
} from "~/db/schema";
import { isCourseStaff, isUserEnrolled } from "~/modules/course-access/server";
import type { NotificationSummary } from "~/lib/notifications";

// Notifications (see GLOSSARY.md): the only module that touches the
// notifications table. Write sites call `notify` right after writing the row
// the notification refers to; loaders read through the list, count and render
// functions.
//
// Everything that differs between kinds lives in `kinds`: who receives a kind
// and how a row of it renders. Adding a kind is adding its entry there, next to
// the others. The registry is a full `Record`, so the compiler refuses a kind
// without an entry.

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

const kinds: Record<NotificationKind, KindRules> = {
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
  [NotificationKind.NewQuestion]: {
    // `notify` drops the Instructor when they asked it themselves.
    recipients(questionId) {
      const question = findCommentContext(questionId);
      return question ? [question.instructorId] : [];
    },
    render({ referenceId }) {
      const link = "/instructor/questions";
      const question = findCommentContext(referenceId);
      // Comments are soft-deleted and lessons kept; the fallback only keeps
      // render total.
      if (!question) return { text: "A question was asked", link };
      return {
        text: `**${question.authorName}** asked a question on **${question.lessonTitle}**`,
        link,
      };
    },
  },
  [NotificationKind.StaffReply]: {
    // Only a reply by staff carries authority; any other reply writes nothing.
    // `notify` drops a staff member answering their own question.
    recipients(replyId) {
      const reply = findCommentContext(replyId);
      if (!reply || reply.parentId === null) return [];
      const author = { id: reply.authorId, role: reply.authorRole };
      if (!isCourseStaff(author, reply)) return [];
      const question = db
        .select({ authorId: comments.userId })
        .from(comments)
        .where(eq(comments.id, reply.parentId))
        .get();
      return question ? [question.authorId] : [];
    },
    render({ referenceId, recipientUserId }) {
      const reply = findCommentContext(referenceId);
      // Comments are soft-deleted and lessons kept; the fallback only keeps
      // render total.
      if (!reply)
        return { text: "Your question got a reply", link: "/courses" };
      return {
        text: `**${reply.authorName}** replied to your question on **${reply.lessonTitle}**`,
        link: staffReplyLink(reply, recipientUserId),
      };
    },
  },
  [NotificationKind.SeatClaimed]: {
    // Every Team Admin of the team that owns the Team Seat. `notify` drops a
    // Team Admin who claims a seat on their own Team Licence.
    recipients(teamSeatId) {
      return db
        .select({ id: teamMembers.userId })
        .from(coupons)
        .innerJoin(teamMembers, eq(teamMembers.teamId, coupons.teamId))
        .where(
          and(
            eq(coupons.id, teamSeatId),
            eq(teamMembers.role, TeamMemberRole.Admin)
          )
        )
        .all()
        .map((teamAdmin) => teamAdmin.id);
    },
    render({ referenceId, actorUserId }) {
      const link = "/team";
      // The learner is the actor: a Team Seat is claimed once, and the learner
      // who claimed it is the one who did the thing notified about.
      const seat = db
        .select({ learnerName: users.name, courseTitle: courses.title })
        .from(coupons)
        .innerJoin(courses, eq(coupons.courseId, courses.id))
        .innerJoin(users, eq(users.id, actorUserId))
        .where(eq(coupons.id, referenceId))
        .get();
      // Team Seats, users and courses are never deleted; the fallback only keeps
      // render total.
      if (!seat) return { text: "A Team Seat was claimed", link };
      return {
        text: `**${seat.learnerName}** claimed a seat on **${seat.courseTitle}**`,
        link,
      };
    },
  },
};

/**
 * A comment with what its notifications need: who wrote it, the lesson it is
 * on and that lesson's course. Comments are soft-deleted, so the row stays.
 */
function findCommentContext(commentId: number) {
  return db
    .select({
      id: comments.id,
      parentId: comments.parentId,
      deletedAt: comments.deletedAt,
      authorId: users.id,
      authorName: users.name,
      authorRole: users.role,
      lessonId: lessons.id,
      lessonTitle: lessons.title,
      courseId: courses.id,
      courseSlug: courses.slug,
      instructorId: courses.instructorId,
    })
    .from(comments)
    .innerJoin(users, eq(comments.userId, users.id))
    .innerJoin(lessons, eq(comments.lessonId, lessons.id))
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .where(eq(comments.id, commentId))
    .get();
}

/**
 * Where a staff reply takes the learner who asked (ADR 0007): to the reply on
 * the lesson page; to the lesson page without the anchor once the reply is
 * deleted; to the course page when they can no longer open the lesson, as with
 * an Ended Enrollment.
 */
function staffReplyLink(
  reply: NonNullable<ReturnType<typeof findCommentContext>>,
  recipientUserId: number
): string {
  const recipient = db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, recipientUserId))
    .get();
  const canOpenLesson =
    !!recipient &&
    (isCourseStaff(recipient, reply) ||
      isUserEnrolled(recipientUserId, reply.courseId));
  if (!canOpenLesson) return `/courses/${reply.courseSlug}`;

  const lessonLink = `/courses/${reply.courseSlug}/lessons/${reply.lessonId}`;
  if (reply.deletedAt !== null) return lessonLink;
  return `${lessonLink}#comment-${reply.id}`;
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
  const recipients = new Set(kinds[kind].recipients(referenceId));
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
  userId: number
): boolean {
  const now = new Date();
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
export function markAllNotificationsRead(userId: number): void {
  db.update(notifications)
    .set({ readAt: new Date().toISOString() })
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
  return kinds[notification.kind].render(notification);
}

/** A Notification in the shape the bell and the notifications page show. */
export function summarizeNotification(
  notification: Notification
): NotificationSummary {
  return {
    id: notification.id,
    kind: notification.kind,
    ...renderNotification(notification),
    createdAt: notification.createdAt,
    read: notification.readAt !== null,
  };
}
