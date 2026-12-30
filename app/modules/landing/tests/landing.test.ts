import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { getFeaturedCourses, getLandingStats } from "../server";

let db: ReturnType<typeof createTestDb>;
let base: ReturnType<typeof seedBaseData>;

function addCourse(
  slug: string,
  opts: {
    status?: schema.CourseStatus;
    instructorId?: number;
    createdAt?: string;
  } = {}
) {
  return db
    .insert(schema.courses)
    .values({
      title: `Course ${slug}`,
      slug,
      description: `About ${slug}`,
      salesCopy: "Buy it.",
      instructorId: opts.instructorId ?? base.instructor.id,
      categoryId: base.category.id,
      status: opts.status ?? schema.CourseStatus.Published,
      ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
    })
    .returning()
    .get();
}

function addUser(email: string, role = schema.UserRole.Student) {
  return db
    .insert(schema.users)
    .values({ name: email, email, role })
    .returning()
    .get();
}

function enroll(userId: number, courseId: number, ended = false) {
  db.insert(schema.enrollments)
    .values({
      userId,
      courseId,
      endedAt: ended ? new Date().toISOString() : null,
    })
    .run();
}

function addLessons(courseId: number, count: number) {
  const mod = db
    .insert(schema.modules)
    .values({ courseId, title: "Module", position: 1 })
    .returning()
    .get();
  for (let i = 1; i <= count; i++) {
    db.insert(schema.lessons)
      .values({ moduleId: mod.id, title: `Lesson ${i}`, position: i })
      .run();
  }
}

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

describe("getLandingStats", () => {
  it("is all zeros with nothing published", () => {
    const empty = createTestDb();
    expect(getLandingStats({ db: empty })).toEqual({
      courses: 0,
      instructors: 0,
      learners: 0,
      lessons: 0,
    });
  });

  it("counts published courses and their distinct Instructors only", () => {
    const other = addUser("other@example.com", schema.UserRole.Instructor);
    const drafter = addUser("drafter@example.com", schema.UserRole.Instructor);
    addCourse("second");
    addCourse("third", { instructorId: other.id });
    addCourse("draft", {
      instructorId: drafter.id,
      status: schema.CourseStatus.Draft,
    });
    addCourse("archived", { status: schema.CourseStatus.Archived });

    const stats = getLandingStats({ db });

    expect(stats.courses).toBe(3);
    expect(stats.instructors).toBe(2);
  });

  it("counts every published course, past any row cap", () => {
    for (let i = 0; i < 60; i++) addCourse(`bulk-${i}`);

    expect(getLandingStats({ db }).courses).toBe(61);
  });

  it("counts each learner once, skipping Ended Enrollments and drafts", () => {
    const second = addCourse("second");
    const draft = addCourse("draft", { status: schema.CourseStatus.Draft });
    const refunded = addUser("refunded@example.com");
    const drafty = addUser("drafty@example.com");
    enroll(base.user.id, base.course.id);
    enroll(base.user.id, second.id);
    enroll(refunded.id, base.course.id, true);
    enroll(drafty.id, draft.id);

    expect(getLandingStats({ db }).learners).toBe(1);
  });

  it("counts lessons in published courses only", () => {
    const draft = addCourse("draft", { status: schema.CourseStatus.Draft });
    addLessons(base.course.id, 3);
    addLessons(base.course.id, 2);
    addLessons(draft.id, 4);

    expect(getLandingStats({ db }).lessons).toBe(5);
  });
});

describe("getFeaturedCourses", () => {
  it("is empty with nothing published", () => {
    expect(getFeaturedCourses(3, { db: createTestDb() })).toEqual([]);
  });

  it("puts the most enrolled course first, ignoring Ended Enrollments", () => {
    const popular = addCourse("popular", { createdAt: "2020-01-01" });
    const learners = [1, 2, 3].map((n) => addUser(`l${n}@example.com`));
    learners.forEach((l) => enroll(l.id, popular.id));
    enroll(learners[0].id, base.course.id);
    // Three refunds would outrank `popular` if Ended Enrollments counted.
    learners.forEach((l) => enroll(l.id, base.course.id, true));

    const featured = getFeaturedCourses(3, { db });

    expect(featured.map((c) => c.slug)).toEqual(["popular", "test-course"]);
    expect(featured.map((c) => c.learnerCount)).toEqual([3, 1]);
  });

  it("counts a learner holding two active Enrollments on a course once", () => {
    enroll(base.user.id, base.course.id);
    enroll(base.user.id, base.course.id);

    expect(getFeaturedCourses(3, { db })[0].learnerCount).toBe(1);
  });

  it("breaks ties newest first and stops at the limit", () => {
    db.update(schema.courses)
      .set({ createdAt: "2027-01-01" })
      .where(eq(schema.courses.id, base.course.id))
      .run();
    addCourse("old", { createdAt: "2020-01-01" });
    addCourse("new", { createdAt: "2030-01-01" });
    addCourse("middle", { createdAt: "2025-01-01" });

    const featured = getFeaturedCourses(3, { db });

    // The seeded test-course was dated 2027, between "middle" and "new".
    expect(featured.map((c) => c.slug)).toEqual([
      "new",
      "test-course",
      "middle",
    ]);
  });

  it("leaves out unpublished courses", () => {
    const draft = addCourse("draft", { status: schema.CourseStatus.Draft });
    enroll(base.user.id, draft.id);

    expect(getFeaturedCourses(3, { db }).map((c) => c.slug)).toEqual([
      "test-course",
    ]);
  });

  it("carries the Instructor, category and lesson count", () => {
    addLessons(base.course.id, 2);
    addLessons(base.course.id, 1);

    const [course] = getFeaturedCourses(3, { db });

    expect(course).toMatchObject({
      id: base.course.id,
      title: "Test Course",
      description: "A test course",
      instructorName: "Test Instructor",
      categoryName: "Programming",
      lessonCount: 3,
      learnerCount: 0,
    });
  });
});
