import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { courseAccess } from "../server";

let db: ReturnType<typeof createTestDb>;
let base: ReturnType<typeof seedBaseData>;
let lookups: number;
let currentCountry: string | null;

/** A country lookup that answers `currentCountry` and counts its calls. */
function lookupCountry() {
  lookups++;
  return Promise.resolve(currentCountry);
}

function accessFor(userId: number | null, courseId = base.course.id) {
  return courseAccess({ userId, courseId }, { db, lookupCountry });
}

/** Turns the seeded course into a paid course with discounted pricing. */
function makeDiscountable(courseId = base.course.id) {
  db.update(schema.courses)
    .set({ price: 4999, pppEnabled: true })
    .where(eq(schema.courses.id, courseId))
    .run();
}

function enroll(userId: number, endedAt: string | null = null) {
  db.insert(schema.enrollments)
    .values({ userId, courseId: base.course.id, endedAt })
    .run();
}

function buy(userId: number, country: string | null, createdAt: string) {
  db.insert(schema.purchases)
    .values({
      userId,
      courseId: base.course.id,
      amountPaid: 2499,
      country,
      createdAt,
    })
    .run();
}

function addUser(role: schema.UserRole, email: string) {
  return db
    .insert(schema.users)
    .values({ name: email, email, role })
    .returning()
    .get();
}

const NO_ACCESS = {
  isCourseStaff: false,
  enrolled: false,
  canViewContent: false,
  countryBlock: null,
};

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  lookups = 0;
  currentCountry = "US";
  makeDiscountable();
});

describe("signed out", () => {
  it("grants nothing without a user id", async () => {
    expect(await accessFor(null)).toEqual(NO_ACCESS);
    expect(lookups).toBe(0);
  });

  it("grants nothing for a user id with no user row", async () => {
    expect(await accessFor(9999)).toEqual(NO_ACCESS);
    expect(lookups).toBe(0);
  });
});

describe("Course Staff", () => {
  it("lets an Admin read any course's content without an Enrollment", async () => {
    const admin = addUser(schema.UserRole.Admin, "admin@example.com");

    expect(await accessFor(admin.id)).toEqual({
      isCourseStaff: true,
      enrolled: false,
      canViewContent: true,
      countryBlock: null,
    });
    expect(lookups).toBe(0);
  });

  it("lets the course's own Instructor read its content", async () => {
    expect(await accessFor(base.instructor.id)).toEqual({
      isCourseStaff: true,
      enrolled: false,
      canViewContent: true,
      countryBlock: null,
    });
    expect(lookups).toBe(0);
  });

  it("never looks up the country, even for enrolled staff with a discounted Purchase", async () => {
    enroll(base.instructor.id);
    buy(base.instructor.id, "IN", "2026-01-01T00:00:00.000Z");

    const access = await accessFor(base.instructor.id);

    expect(access.canViewContent).toBe(true);
    expect(lookups).toBe(0);
  });

  it("treats an Instructor who does not own the course like any learner", async () => {
    const other = addUser(schema.UserRole.Instructor, "other@example.com");

    expect(await accessFor(other.id)).toEqual(NO_ACCESS);
    expect(lookups).toBe(0);
  });
});

describe("learners", () => {
  it("does not look up the country for an unenrolled learner", async () => {
    buy(base.user.id, "IN", "2026-01-01T00:00:00.000Z");

    expect(await accessFor(base.user.id)).toEqual(NO_ACCESS);
    expect(lookups).toBe(0);
  });

  it("lets an enrolled learner on a full-price Purchase read content", async () => {
    enroll(base.user.id);
    buy(base.user.id, "US", "2026-01-01T00:00:00.000Z");
    currentCountry = "IN";

    expect(await accessFor(base.user.id)).toEqual({
      isCourseStaff: false,
      enrolled: true,
      canViewContent: true,
      countryBlock: null,
    });
  });

  it("refuses content on an Ended Enrollment", async () => {
    enroll(base.user.id, "2026-02-01T00:00:00.000Z");
    buy(base.user.id, "US", "2026-01-01T00:00:00.000Z");

    expect(await accessFor(base.user.id)).toEqual(NO_ACCESS);
    expect(lookups).toBe(0);
  });
});

describe("the purchase-country rule", () => {
  it("blocks a discounted Purchase seen from another country", async () => {
    enroll(base.user.id);
    buy(base.user.id, "IN", "2026-01-01T00:00:00.000Z");
    currentCountry = "US";

    expect(await accessFor(base.user.id)).toEqual({
      isCourseStaff: false,
      enrolled: true,
      canViewContent: false,
      countryBlock: { currentCountry: "US", purchaseCountry: "IN" },
    });
    expect(lookups).toBe(1);
  });

  it("lets a discounted Purchase through from the same country", async () => {
    enroll(base.user.id);
    buy(base.user.id, "IN", "2026-01-01T00:00:00.000Z");
    currentCountry = "IN";

    const access = await accessFor(base.user.id);

    expect(access.canViewContent).toBe(true);
    expect(access.countryBlock).toBeNull();
  });

  it("lets a discounted Purchase through when the country is unknown", async () => {
    enroll(base.user.id);
    buy(base.user.id, "IN", "2026-01-01T00:00:00.000Z");
    currentCountry = null;

    const access = await accessFor(base.user.id);

    expect(access.canViewContent).toBe(true);
    expect(access.countryBlock).toBeNull();
  });

  it("lets the latest Purchase decide after an Approved Refund Request", async () => {
    // First Purchase discounted in India, refunded, Enrollment ended; then
    // bought again at full price from the US.
    enroll(base.user.id, "2026-02-01T00:00:00.000Z");
    buy(base.user.id, "IN", "2026-01-01T00:00:00.000Z");
    enroll(base.user.id);
    buy(base.user.id, "US", "2026-03-01T00:00:00.000Z");
    currentCountry = "US";

    const access = await accessFor(base.user.id);

    expect(access.canViewContent).toBe(true);
    expect(access.countryBlock).toBeNull();
  });

  it("does not look up the country when the course has no discounted pricing", async () => {
    db.update(schema.courses)
      .set({ pppEnabled: false })
      .where(eq(schema.courses.id, base.course.id))
      .run();
    enroll(base.user.id);
    buy(base.user.id, "IN", "2026-01-01T00:00:00.000Z");

    expect((await accessFor(base.user.id)).canViewContent).toBe(true);
    expect(lookups).toBe(0);
  });

  it("does not look up the country for a Purchase with no recorded country", async () => {
    enroll(base.user.id);
    buy(base.user.id, null, "2026-01-01T00:00:00.000Z");

    expect((await accessFor(base.user.id)).canViewContent).toBe(true);
    expect(lookups).toBe(0);
  });
});
