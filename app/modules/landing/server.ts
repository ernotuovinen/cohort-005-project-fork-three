// Entry point. Landing holds the reads behind the public landing page: the
// platform-wide counts in its stats band and its Featured Courses. Production
// callers pass no deps: the live database is wired here. Tests pass an
// in-memory one.
import { db } from "~/db";
import {
  countLandingStats,
  listPopularCourses,
  type LandingDeps,
} from "./lib/landing.server";

export type { LandingDeps } from "./lib/landing.server";

/**
 * Published courses, the Instructors who teach them, the distinct learners
 * holding an Enrollment that still grants access on one, and the lessons they
 * contain. Counted in the database, so no row cap skews them.
 */
export function getLandingStats(deps: LandingDeps = { db }) {
  return countLandingStats(deps);
}

export type LandingStats = ReturnType<typeof getLandingStats>;

/**
 * The published courses with the most learners holding an active Enrollment,
 * newest first among equals, each with its Instructor, category, learner and
 * lesson counts.
 */
export function getFeaturedCourses(limit = 3, deps: LandingDeps = { db }) {
  return listPopularCourses(limit, deps);
}

export type FeaturedCourse = ReturnType<typeof getFeaturedCourses>[number];
