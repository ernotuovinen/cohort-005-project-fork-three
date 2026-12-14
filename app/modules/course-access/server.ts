// Entry point. Course Access answers "who is this, and what may they do with
// this course?". `courseAccess` takes plain inputs and its dependencies, so
// tests pass an in-memory database and a fixed country. The gates read the
// request: the session for the user, the live database, and the country
// resolved from the request (docs/adr/0005). They throw 401 or 403.
//
// Two questions, on purpose (docs/adr/0008): `isUserEnrolled` asks "is there
// an Enrollment?", for the module page, the welcome page and notification
// links. `canViewContent` asks "may they read the content?", for the lesson
// page and its actions.
import { data } from "react-router";
import { db } from "~/db";
import { UserRole } from "~/db/schema";
import { resolveCountry } from "~/lib/country.server";
import { getCurrentUserId } from "~/lib/session";
import {
  getUserById,
  resolveCourseAccess,
  type CourseAccess,
  type CourseAccessDeps,
  type CourseAccessViewer,
} from "./lib/course-access.server";

export type {
  CountryBlock,
  CourseAccess,
  CourseAccessDeps,
  CourseAccessViewer,
} from "./lib/course-access.server";
export {
  enrolledIn,
  findEnrollment,
  isCourseStaff,
  isUserEnrolled,
} from "./lib/course-access.server";

const SIGNED_OUT_MESSAGE = "Select a user from the DevUI panel.";

/** The whole access answer for one viewer and one course. Never throws. */
export function courseAccess(
  viewer: CourseAccessViewer,
  deps: CourseAccessDeps
): Promise<CourseAccess> {
  return resolveCourseAccess(viewer, deps);
}

function liveDeps(request: Request): CourseAccessDeps {
  return { db, lookupCountry: () => resolveCountry(request) };
}

/**
 * The access answer for whoever sent the request, with their user id (null
 * when signed out). Never throws: the lesson page renders a preview from it.
 */
export async function getCourseAccess(
  request: Request,
  courseId: number
): Promise<CourseAccess & { userId: number | null }> {
  const userId = await getCurrentUserId(request);
  const access = await courseAccess({ userId, courseId }, liveDeps(request));
  return { ...access, userId };
}

/** Throws 401 unless someone is signed in. Returns their user id. */
export async function requireUserId(request: Request): Promise<number> {
  const userId = await getCurrentUserId(request);
  if (!userId) {
    throw data(SIGNED_OUT_MESSAGE, { status: 401 });
  }
  return userId;
}

// A session whose user no longer exists counts as signed out, as it always has.
async function requireSignedInUser(request: Request): Promise<number> {
  const userId = await requireUserId(request);
  if (!getUserById(db, userId)) {
    throw data(SIGNED_OUT_MESSAGE, { status: 401 });
  }
  return userId;
}

/**
 * Throws 401 when signed out, 403 when the user may not read the course's
 * content. Use in actions: loader guards don't protect actions.
 */
export async function requireContentAccess(
  request: Request,
  courseId: number
): Promise<CourseAccess & { userId: number }> {
  const userId = await requireSignedInUser(request);
  const access = await courseAccess({ userId, courseId }, liveDeps(request));
  if (!access.canViewContent) {
    throw data("You must be enrolled in this course.", { status: 403 });
  }
  return { ...access, userId };
}

/** Throws unless the user is Course Staff: any Admin, or the course's own Instructor. */
export async function requireCourseStaff(
  request: Request,
  courseId: number
): Promise<CourseAccess & { userId: number }> {
  const userId = await requireSignedInUser(request);
  const access = await courseAccess({ userId, courseId }, liveDeps(request));
  if (!access.isCourseStaff) {
    throw data("Only this course's instructor can do that.", { status: 403 });
  }
  return { ...access, userId };
}

/**
 * Throws unless the user is an Instructor or an Admin, without tying them to a
 * particular course: for pages that span all of someone's courses.
 */
export async function requireInstructorOrAdmin(request: Request) {
  const userId = await requireUserId(request);
  const user = getUserById(db, userId);

  if (
    !user ||
    (user.role !== UserRole.Instructor && user.role !== UserRole.Admin)
  ) {
    throw data("Only instructors can access this page.", { status: 403 });
  }

  return { userId, user, isAdmin: user.role === UserRole.Admin };
}

/**
 * Throws 401 when signed out (or the session's user is gone), 403 unless the
 * user is an Admin. Returns the Admin's user row. Use in loader and action of
 * every Admin screen: loader guards don't protect actions.
 */
export async function requireAdmin(request: Request) {
  const userId = await requireSignedInUser(request);
  const user = getUserById(db, userId);

  if (!user || user.role !== UserRole.Admin) {
    throw data("Only admins can access this page.", { status: 403 });
  }

  return user;
}
