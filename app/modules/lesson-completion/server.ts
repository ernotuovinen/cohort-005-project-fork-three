// Entry point. Lesson Completion owns the two writes a learner makes on a
// lesson: marking it complete and recording a watch event. Both refuse with
// 404 for an unknown lesson and 403 unless the user holds an Enrollment that
// has not ended in the lesson's course, or is Course Staff, so the routes
// that call them need no handling of their own. Production callers pass no
// deps: the live database is wired here. Tests pass an in-memory one.
import { db } from "~/db";
import {
  completeLesson,
  insertWatchEvent,
  type LessonCompletionDeps,
  type LessonCompletionRequest,
  type WatchEventRequest,
} from "./lib/lesson-completion.server";

export type {
  LessonCompletionDeps,
  LessonCompletionRequest,
  WatchEventRequest,
  WatchEventType,
} from "./lib/lesson-completion.server";
export { WATCH_EVENT_TYPES } from "./lib/lesson-completion.server";

/** Creates or updates the learner's completed lessonProgress row. */
export function markLessonComplete(
  request: LessonCompletionRequest,
  deps: LessonCompletionDeps = { db }
) {
  return completeLesson(request, deps);
}

/** Records one video watch event for the learner. */
export function recordWatchEvent(
  request: WatchEventRequest,
  deps: LessonCompletionDeps = { db }
) {
  return insertWatchEvent(request, deps);
}
