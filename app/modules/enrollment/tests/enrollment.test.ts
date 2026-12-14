import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import {
  buyCourse,
  buyTeamLicence,
  claimTeamSeat,
  type ClaimTeamSeatDeps,
} from "../server";

let db: ReturnType<typeof createTestDb>;
let base: ReturnType<typeof seedBaseData>;
let notified: [schema.NotificationKind, number, number][];

function claimDeps(): ClaimTeamSeatDeps {
  return {
    db,
    notify: (kind, referenceId, actorUserId) => {
      notified.push([kind, referenceId, actorUserId]);
    },
  };
}

function addUser(email: string) {
  return db
    .insert(schema.users)
    .values({ name: email, email, role: schema.UserRole.Student })
    .returning()
    .get();
}

function enrollmentsOf(userId: number) {
  return db
    .select()
    .from(schema.enrollments)
    .where(eq(schema.enrollments.userId, userId))
    .all();
}

function purchasesOf(userId: number) {
  return db
    .select()
    .from(schema.purchases)
    .where(eq(schema.purchases.userId, userId))
    .all();
}

function seatById(id: number) {
  return db
    .select()
    .from(schema.coupons)
    .where(eq(schema.coupons.id, id))
    .get();
}

/** A Team Licence bought by a fresh Team Admin from `country`, with its seats. */
function teamLicence(country: string | null, seatCount = 2) {
  const teamAdmin = addUser("team-admin@example.com");
  const licence = buyTeamLicence(
    {
      userId: teamAdmin.id,
      courseId: base.course.id,
      totalPrice: 2499 * seatCount,
      country,
      seatCount,
    },
    { db }
  );
  return { teamAdmin, ...licence };
}

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  notified = [];
});

describe("buyCourse", () => {
  it("records the Purchase with the buyer's country and enrols the learner", () => {
    const result = buyCourse(
      {
        userId: base.user.id,
        courseId: base.course.id,
        pricePaid: 2499,
        country: "IN",
      },
      { db }
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.purchase).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
      amountPaid: 2499,
      country: "IN",
    });
    expect(result.enrollment).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
      endedAt: null,
    });
    expect(purchasesOf(base.user.id)).toEqual([result.purchase]);
    expect(enrollmentsOf(base.user.id)).toEqual([result.enrollment]);
  });

  it("records a Purchase with no country when the country is unknown", () => {
    const result = buyCourse(
      {
        userId: base.user.id,
        courseId: base.course.id,
        pricePaid: 4999,
        country: null,
      },
      { db }
    );

    expect(result.ok && result.purchase.country).toBeNull();
  });

  it("refuses a learner who already holds an Enrollment, and writes nothing", () => {
    const input = {
      userId: base.user.id,
      courseId: base.course.id,
      pricePaid: 2499,
      country: "US",
    };
    buyCourse(input, { db });

    const second = buyCourse(input, { db });

    expect(second).toEqual({
      ok: false,
      reason: "already-enrolled",
      message: "You are already enrolled in this course",
    });
    expect(purchasesOf(base.user.id)).toHaveLength(1);
    expect(enrollmentsOf(base.user.id)).toHaveLength(1);
  });

  it("gives a new Enrollment to a learner who buys again after an Approved Refund Request", () => {
    const input = {
      userId: base.user.id,
      courseId: base.course.id,
      pricePaid: 2499,
      country: "US",
    };
    const first = buyCourse(input, { db });
    if (!first.ok) throw new Error("first purchase was refused");
    db.update(schema.enrollments)
      .set({ endedAt: "2026-02-01T00:00:00.000Z" })
      .where(eq(schema.enrollments.id, first.enrollment.id))
      .run();

    const second = buyCourse(input, { db });

    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.enrollment.id).not.toBe(first.enrollment.id);
    expect(second.enrollment.endedAt).toBeNull();
    expect(purchasesOf(base.user.id)).toHaveLength(2);
    expect(enrollmentsOf(base.user.id)).toHaveLength(2);
  });

  it("refuses a course that does not exist", () => {
    const result = buyCourse(
      { userId: base.user.id, courseId: 9999, pricePaid: 2499, country: "US" },
      { db }
    );

    expect(result).toEqual({
      ok: false,
      reason: "course-not-found",
      message: "Course not found",
    });
    expect(purchasesOf(base.user.id)).toHaveLength(0);
  });
});

describe("buyTeamLicence", () => {
  it("creates the Purchase, the team and one unclaimed Team Seat per seat", () => {
    const { teamAdmin, purchase, team, teamSeats } = teamLicence("IN", 3);

    expect(purchase).toMatchObject({
      userId: teamAdmin.id,
      courseId: base.course.id,
      amountPaid: 2499 * 3,
      country: "IN",
    });
    expect(
      db
        .select()
        .from(schema.teamMembers)
        .where(eq(schema.teamMembers.teamId, team.id))
        .all()
    ).toMatchObject([
      { userId: teamAdmin.id, role: schema.TeamMemberRole.Admin },
    ]);

    const rows = db.select().from(schema.coupons).all();
    expect(rows).toHaveLength(3);
    expect(rows).toEqual(teamSeats);
    for (const seat of rows) {
      expect(seat).toMatchObject({
        teamId: team.id,
        courseId: base.course.id,
        purchaseId: purchase.id,
        redeemedByUserId: null,
        redeemedAt: null,
      });
    }
    expect(new Set(rows.map((seat) => seat.code)).size).toBe(3);
  });

  it("does not enrol the Team Admin", () => {
    const { teamAdmin } = teamLicence("US");

    expect(enrollmentsOf(teamAdmin.id)).toHaveLength(0);
  });

  it("reuses the team of a Team Admin who buys a second Team Licence", () => {
    const { teamAdmin, team } = teamLicence("US", 1);

    const second = buyTeamLicence(
      {
        userId: teamAdmin.id,
        courseId: base.course.id,
        totalPrice: 2499,
        country: "US",
        seatCount: 1,
      },
      { db }
    );

    expect(second.team.id).toBe(team.id);
    expect(db.select().from(schema.teams).all()).toHaveLength(1);
    expect(db.select().from(schema.teamMembers).all()).toHaveLength(1);
  });

  it("lets a learner who already holds an Enrollment buy a Team Licence", () => {
    buyCourse(
      {
        userId: base.user.id,
        courseId: base.course.id,
        pricePaid: 2499,
        country: "US",
      },
      { db }
    );

    const licence = buyTeamLicence(
      {
        userId: base.user.id,
        courseId: base.course.id,
        totalPrice: 2499,
        country: "US",
        seatCount: 1,
      },
      { db }
    );

    expect(licence.teamSeats).toHaveLength(1);
    expect(enrollmentsOf(base.user.id)).toHaveLength(1);
  });
});

