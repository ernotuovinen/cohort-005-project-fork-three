import { and, eq } from "drizzle-orm";
import { data } from "react-router";
import { db as liveDb } from "~/db";
import {
  LessonProgressStatus,
  lessonProgress,
  lessons,
  modules,
  videoWatchEvents,
} from "~/db/schema";
import { courseAccess } from "~/modules/course-access/server";

// ─── Lesson Completion ───
// The two writes a learner makes while working through a lesson: marking it
// complete, and the watch events the video player sends. Both feed the Watch
// Limit and the Completion Limit, so both require an Enrollment that has not
// ended in the lesson's course, or Course Staff.

export type LessonCompletionDeps = {
  /** The live drizzle instance in production, an in-memory one in tests. */
  db: typeof liveDb;
};

/** The event types the video player sends. Anything else is refused. */
export const WATCH_EVENT_TYPES = [
  "play",
  "pause",
  "ended",
  "progress",
] as const;

export type WatchEventType = (typeof WATCH_EVENT_TYPES)[number];

export type LessonCompletionRequest = {
  userId: number;
  lessonId: number;
};

export type WatchEventRequest = LessonCompletionRequest & {
  eventType: WatchEventType;
  positionSeconds: number;
};

function isWatchEventType(value: string): value is WatchEventType {
  return WATCH_EVENT_TYPES.some((type) => type === value);
}

/**
 * Throws 404 for an unknown lesson, 403 unless the user holds an Enrollment
 * that has not ended (docs/adr/0001) in the lesson's course, or is Course
 * Staff. The purchase-country rule is not part of this gate.
 */
async function requireEnrolledOrStaff(
  db: typeof liveDb,
  userId: number,
  lessonId: number
) {
  const lesson = db
    .select({ courseId: modules.courseId })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .where(eq(lessons.id, lessonId))
    .get();
  if (!lesson) {
    throw data("Lesson not found", { status: 404 });
  }

  const access = await courseAccess(
    { userId, courseId: lesson.courseId },
    { db, lookupCountry: () => Promise.resolve(null) }
  );
  if (!access.enrolled && !access.isCourseStaff) {
    throw data("You must be enrolled in this course.", { status: 403 });
  }
}

export async function completeLesson(
  { userId, lessonId }: LessonCompletionRequest,
  { db }: LessonCompletionDeps
) {
  await requireEnrolledOrStaff(db, userId, lessonId);

  const completed = {
    status: LessonProgressStatus.Completed,
    completedAt: new Date().toISOString(),
  };
  const existing = db
    .select()
    .from(lessonProgress)
    .where(
      and(
        eq(lessonProgress.userId, userId),
        eq(lessonProgress.lessonId, lessonId)
      )
    )
    .get();

  if (existing) {
    return db
      .update(lessonProgress)
      .set(completed)
      .where(eq(lessonProgress.id, existing.id))
      .returning()
      .get();
  }

  return db
    .insert(lessonProgress)
    .values({ userId, lessonId, ...completed })
    .returning()
    .get();
}

export async function insertWatchEvent(
  { userId, lessonId, eventType, positionSeconds }: WatchEventRequest,
  { db }: LessonCompletionDeps
) {
  // The route's schema already narrows the type; this guards other callers.
  if (!isWatchEventType(eventType)) {
    throw data("Unknown watch event type", { status: 400 });
  }
  await requireEnrolledOrStaff(db, userId, lessonId);

  return db
    .insert(videoWatchEvents)
    .values({ userId, lessonId, eventType, positionSeconds })
    .returning()
    .get();
}
