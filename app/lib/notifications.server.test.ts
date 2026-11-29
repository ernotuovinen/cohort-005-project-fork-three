import { describe, it, expect, vi, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import {
  NotificationKind,
  RefundStatus,
  TeamMemberRole,
  UserRole,
} from "~/db/schema";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import {
  countUnreadNotifications,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notify,
  renderNotification,
} from "./notifications.server";
import { applyRefundDecision } from "./refunds.server";
import { createComment } from "./comments.server";

let base: ReturnType<typeof seedBaseData>;
let admin: typeof schema.users.$inferSelect;

beforeEach(() => {
  testDb = createTestDb();
  base = seedBaseData(testDb);
  admin = addUser("Ada Admin", UserRole.Admin);
});

function addUser(name: string, role: UserRole) {
  return testDb
    .insert(schema.users)
    .values({ name, email: `${name.replace(/\s/g, ".")}@example.com`, role })
    .returning()
    .get();
}

/** A Purchase of the base course by `learnerId`, with an Open Refund Request on it. */
function openRefundRequest(learnerId: number) {
  const purchase = testDb
    .insert(schema.purchases)
    .values({ userId: learnerId, courseId: base.course.id, amountPaid: 7900 })
    .returning()
    .get();

  return testDb
    .insert(schema.refunds)
    .values({
      purchaseId: purchase.id,
      status: RefundStatus.Open,
      reason: "Not what I expected.",
    })
    .returning()
    .get();
}

describe("refund decided", () => {
  it("notifies the learner who made the purchase", () => {
    const request = openRefundRequest(base.user.id);

    notify(NotificationKind.RefundDecided, request.id, admin.id);

    expect(listNotifications(base.user.id)).toHaveLength(1);
    expect(listNotifications(base.instructor.id)).toHaveLength(0);
  });

  it("never notifies the user who made the Decision", () => {
    // An Admin who bought the course and decides their own Refund Request.
    const request = openRefundRequest(admin.id);

    notify(NotificationKind.RefundDecided, request.id, admin.id);

    expect(listNotifications(admin.id)).toHaveLength(0);
  });
});

describe("deciding a Refund Request", () => {
  it("tells the learner it was approved and links to settings", () => {
    const request = openRefundRequest(base.user.id);

    applyRefundDecision(request.id, {
      outcome: "approve",
      decidedByUserId: admin.id,
    });

    const rendered = listNotifications(base.user.id).map(renderNotification);
    expect(rendered).toEqual([
      {
        text: "Your refund request for **Test Course** was approved",
        link: "/settings",
      },
    ]);
    expect(listNotifications(admin.id)).toHaveLength(0);
  });

  it("tells the learner it was declined and links to settings", () => {
    const request = openRefundRequest(base.user.id);

    applyRefundDecision(request.id, {
      outcome: "decline",
      decidedByUserId: admin.id,
      reason: "Most of the course is already completed.",
    });

    const rendered = listNotifications(base.user.id).map(renderNotification);
    expect(rendered).toEqual([
      {
        text: "Your refund request for **Test Course** was declined",
        link: "/settings",
      },
    ]);
    expect(listNotifications(admin.id)).toHaveLength(0);
  });

  it("writes nothing when the Decision is refused", () => {
    const request = openRefundRequest(base.user.id);
    applyRefundDecision(request.id, {
      outcome: "approve",
      decidedByUserId: admin.id,
    });

    const second = applyRefundDecision(request.id, {
      outcome: "decline",
      decidedByUserId: admin.id,
      reason: "Too late.",
    });

    expect(second).toEqual({ ok: false, reason: "already-decided" });
    expect(listNotifications(base.user.id)).toHaveLength(1);
  });
});

describe("refund requested", () => {
  it("notifies every Admin, one row each", () => {
    const second = addUser("Ben Admin", UserRole.Admin);
    const third = addUser("Cy Admin", UserRole.Admin);
    const request = openRefundRequest(base.user.id);

    notify(NotificationKind.RefundRequested, request.id, base.user.id);

    for (const each of [admin, second, third]) {
      expect(listNotifications(each.id)).toHaveLength(1);
    }
    expect(listNotifications(base.user.id)).toHaveLength(0);
    expect(listNotifications(base.instructor.id)).toHaveLength(0);
  });

  it("never notifies an Admin who raised the Refund Request", () => {
    const other = addUser("Ben Admin", UserRole.Admin);
    const request = openRefundRequest(admin.id);

    notify(NotificationKind.RefundRequested, request.id, admin.id);

    expect(listNotifications(admin.id)).toHaveLength(0);
    expect(listNotifications(other.id)).toHaveLength(1);
  });

  it("names the learner and course and links to the Refund Requests screen", () => {
    const request = openRefundRequest(base.user.id);

    notify(NotificationKind.RefundRequested, request.id, base.user.id);

    expect(listNotifications(admin.id).map(renderNotification)).toEqual([
      {
        text: "**Test User** requested a refund on **Test Course**",
        link: "/admin/refund-requests",
      },
    ]);
  });
});

describe("read state", () => {
  /** Three decided Refund Requests, so the learner has three notifications. */
  function threeNotificationsFor(learnerId: number) {
    for (let i = 0; i < 3; i++) {
      notify(
        NotificationKind.RefundDecided,
        openRefundRequest(learnerId).id,
        admin.id
      );
    }
    return listNotifications(learnerId);
  }

  it("lists newest first", () => {
    const [newest, , oldest] = threeNotificationsFor(base.user.id);
    expect(newest.id).toBeGreaterThan(oldest.id);
  });

  it("counts every new notification as unread", () => {
    expect(countUnreadNotifications(base.user.id)).toBe(0);

    threeNotificationsFor(base.user.id);

    expect(countUnreadNotifications(base.user.id)).toBe(3);
    expect(countUnreadNotifications(admin.id)).toBe(0);
  });

  it("marks one read and leaves the others unread", () => {
    const [first] = threeNotificationsFor(base.user.id);

    expect(markNotificationRead(first.id, base.user.id)).toBe(true);

    expect(countUnreadNotifications(base.user.id)).toBe(2);
    const stillUnread = listNotifications(base.user.id).filter(
      (n) => n.readAt === null
    );
    expect(stillUnread.map((n) => n.id)).not.toContain(first.id);
  });

  it("refuses to mark another user's notification read", () => {
    const [first] = threeNotificationsFor(base.user.id);

    expect(markNotificationRead(first.id, base.instructor.id)).toBe(false);

    expect(countUnreadNotifications(base.user.id)).toBe(3);
  });

  it("does not change read state by listing", () => {
    threeNotificationsFor(base.user.id);
    listNotifications(base.user.id);
    listNotifications(base.user.id);

    expect(countUnreadNotifications(base.user.id)).toBe(3);
  });

  it("marks all of one user's notifications read, and only theirs", () => {
    const other = addUser("Other Learner", UserRole.Student);
    threeNotificationsFor(base.user.id);
    threeNotificationsFor(other.id);

    markAllNotificationsRead(base.user.id);

    expect(countUnreadNotifications(base.user.id)).toBe(0);
    expect(countUnreadNotifications(other.id)).toBe(3);
  });
});

/** A lesson in the base course, so learners and staff have somewhere to ask. */
function addLesson() {
  const courseModule = testDb
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get();
  return testDb
    .insert(schema.lessons)
    .values({ moduleId: courseModule.id, title: "First Steps", position: 1 })
    .returning()
    .get();
}

function ask(authorId: number, lessonId: number) {
  return createComment({
    authorId,
    lessonId,
    parentId: null,
    body: "How does this work?",
  });
}

function reply(authorId: number, question: { id: number; lessonId: number }) {
  return createComment({
    authorId,
    lessonId: question.lessonId,
    parentId: question.id,
    body: "Like this.",
  });
}

describe("new question", () => {
  it("notifies the course's Instructor and links to the Questions page", () => {
    const lesson = addLesson();

    ask(base.user.id, lesson.id);

    expect(
      listNotifications(base.instructor.id).map(renderNotification)
    ).toEqual([
      {
        text: "**Test User** asked a question on **First Steps**",
        link: "/instructor/questions",
      },
    ]);
    expect(listNotifications(base.user.id)).toHaveLength(0);
    expect(listNotifications(admin.id)).toHaveLength(0);
  });

  it("never notifies the Instructor about their own question", () => {
    const lesson = addLesson();

    ask(base.instructor.id, lesson.id);

    expect(listNotifications(base.instructor.id)).toHaveLength(0);
  });
});

describe("staff reply", () => {
  function enroll(userId: number) {
    return testDb
      .insert(schema.enrollments)
      .values({ userId, courseId: base.course.id })
      .returning()
      .get();
  }

  it("notifies the question's author when the Instructor replies, linking to the reply", () => {
    const lesson = addLesson();
    enroll(base.user.id);
    const question = ask(base.user.id, lesson.id);

    const answer = reply(base.instructor.id, question);

    expect(listNotifications(base.user.id).map(renderNotification)).toEqual([
      {
        text: "**Test Instructor** replied to your question on **First Steps**",
        link: `/courses/test-course/lessons/${lesson.id}#comment-${answer.id}`,
      },
    ]);
  });

  it("notifies the question's author when an Admin replies", () => {
    const lesson = addLesson();
    enroll(base.user.id);
    const question = ask(base.user.id, lesson.id);

    reply(admin.id, question);

    expect(listNotifications(base.user.id).map(renderNotification)).toEqual([
      expect.objectContaining({
        text: "**Ada Admin** replied to your question on **First Steps**",
      }),
    ]);
  });

  it("writes nothing when another learner replies", () => {
    const lesson = addLesson();
    const other = addUser("Other Learner", UserRole.Student);
    enroll(base.user.id);
    enroll(other.id);
    const question = ask(base.user.id, lesson.id);

    reply(other.id, question);

    expect(listNotifications(base.user.id)).toHaveLength(0);
    expect(listNotifications(other.id)).toHaveLength(0);
  });

  it("never notifies a staff member replying to their own question", () => {
    const lesson = addLesson();
    const question = ask(admin.id, lesson.id);

    reply(admin.id, question);

    expect(listNotifications(admin.id)).toHaveLength(0);
  });

  it("links to the course page once the learner's Enrollment has ended", () => {
    const lesson = addLesson();
    const enrollment = enroll(base.user.id);
    const question = ask(base.user.id, lesson.id);
    reply(base.instructor.id, question);

    testDb
      .update(schema.enrollments)
      .set({ endedAt: new Date().toISOString() })
      .where(eq(schema.enrollments.id, enrollment.id))
      .run();

    expect(listNotifications(base.user.id).map(renderNotification)).toEqual([
      {
        text: "**Test Instructor** replied to your question on **First Steps**",
        link: "/courses/test-course",
      },
    ]);
  });

  it("links to the lesson without the anchor once the reply is deleted", () => {
    const lesson = addLesson();
    enroll(base.user.id);
    const question = ask(base.user.id, lesson.id);
    const answer = reply(base.instructor.id, question);

    testDb
      .update(schema.comments)
      .set({ deletedAt: new Date().toISOString() })
      .where(eq(schema.comments.id, answer.id))
      .run();

    expect(listNotifications(base.user.id).map(renderNotification)).toEqual([
      {
        text: "**Test Instructor** replied to your question on **First Steps**",
        link: `/courses/test-course/lessons/${lesson.id}`,
      },
    ]);
  });
});

describe("seat claimed", () => {
  /** A team with a Team Licence on the base course; `admins` and `members` join it. */
  function teamLicence({
    admins,
    members = [],
  }: {
    admins: number[];
    members?: number[];
  }) {
    const team = testDb.insert(schema.teams).values({}).returning().get();
    const roles = [
      ...admins.map((userId) => ({ userId, role: TeamMemberRole.Admin })),
      ...members.map((userId) => ({ userId, role: TeamMemberRole.Member })),
    ];
    for (const { userId, role } of roles) {
      testDb
        .insert(schema.teamMembers)
        .values({ teamId: team.id, userId, role })
        .run();
    }
    const purchase = testDb
      .insert(schema.purchases)
      .values({
        userId: admins[0],
        courseId: base.course.id,
        amountPaid: 39500,
      })
      .returning()
      .get();
    return { team, purchase };
  }

  /** `learnerId` claims a fresh Team Seat on the licence, as the redeem flow does. */
  function claimSeat(
    licence: ReturnType<typeof teamLicence>,
    learnerId: number
  ) {
    const seat = testDb
      .insert(schema.coupons)
      .values({
        teamId: licence.team.id,
        courseId: base.course.id,
        purchaseId: licence.purchase.id,
        code: `SEAT-${Math.random().toString(36).slice(2)}`,
        redeemedByUserId: learnerId,
        redeemedAt: new Date().toISOString(),
      })
      .returning()
      .get();
    notify(NotificationKind.SeatClaimed, seat.id, learnerId);
    return seat;
  }

  it("notifies every Team Admin of the team, and no plain member", () => {
    const bossy = addUser("Bossy Admin", UserRole.Student);
    const second = addUser("Second Admin", UserRole.Student);
    const member = addUser("Plain Member", UserRole.Student);
    const licence = teamLicence({
      admins: [bossy.id, second.id],
      members: [member.id],
    });

    claimSeat(licence, base.user.id);

    expect(listNotifications(bossy.id)).toHaveLength(1);
    expect(listNotifications(second.id)).toHaveLength(1);
    expect(listNotifications(member.id)).toHaveLength(0);
    expect(listNotifications(base.user.id)).toHaveLength(0);
  });

  it("never notifies a Team Admin who claims a seat on their own team", () => {
    const bossy = addUser("Bossy Admin", UserRole.Student);
    const second = addUser("Second Admin", UserRole.Student);
    const licence = teamLicence({ admins: [bossy.id, second.id] });

    claimSeat(licence, bossy.id);

    expect(listNotifications(bossy.id)).toHaveLength(0);
    expect(listNotifications(second.id)).toHaveLength(1);
  });

  it("names the learner and course and links to the Team page", () => {
    const bossy = addUser("Bossy Admin", UserRole.Student);
    const licence = teamLicence({ admins: [bossy.id] });

    claimSeat(licence, base.user.id);

    expect(listNotifications(bossy.id).map(renderNotification)).toEqual([
      {
        text: "**Test User** claimed a seat on **Test Course**",
        link: "/team",
      },
    ]);
  });
});
