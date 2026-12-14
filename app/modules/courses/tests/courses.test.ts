import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import {
  getCourseById,
  getCourseBySlug,
  getCourseLessonIds,
  getCourseWithDetails,
  getEnrollmentCountForCourse,
  getLessonCountForCourse,
} from "../server";

let db: ReturnType<typeof createTestDb>;
let base: ReturnType<typeof seedBaseData>;
let lessonIds: number[];

const UNKNOWN_COURSE = 9999;

function addModule(title: string, position: number) {
  return db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title, position })
    .returning()
    .get();
}

function addLesson(moduleId: number, title: string, position: number) {
  return db
    .insert(schema.lessons)
    .values({ moduleId, title, position })
    .returning()
    .get();
}

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);

  db.update(schema.users)
    .set({ bio: "Teaches things.", avatarUrl: "https://example.com/a.png" })
    .where(eq(schema.users.id, base.instructor.id))
    .run();

  // Inserted out of position order, so the ordering is the query's doing.
  const second = addModule("Second module", 2);
  const first = addModule("First module", 1);
  const lessonB = addLesson(first.id, "Lesson B", 2);
  const lessonA = addLesson(first.id, "Lesson A", 1);
  const lessonC = addLesson(second.id, "Lesson C", 1);
  lessonIds = [lessonA.id, lessonB.id, lessonC.id];

  db.insert(schema.enrollments)
    .values({ userId: base.user.id, courseId: base.course.id })
    .run();
  db.insert(schema.enrollments)
    .values({
      userId: base.user.id,
      courseId: base.course.id,
      endedAt: new Date().toISOString(),
    })
    .run();
});

describe("getCourseById and getCourseBySlug", () => {
  it("return the course row", () => {
    expect(getCourseById(base.course.id, { db })).toEqual(base.course);
    expect(getCourseBySlug("test-course", { db })).toEqual(base.course);
  });

  it("return undefined for an unknown course", () => {
    expect(getCourseById(UNKNOWN_COURSE, { db })).toBeUndefined();
    expect(getCourseBySlug("no-such-course", { db })).toBeUndefined();
  });
});

describe("getCourseWithDetails", () => {
  it("returns the course with Instructor and category fields", () => {
    const course = getCourseWithDetails(base.course.id, { db });

    expect(course).toMatchObject({
      id: base.course.id,
      title: "Test Course",
      slug: "test-course",
      instructorId: base.instructor.id,
      instructorName: "Test Instructor",
      instructorBio: "Teaches things.",
      instructorAvatarUrl: "https://example.com/a.png",
      categoryName: "Programming",
    });
  });

  it("nests lessons in their modules, both ordered by position", () => {
    const course = getCourseWithDetails(base.course.id, { db });

    expect(
      course?.modules.map((mod) => ({
        title: mod.title,
        lessons: mod.lessons.map((lesson) => lesson.title),
      }))
    ).toEqual([
      { title: "First module", lessons: ["Lesson A", "Lesson B"] },
      { title: "Second module", lessons: ["Lesson C"] },
    ]);
  });

  it("returns null for an unknown course", () => {
    expect(getCourseWithDetails(UNKNOWN_COURSE, { db })).toBeNull();
  });
});

describe("counts and lesson ids", () => {
  it("counts the lessons across all modules", () => {
    expect(getLessonCountForCourse(base.course.id, { db })).toBe(3);
  });

  it("counts every Enrollment, Ended Enrollments included", () => {
    expect(getEnrollmentCountForCourse(base.course.id, { db })).toBe(2);
  });

  it("lists every lesson id in the course", () => {
    expect(getCourseLessonIds(base.course.id, { db }).sort()).toEqual(
      [...lessonIds].sort()
    );
  });

  it("returns zero and no ids for a course without modules", () => {
    expect(getLessonCountForCourse(UNKNOWN_COURSE, { db })).toBe(0);
    expect(getEnrollmentCountForCourse(UNKNOWN_COURSE, { db })).toBe(0);
    expect(getCourseLessonIds(UNKNOWN_COURSE, { db })).toEqual([]);
  });
});
