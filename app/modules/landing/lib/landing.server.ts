import { and, countDistinct, desc, eq, isNull, sql } from "drizzle-orm";
import { db as liveDb } from "~/db";
import {
  categories,
  CourseStatus,
  courses,
  enrollments,
  lessons,
  modules,
  users,
} from "~/db/schema";

// ─── Landing ───
// What the public landing page shows: platform-wide counts for the stats band,
// and the Featured Courses. Only published courses count, and only Enrollments
// that still grant access: an Ended Enrollment is a refunded learner, not
// social proof.

export type LandingDeps = {
  /** The live drizzle instance in production, an in-memory one in tests. */
  db: typeof liveDb;
};

const isPublished = eq(courses.status, CourseStatus.Published);

export function countLandingStats({ db }: LandingDeps) {
  const courseCounts = db
    .select({
      courses: sql<number>`count(*)`,
      instructors: countDistinct(courses.instructorId),
    })
    .from(courses)
    .where(isPublished)
    .get();

  const learnerCount = db
    .select({ learners: countDistinct(enrollments.userId) })
    .from(enrollments)
    .innerJoin(courses, eq(enrollments.courseId, courses.id))
    .where(and(isPublished, isNull(enrollments.endedAt)))
    .get();

  const lessonCount = db
    .select({ lessons: sql<number>`count(*)` })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .where(isPublished)
    .get();

  return {
    courses: courseCounts?.courses ?? 0,
    instructors: courseCounts?.instructors ?? 0,
    learners: learnerCount?.learners ?? 0,
    lessons: lessonCount?.lessons ?? 0,
  };
}

// Distinct learners, not Enrollments: one learner can hold more than one
// active Enrollment on a course (a purchase and a team seat).
const activeLearnerCount = sql<number>`(
  select count(distinct ${enrollments.userId}) from ${enrollments}
  where ${enrollments.courseId} = ${courses.id}
    and ${enrollments.endedAt} is null
)`;

const lessonCountForCourse = sql<number>`(
  select count(*) from ${lessons}
  inner join ${modules} on ${lessons.moduleId} = ${modules.id}
  where ${modules.courseId} = ${courses.id}
)`;

/**
 * The most popular published courses: most learners holding an active
 * Enrollment first, newest first among equals. At most `limit` rows.
 */
export function listPopularCourses(limit: number, { db }: LandingDeps) {
  return db
    .select({
      id: courses.id,
      title: courses.title,
      slug: courses.slug,
      description: courses.description,
      coverImageUrl: courses.coverImageUrl,
      instructorName: users.name,
      categoryName: categories.name,
      learnerCount: activeLearnerCount,
      lessonCount: lessonCountForCourse,
    })
    .from(courses)
    .innerJoin(users, eq(courses.instructorId, users.id))
    .innerJoin(categories, eq(courses.categoryId, categories.id))
    .where(isPublished)
    .orderBy(
      desc(activeLearnerCount),
      desc(courses.createdAt),
      desc(courses.id)
    )
    .limit(limit)
    .all();
}
