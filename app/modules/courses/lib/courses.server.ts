import { eq, inArray, sql } from "drizzle-orm";
import { db as liveDb } from "~/db";
import {
  categories,
  courses,
  enrollments,
  lessons,
  modules,
  users,
} from "~/db/schema";

// ─── Courses ───
// The read-side course lookups that routes share. No rules live here: who may
// see a course is Course Access's question, asked before these run.

export type CoursesDeps = {
  /** The live drizzle instance in production, an in-memory one in tests. */
  db: typeof liveDb;
};

export function findCourseById(id: number, { db }: CoursesDeps) {
  return db.select().from(courses).where(eq(courses.id, id)).get();
}

export function findCourseBySlug(slug: string, { db }: CoursesDeps) {
  return db.select().from(courses).where(eq(courses.slug, slug)).get();
}

function moduleIdsForCourse(courseId: number, { db }: CoursesDeps) {
  return db
    .select({ id: modules.id })
    .from(modules)
    .where(eq(modules.courseId, courseId))
    .all()
    .map((m) => m.id);
}

/**
 * The course with its Instructor's name, avatar and bio, its category name,
 * and its modules (by position) each holding its lessons (by position).
 * Null when no course has the id.
 */
export function findCourseWithDetails(id: number, { db }: CoursesDeps) {
  const course = db
    .select({
      id: courses.id,
      title: courses.title,
      slug: courses.slug,
      description: courses.description,
      salesCopy: courses.salesCopy,
      instructorId: courses.instructorId,
      categoryId: courses.categoryId,
      status: courses.status,
      coverImageUrl: courses.coverImageUrl,
      price: courses.price,
      pppEnabled: courses.pppEnabled,
      createdAt: courses.createdAt,
      updatedAt: courses.updatedAt,
      instructorName: users.name,
      instructorAvatarUrl: users.avatarUrl,
      instructorBio: users.bio,
      categoryName: categories.name,
    })
    .from(courses)
    .innerJoin(users, eq(courses.instructorId, users.id))
    .innerJoin(categories, eq(courses.categoryId, categories.id))
    .where(eq(courses.id, id))
    .get();

  if (!course) return null;

  const courseModules = db
    .select()
    .from(modules)
    .where(eq(modules.courseId, id))
    .orderBy(modules.position)
    .all();

  const moduleIds = courseModules.map((m) => m.id);

  const courseLessons =
    moduleIds.length > 0
      ? db
          .select()
          .from(lessons)
          .where(inArray(lessons.moduleId, moduleIds))
          .orderBy(lessons.position)
          .all()
      : [];

  return {
    ...course,
    modules: courseModules.map((mod) => ({
      ...mod,
      lessons: courseLessons.filter((l) => l.moduleId === mod.id),
    })),
  };
}

export function countLessonsInCourse(courseId: number, deps: CoursesDeps) {
  const moduleIds = moduleIdsForCourse(courseId, deps);
  if (moduleIds.length === 0) return 0;

  const result = deps.db
    .select({ count: sql<number>`count(*)` })
    .from(lessons)
    .where(inArray(lessons.moduleId, moduleIds))
    .get();

  return result?.count ?? 0;
}

/** Counts every Enrollment on the course, Ended Enrollments included. */
export function countEnrollmentsInCourse(
  courseId: number,
  { db }: CoursesDeps
) {
  const result = db
    .select({ count: sql<number>`count(*)` })
    .from(enrollments)
    .where(eq(enrollments.courseId, courseId))
    .get();

  return result?.count ?? 0;
}

/** The ids of every lesson in the course, in no particular order. */
export function listLessonIdsInCourse(
  courseId: number,
  deps: CoursesDeps
): number[] {
  const moduleIds = moduleIdsForCourse(courseId, deps);
  if (moduleIds.length === 0) return [];

  return deps.db
    .select({ id: lessons.id })
    .from(lessons)
    .where(inArray(lessons.moduleId, moduleIds))
    .all()
    .map((l) => l.id);
}