describe("claimTeamSeat", () => {
  it("marks the seat claimed, enrols the learner and notifies", () => {
    const { teamSeats } = teamLicence("IN");
    const seat = teamSeats[0];

    const result = claimTeamSeat(
      { code: seat.code, userId: base.user.id, country: "IN" },
      claimDeps()
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.enrollment).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
      endedAt: null,
    });
    expect(enrollmentsOf(base.user.id)).toEqual([result.enrollment]);
    const claimed = seatById(seat.id);
    expect(claimed?.redeemedByUserId).toBe(base.user.id);
    expect(claimed?.redeemedAt).not.toBeNull();
    expect(notified).toEqual([
      [schema.NotificationKind.SeatClaimed, seat.id, base.user.id],
    ]);
  });

  it("lets anyone claim a seat on a Team Licence with no recorded country", () => {
    const { teamSeats } = teamLicence(null);

    const result = claimTeamSeat(
      { code: teamSeats[0].code, userId: base.user.id, country: null },
      claimDeps()
    );

    expect(result.ok).toBe(true);
  });

  it("refuses an unknown code", () => {
    const result = claimTeamSeat(
      { code: "no-such-code", userId: base.user.id, country: "US" },
      claimDeps()
    );

    expect(result).toEqual({
      ok: false,
      reason: "seat-not-found",
      message: "Coupon not found",
    });
    expect(notified).toEqual([]);
  });

  it("refuses a seat that was already claimed", () => {
    const { teamSeats } = teamLicence("US");
    const seat = teamSeats[0];
    claimTeamSeat(
      { code: seat.code, userId: base.user.id, country: "US" },
      claimDeps()
    );
    notified = [];
    const other = addUser("other@example.com");

    const result = claimTeamSeat(
      { code: seat.code, userId: other.id, country: "US" },
      claimDeps()
    );

    expect(result).toEqual({
      ok: false,
      reason: "seat-already-claimed",
      message: "Coupon has already been redeemed",
    });
    expect(seatById(seat.id)?.redeemedByUserId).toBe(base.user.id);
    expect(enrollmentsOf(other.id)).toHaveLength(0);
    expect(notified).toEqual([]);
  });

  it("refuses a learner who already holds an Enrollment, leaving the seat free", () => {
    const { teamSeats } = teamLicence("US");
    const seat = teamSeats[0];
    buyCourse(
      {
        userId: base.user.id,
        courseId: base.course.id,
        pricePaid: 4999,
        country: "US",
      },
      { db }
    );

    const result = claimTeamSeat(
      { code: seat.code, userId: base.user.id, country: "US" },
      claimDeps()
    );

    expect(result).toEqual({
      ok: false,
      reason: "already-enrolled",
      message: "You are already enrolled in this course",
    });
    expect(seatById(seat.id)?.redeemedByUserId).toBeNull();
    expect(enrollmentsOf(base.user.id)).toHaveLength(1);
    expect(notified).toEqual([]);
  });

  it("lets a learner whose Enrollment ended claim a seat", () => {
    const { teamSeats } = teamLicence("US");
    db.insert(schema.enrollments)
      .values({
        userId: base.user.id,
        courseId: base.course.id,
        endedAt: "2026-02-01T00:00:00.000Z",
      })
      .run();

    const result = claimTeamSeat(
      { code: teamSeats[0].code, userId: base.user.id, country: "US" },
      claimDeps()
    );

    expect(result.ok).toBe(true);
    expect(enrollmentsOf(base.user.id)).toHaveLength(2);
  });

  it("refuses a claim from a country other than the purchaser's", () => {
    const { teamSeats } = teamLicence("IN");
    const seat = teamSeats[0];

    const result = claimTeamSeat(
      { code: seat.code, userId: base.user.id, country: "US" },
      claimDeps()
    );

    expect(result).toEqual({
      ok: false,
      reason: "country-mismatch",
      message:
        "This coupon can only be redeemed from the same country as the purchaser",
    });
    expect(seatById(seat.id)?.redeemedByUserId).toBeNull();
    expect(enrollmentsOf(base.user.id)).toHaveLength(0);
    expect(notified).toEqual([]);
  });

  it("refuses a claim from an unknown country on a Team Licence with a country", () => {
    const { teamSeats } = teamLicence("IN");

    const result = claimTeamSeat(
      { code: teamSeats[0].code, userId: base.user.id, country: null },
      claimDeps()
    );

    expect(!result.ok && result.reason).toBe("country-mismatch");
  });
});
