import { and, eq } from "drizzle-orm";
import { data } from "react-router";
import { db as liveDb } from "~/db";
import { lessonNotes, lessons, modules } from "~/db/schema";
import { courseAccess } from "~/modules/course-access/server";
import { MAX_NOTE_LENGTH, validNoteBody } from "./note-body";

// ─── Lesson Notes ───
// A learner's own Note on a lesson: one per user per lesson, private to them.
// Every call is scoped to the caller's user id, so nobody can read, edit or
// delete another user's note. Every call also requires that the user may read
// the lesson's content, the same rule as the lesson page.

export type LessonNotesDeps = {
  /** The live drizzle instance in production, an in-memory one in tests. */
  db: typeof liveDb;
  /** The country the request comes from, for the purchase-country rule. */
  lookupCountry: () => Promise<string | null>;
};

export type LessonNoteRequest = {
  userId: number;
  lessonId: number;
};

export type SaveLessonNoteRequest = LessonNoteRequest & { body: string };

export type LessonNote = {
  body: string;
  createdAt: string;
  updatedAt: string;
};

/** Throws 404 for an unknown lesson, 403 unless the user may read it. */
async function requireLessonContentAccess(
  { userId, lessonId }: LessonNoteRequest,
  deps: LessonNotesDeps
) {
  const lesson = deps.db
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
    deps
  );
  if (!access.canViewContent) {
    throw data("You must be enrolled in this course.", { status: 403 });
  }
}

function ownNote({ userId, lessonId }: LessonNoteRequest) {
  return and(
    eq(lessonNotes.userId, userId),
    eq(lessonNotes.lessonId, lessonId)
  );
}

export async function findLessonNote(
  request: LessonNoteRequest,
  deps: LessonNotesDeps
): Promise<LessonNote | null> {
  await requireLessonContentAccess(request, deps);
  const note = deps.db
    .select({
      body: lessonNotes.body,
      createdAt: lessonNotes.createdAt,
      updatedAt: lessonNotes.updatedAt,
    })
    .from(lessonNotes)
    .where(ownNote(request))
    .get();
  return note ?? null;
}

export async function upsertLessonNote(
  { body, ...request }: SaveLessonNoteRequest,
  deps: LessonNotesDeps
): Promise<LessonNote> {
  const trimmed = validNoteBody(body);
  if (trimmed === null) {
    throw data(`A note must be between 1 and ${MAX_NOTE_LENGTH} characters.`, {
      status: 400,
    });
  }
  await requireLessonContentAccess(request, deps);

  const now = new Date().toISOString();
  return deps.db
    .insert(lessonNotes)
    .values({ ...request, body: trimmed, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: [lessonNotes.userId, lessonNotes.lessonId],
      set: { body: trimmed, updatedAt: now },
    })
    .returning({
      body: lessonNotes.body,
      createdAt: lessonNotes.createdAt,
      updatedAt: lessonNotes.updatedAt,
    })
    .get();
}

/** Deletes the user's note on the lesson. Deleting no note is not an error. */
export async function removeLessonNote(
  request: LessonNoteRequest,
  deps: LessonNotesDeps
): Promise<void> {
  await requireLessonContentAccess(request, deps);
  deps.db.delete(lessonNotes).where(ownNote(request)).run();
}
