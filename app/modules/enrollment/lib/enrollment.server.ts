import crypto from "crypto";
import { and, eq } from "drizzle-orm";
import { db as liveDb } from "~/db";
import {
  coupons,
  courses,
  enrollments,
  purchases,
  teamMembers,
  teams,
  NotificationKind,
  TeamMemberRole,
} from "~/db/schema";
import { enrolledIn } from "~/modules/course-access/server";

// ─── Enrollment ───
// Every write that grants access to a course: buying a course, buying a Team
// Licence and claiming a Team Seat. The entry point in ../server.ts wires the
// live database and the Notifications writer; here both arrive as deps, so
// tests run the whole rule set against an in-memory database. Each write runs
// in one transaction, so a refusal or a crash leaves no half-made rows.

export type EnrollmentDeps = {
  /** The live drizzle instance in production, an in-memory one in tests. */
  db: typeof liveDb;
};

/** Writes the Notifications for something `actorUserId` just did. */
export type Notify = (
  kind: NotificationKind,
  referenceId: number,
  actorUserId: number
) => void;

export type ClaimTeamSeatDeps = EnrollmentDeps & { notify: Notify };

export type Purchase = typeof purchases.$inferSelect;
export type Enrollment = typeof enrollments.$inferSelect;
export type Team = typeof teams.$inferSelect;
export type TeamSeat = typeof coupons.$inferSelect;

/** A refusal, with the wording the routes have always shown. */
export type Refusal<Reason extends string> = {
  ok: false;
  reason: Reason;
  message: string;
};

export type BuyCourseInput = {
  userId: number;
  courseId: number;
  /** What the learner paid, in cents, after any discount. */
  pricePaid: number;
  /** Where the learner bought from (docs/adr/0006), or null if unknown. */
  country: string | null;
};

export type BuyCourseResult =
  | { ok: true; purchase: Purchase; enrollment: Enrollment }
  | Refusal<"already-enrolled" | "course-not-found">;

export type BuyTeamLicenceInput = {
  userId: number;
  courseId: number;
  /** What the Team Admin paid for every seat together, in cents. */
  totalPrice: number;
  country: string | null;
  seatCount: number;
};

export type TeamLicence = {
  purchase: Purchase;
  team: Team;
  teamSeats: TeamSeat[];
};

export type ClaimTeamSeatInput = {
  code: string;
  userId: number;
  /** Where the learner is now, or null if unknown. */
  country: string | null;
};

export type ClaimTeamSeatResult =
  | { ok: true; enrollment: Enrollment }
  | Refusal<
      | "seat-not-found"
      | "seat-already-claimed"
      | "already-enrolled"
      | "country-mismatch"
    >;

const ALREADY_ENROLLED = {
  ok: false,
  reason: "already-enrolled",
  message: "You are already enrolled in this course",
} as const;

type Tx = Parameters<Parameters<(typeof liveDb)["transaction"]>[0]>[0];

function holdsEnrollment(tx: Tx, userId: number, courseId: number) {
  return !!tx
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(enrolledIn(userId, courseId))
    .get();
}

function enrol(tx: Tx, userId: number, courseId: number) {
  return tx.insert(enrollments).values({ userId, courseId }).returning().get();
}

function recordPurchase(
  tx: Tx,
  userId: number,
  courseId: number,
  amountPaid: number,
  country: string | null
) {
  return tx
    .insert(purchases)
    .values({ userId, courseId, amountPaid, country })
    .returning()
    .get();
}

/**
 * A learner buys a course for themselves: one Purchase, one Enrollment.
 * Refused while they hold an Enrollment that has not ended; after an Approved
 * Refund Request a new Purchase brings a new Enrollment.
 */
