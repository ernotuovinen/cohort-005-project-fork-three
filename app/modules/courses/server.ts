// Entry point. Courses holds the read-side course lookups that routes used to
// copy: by id, by slug, with modules and lessons, lesson count, enrollment
// count and lesson ids. It has no rules of its own; access checks belong to
// Course Access and run first. Production callers pass no deps: the live
// database is wired here. Tests pass an in-memory one.
import { db } from "~/db";
import {
  countEnrollmentsInCourse,
  countLessonsInCourse,
  findCourseById,
  findCourseBySlug,
  findCourseWithDetails,
  listLessonIdsInCourse,
  type CoursesDeps,
} from "./lib/courses.server";

export type { CoursesDeps } from "./lib/courses.server";

/** The course row, or undefined. */
export function getCourseById(id: number, deps: CoursesDeps = { db }) {
  return findCourseById(id, deps);
}

/** The course row, or undefined. */
export function getCourseBySlug(slug: string, deps: CoursesDeps = { db }) {
  return findCourseBySlug(slug, deps);
}

/**
 * The course with Instructor name, avatar and bio, category name, and its
 * modules and lessons ordered by position. Null when there is no such course.
 */
export function getCourseWithDetails(id: number, deps: CoursesDeps = { db }) {
  return findCourseWithDetails(id, deps);
}

export type CourseWithDetails = NonNullable<
  ReturnType<typeof getCourseWithDetails>
>;

/** How many lessons the course's modules hold. */
export function getLessonCountForCourse(
  courseId: number,
  deps: CoursesDeps = { db }
) {
  return countLessonsInCourse(courseId, deps);
}

/** How many Enrollments the course has, Ended Enrollments included. */
export function getEnrollmentCountForCourse(
  courseId: number,
  deps: CoursesDeps = { db }
) {
  return countEnrollmentsInCourse(courseId, deps);
}

/** The ids of every lesson in the course. */
export function getCourseLessonIds(
  courseId: number,
  deps: CoursesDeps = { db }
): number[] {
  return listLessonIdsInCourse(courseId, deps);
}
