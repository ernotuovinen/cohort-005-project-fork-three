import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import {
  getInstructorAnalytics,
  type AnalyticsRequest,
} from "./instructor-analytics.server";

// Every test pins the clock here. Local time, like the refund rules, because
// the refund window is counted in the learner's calendar days.
const now = new Date(2026, 5, 15, 12, 0); // 15 Jun 2026, midday

/** A moment `days` before `now`, at the given local hour. */
function daysAgo(days: number, hour = 12): string {
  const when = new Date(now);
  when.setDate(when.getDate() - days);
  when.setHours(hour, 0, 0, 0);
  return when.toISOString();
}

let db: ReturnType<typeof createTestDb>;
let base: ReturnType<typeof seedBaseData>;

function buy(courseId: number, amountPaid: number, createdAt: string) {
  return db
    .insert(schema.purchases)
    .values({ userId: base.user.id, courseId, amountPaid, createdAt })
    .returning()
    .get();
}

function request(overrides: Partial<AnalyticsRequest> = {}): AnalyticsRequest {
  return {
    viewer: { userId: base.instructor.id, isAdmin: false },
    range: "30d",
    tab: "overview",
    requestedInstructorId: null,
    requestedCourseId: null,
    ...overrides,
  };
}

function analytics(overrides: Partial<AnalyticsRequest> = {}) {
  return getInstructorAnalytics(request(overrides), { db, now });
}

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

describe("refund exposure", () => {
  it("reports nothing when no purchase is still inside its window", () => {
    buy(base.course.id, 7900, daysAgo(20));

    expect(analytics().refundExposure).toEqual({
      grossCents: 0,
      netCents: 0,
      purchaseCount: 0,
      sharePercent: 0,
      closingTodayCount: 0,
      courses: [],
    });
  });

  it("counts whole days left, from a purchase made yesterday", () => {
    buy(base.course.id, 7900, daysAgo(1));

    const exposure = analytics().refundExposure;

    expect(exposure.grossCents).toBe(7900);
    expect(exposure.purchaseCount).toBe(1);
    expect(exposure.sharePercent).toBe(100);
    expect(exposure.courses).toEqual([
      {
        courseId: base.course.id,
        title: "Test Course",
        grossCents: 7900,
        purchaseCount: 1,
        daysLeft: 13,
      },
    ]);
  });

  it("gives a late-evening buyer the whole of their fourteenth day", () => {
    buy(base.course.id, 7900, daysAgo(14, 23));

    const exposure = analytics().refundExposure;

    expect(exposure.purchaseCount).toBe(1);
    expect(exposure.closingTodayCount).toBe(1);
    expect(exposure.courses[0].daysLeft).toBe(0);
  });

  it("excludes a purchase whose window closed yesterday, but keeps it in gross", () => {
    buy(base.course.id, 7900, daysAgo(15));
    buy(base.course.id, 2100, daysAgo(2));

    const result = analytics();

    expect(result.summary.grossCents).toBe(10000);
    expect(result.refundExposure.grossCents).toBe(2100);
    expect(result.refundExposure.sharePercent).toBe(21);
  });

  it("headlines a course by its most urgent purchase, not its newest", () => {
    buy(base.course.id, 7900, daysAgo(1));
    buy(base.course.id, 7900, daysAgo(10));

    const [course] = analytics().refundExposure.courses;

    expect(course.purchaseCount).toBe(2);
    expect(course.grossCents).toBe(15800);
    expect(course.daysLeft).toBe(4);
  });
});

describe("range cutoff", () => {
  it("measures the range from the injected moment", () => {
    buy(base.course.id, 5000, daysAgo(40));
    buy(base.course.id, 3000, daysAgo(5));

    expect(analytics({ range: "30d" }).summary.grossCents).toBe(3000);
    expect(analytics({ range: "all" }).summary.grossCents).toBe(8000);
  });
});

describe("who may see what", () => {
  let otherInstructorCourseId: number;

  beforeEach(() => {
    const other = db
      .insert(schema.users)
      .values({
        name: "Other Instructor",
        email: "other@example.com",
        role: schema.UserRole.Instructor,
      })
      .returning()
      .get();

    otherInstructorCourseId = db
      .insert(schema.courses)
      .values({
        title: "Other Course",
        slug: "other-course",
        description: "Someone else's course",
        salesCopy: "Other",
        instructorId: other.id,
        categoryId: base.category.id,
        status: schema.CourseStatus.Published,
      })
      .returning()
      .get().id;

    buy(base.course.id, 1000, daysAgo(1));
    buy(otherInstructorCourseId, 9000, daysAgo(1));
  });

  it("pins an instructor to their own figures whatever the URL asks for", () => {
    const result = analytics({
      requestedInstructorId: 999,
      requestedCourseId: otherInstructorCourseId,
    });

    expect(result.instructorId).toBe(base.instructor.id);
    expect(result.summary.grossCents).toBe(1000);
    expect(result.selectedCourseId).toBeNull();
    expect(result.courseOptions).toEqual([
      { courseId: base.course.id, title: "Test Course" },
    ]);
  });

  it("lets an admin see every instructor at once", () => {
    const result = analytics({
      viewer: { userId: base.instructor.id, isAdmin: true },
      requestedInstructorId: null,
    });

    expect(result.instructorId).toBeNull();
    expect(result.summary.grossCents).toBe(10000);
    expect(result.instructors.map((row) => row.name)).toEqual([
      "Other Instructor",
      "Test Instructor",
    ]);
  });
});