export function buyCourse(
  { userId, courseId, pricePaid, country }: BuyCourseInput,
  { db }: EnrollmentDeps
): BuyCourseResult {
  return db.transaction((tx): BuyCourseResult => {
    if (holdsEnrollment(tx, userId, courseId)) return ALREADY_ENROLLED;

    const course = tx
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.id, courseId))
      .get();
    if (!course) {
      return {
        ok: false,
        reason: "course-not-found",
        message: "Course not found",
      };
    }

    const purchase = recordPurchase(tx, userId, courseId, pricePaid, country);
    const enrollment = enrol(tx, userId, courseId);
    return { ok: true, purchase, enrollment };
  });
}

// A Team Admin keeps one team across all their Team Licences.
function findOrCreateTeam(tx: Tx, userId: number): Team {
  const membership = tx
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(
      and(
        eq(teamMembers.userId, userId),
        eq(teamMembers.role, TeamMemberRole.Admin)
      )
    )
    .get();
  const existing = membership
    ? tx.select().from(teams).where(eq(teams.id, membership.teamId)).get()
    : undefined;
  if (existing) return existing;

  const team = tx.insert(teams).values({}).returning().get();
  tx.insert(teamMembers)
    .values({ teamId: team.id, userId, role: TeamMemberRole.Admin })
    .run();
  return team;
}

/**
 * A Team Admin buys a Team Licence: one Purchase and one unclaimed Team Seat
 * per seat, each with its own code. The Team Admin is not enrolled.
 */
export function buyTeamLicence(
  { userId, courseId, totalPrice, country, seatCount }: BuyTeamLicenceInput,
  { db }: EnrollmentDeps
): TeamLicence {
  return db.transaction((tx) => {
    const purchase = recordPurchase(tx, userId, courseId, totalPrice, country);
    const team = findOrCreateTeam(tx, userId);
    const teamSeats: TeamSeat[] = [];
    for (let i = 0; i < seatCount; i++) {
      teamSeats.push(
        tx
          .insert(coupons)
          .values({
            teamId: team.id,
            courseId,
            code: crypto.randomBytes(12).toString("base64url"),
            purchaseId: purchase.id,
          })
          .returning()
          .get()
      );
    }
    return { purchase, team, teamSeats };
  });
}

/**
 * A learner claims a Team Seat with its code. Refused when the code is
 * unknown, the seat is already claimed, the learner already holds an
 * Enrollment, or they are not in the purchaser's country. On success the
 * seat is theirs, they are enrolled, and the Team Admins are notified.
 */
export function claimTeamSeat(
  { code, userId, country }: ClaimTeamSeatInput,
  { db, notify }: ClaimTeamSeatDeps
): ClaimTeamSeatResult {
  type Claimed =
    | { ok: true; enrollment: Enrollment; seatId: number }
    | Exclude<ClaimTeamSeatResult, { ok: true }>;
  const result = db.transaction((tx): Claimed => {
    const seat = tx.select().from(coupons).where(eq(coupons.code, code)).get();
    if (!seat) {
      return {
        ok: false,
        reason: "seat-not-found",
        message: "Coupon not found",
      };
    }
    if (seat.redeemedByUserId !== null) {
      return {
        ok: false,
        reason: "seat-already-claimed",
        message: "Coupon has already been redeemed",
      };
    }
    if (holdsEnrollment(tx, userId, seat.courseId)) return ALREADY_ENROLLED;

    const purchase = tx
      .select({ country: purchases.country })
      .from(purchases)
      .where(eq(purchases.id, seat.purchaseId))
      .get();
    if (purchase?.country && purchase.country !== (country ?? "")) {
      return {
        ok: false,
        reason: "country-mismatch",
        message:
          "This coupon can only be redeemed from the same country as the purchaser",
      };
    }

    tx.update(coupons)
      .set({ redeemedByUserId: userId, redeemedAt: new Date().toISOString() })
      .where(eq(coupons.id, seat.id))
      .run();
    const enrollment = enrol(tx, userId, seat.courseId);
    return { ok: true, enrollment, seatId: seat.id };
  });

  if (!result.ok) return result;
  notify(NotificationKind.SeatClaimed, result.seatId, userId);
  return { ok: true, enrollment: result.enrollment };
}
