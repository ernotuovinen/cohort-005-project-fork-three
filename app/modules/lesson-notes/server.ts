// Entry point. Lesson Notes owns a learner's private Note on a lesson: read
// it, save it (create or replace), delete it. Each call is scoped to one user
// and throws 404 for an unknown lesson and 403 unless that user may read the
// lesson's content, so the route needs no checks of its own. Production
// callers build deps with `liveLessonNotesDeps(request)`; tests pass an
// in-memory database and a fixed country.
import { db } from "~/db";
import { resolveCountry } from "~/lib/country.server";
import {
  findLessonNote,
  removeLessonNote,
  upsertLessonNote,
  type LessonNoteRequest,
  type LessonNotesDeps,
  type SaveLessonNoteRequest,
} from "./lib/lesson-notes.server";

export type {
  LessonNote,
  LessonNoteRequest,
  LessonNotesDeps,
  SaveLessonNoteRequest,
} from "./lib/lesson-notes.server";

/** The live database, and the country resolved from the request. */
export function liveLessonNotesDeps(request: Request): LessonNotesDeps {
  return { db, lookupCountry: () => resolveCountry(request) };
}

/** The user's note on the lesson, or null when they have none. */
export function getLessonNote(note: LessonNoteRequest, deps: LessonNotesDeps) {
  return findLessonNote(note, deps);
}

/** Creates the user's note on the lesson, or replaces its body. 400 if empty. */
export function saveLessonNote(
  note: SaveLessonNoteRequest,
  deps: LessonNotesDeps
) {
  return upsertLessonNote(note, deps);
}

/** Deletes the user's note on the lesson, if there is one. */
export function deleteLessonNote(
  note: LessonNoteRequest,
  deps: LessonNotesDeps
) {
  return removeLessonNote(note, deps);
}
