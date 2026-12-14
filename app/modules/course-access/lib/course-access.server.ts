import { and, desc, eq, isNull } from "drizzle-orm";
import { db as liveDb } from "~/db";
import { UserRole, courses, enrollments, purchases, users } from "~/db/schema";
import { checkPppAccess } from "~/lib/ppp";

// ─── Course Access ───
// One place that answers "who is this, and what may they do with this
// course?". The entry point in ../server.ts wires the live database and the
// request's country; here both arrive as `CourseAccessDeps`, so tests can ask
// the whole question against an in-memory database and a fixed country.

export type CourseAccessDeps = {
  /** The live drizzle instance in production, an in-memory one in tests. */
  db: typeof liveDb;
  /**
   * Where the viewer is now, as a 2-letter country code, or null if unknown.
   * Lazy: called only for an enrolled learner who is not Course Staff, on a
   * course where the purchase-country rule can apply (docs/adr/0006).
   */
  lookupCountry: () => Promise<string | null>;
};

export type CourseAccessViewer = {
  /** Null when signed out. */
  userId: number | null;
  courseId: number;
};

/** The two countries behind a refusal: a discounted Purchase seen elsewhere. */
export type CountryBlock = {
  currentCountry: string;
  purchaseCountry: string;
};

export type CourseAccess = {
  /** Any Admin, or the course's own Instructor. */
  isCourseStaff: boolean;
  /** Holds an Enrollment that has not ended (docs/adr/0001). */
  enrolled: boolean;
  /**
   * May they read the course's content (lesson bodies, comments)? Course
   * Staff always can. Learners need an Enrollment that is not country-blocked.
   */
  canViewContent: boolean;
  countryBlock: CountryBlock | null;
};

const NO_ACCESS: CourseAccess = {
  isCourseStaff: false,
  enrolled: false,
  canViewContent: false,
  countryBlock: null,
};

/**
 * The WHERE condition for "this learner is enrolled in this course". An Ended
 * Enrollment is treated as no enrollment (docs/adr/0001), so every enrolled
 * check, here and in the routes, goes through this one condition.
 */
export function enrolledIn(userId: number, courseId: number) {
  return and(
    eq(enrollments.userId, userId),
    eq(enrollments.courseId, courseId),
    isNull(enrollments.endedAt)
  );
}

function findEnrollmentIn(db: typeof liveDb, userId: number, courseId: number) {
  return db
    .select()
    .from(enrollments)
    .where(enrolledIn(userId, courseId))
    .get();
}

/** The learner's Enrollment in the course that still grants access, if any. */
export function findEnrollment(userId: number, courseId: number) {
  return findEnrollmentIn(liveDb, userId, courseId);
}

export function isUserEnrolled(userId: number, courseId: number) {
  return !!findEnrollment(userId, courseId);
}

/**
 * Course Staff: any Admin, or the course's own Instructor. The people who
 * speak for the course, whose replies count as answers.
 */
export function isCourseStaff(
  user: { id: number; role: UserRole },
  course: { instructorId: number } | undefined
) {
  return user.role === UserRole.Admin || course?.instructorId === user.id;
}

// A learner who bought again after an Approved Refund Request has more than
// one Purchase; the latest one is the one behind their current Enrollment.
function findLatestPurchase(
  db: typeof liveDb,
  userId: number,
  courseId: number
) {
  return db
    .select()
    .from(purchases)
    .where(and(eq(purchases.userId, userId), eq(purchases.courseId, courseId)))
    .orderBy(desc(purchases.createdAt), desc(purchases.id))
    .get();
}

/**
 * The whole access answer for one viewer and one course. Never throws: the
 * lesson page renders a preview from it for signed-out and unenrolled
 * visitors.
 */
export async function resolveCourseAccess(
  { userId, courseId }: CourseAccessViewer,
  { db, lookupCountry }: CourseAccessDeps
): Promise<CourseAccess> {
  if (userId === null) return NO_ACCESS;

  const user = getUserById(db, userId);
  if (!user) return NO_ACCESS;

  const course = db
    .select()
    .from(courses)
    .where(eq(courses.id, courseId))
    .get();
  const courseStaff = isCourseStaff(user, course);
  const enrolled = !!findEnrollmentIn(db, userId, courseId);

  if (courseStaff) {
    return {
      isCourseStaff: true,
      enrolled,
      canViewContent: true,
      countryBlock: null,
    };
  }
  if (!enrolled || !course) {
    return { ...NO_ACCESS, enrolled };
  }

  const countryBlock = await findCountryBlock(
    db,
    lookupCountry,
    userId,
    course
  );
  return {
    isCourseStaff: false,
    enrolled: true,
    canViewContent: countryBlock === null,
    countryBlock,
  };
}

// The purchase-country rule (docs/adr/0006) only binds a discounted Purchase
// on a paid course with discounts turned on. Ask where the viewer is only
// when the rule can apply, so nobody else waits on the lookup.
async function findCountryBlock(
  db: typeof liveDb,
  lookupCountry: CourseAccessDeps["lookupCountry"],
  userId: number,
  course: { id: number; price: number; pppEnabled: boolean }
): Promise<CountryBlock | null> {
  if (course.price <= 0 || !course.pppEnabled) return null;

  const purchaseCountry = findLatestPurchase(db, userId, course.id)?.country;
  if (!purchaseCountry) return null;

  const currentCountry = await lookupCountry();
  const check = checkPppAccess(
    course.price,
    course.pppEnabled,
    purchaseCountry,
    currentCountry
  );
  if (!check.blocked || !check.blockedCountry || !check.purchaseCountry) {
    return null;
  }
  return {
    currentCountry: check.blockedCountry,
    purchaseCountry: check.purchaseCountry,
  };
}

export function getUserById(db: typeof liveDb, id: number) {
  return db.select().from(users).where(eq(users.id, id)).get();
}
