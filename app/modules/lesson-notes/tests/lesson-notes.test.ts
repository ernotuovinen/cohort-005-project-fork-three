import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import {
  deleteLessonNote,
  getLessonNote,
  saveLessonNote,
  type LessonNotesDeps,
} from "../server";
import { MAX_NOTE_LENGTH } from "../index";

let db: ReturnType<typeof createTestDb>;
let base: ReturnType<typeof seedBaseData>;
let lessonId: number;
let currentCountry: string | null;
let deps: LessonNotesDeps;

const UNKNOWN_LESSON = 9999;

function enroll(userId: number, endedAt: string | null = null) {
  db.insert(schema.enrollments)
    .values({ userId, courseId: base.course.id, endedAt })
    .run();
}

function addUser(role: schema.UserRole, email: string) {
  return db
    .insert(schema.users)
    .values({ name: email, email, role })
    .returning()
    .get();
}

function noteRows() {
  return db.select().from(schema.lessonNotes).all();
}

/** Runs `fn` and returns the status of the Response it throws. */
async function thrownStatus(fn: () => unknown): Promise<number> {
  try {
    await fn();
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "init" in error &&
      typeof error.init === "object" &&
      error.init !== null &&
      "status" in error.init &&
      typeof error.init.status === "number"
    ) {
      return error.init.status;
    }
    throw error;
  }
  throw new Error("Expected a thrown response, but nothing was thrown");
}

function save(userId: number, body: string, lesson = lessonId) {
  return saveLessonNote({ userId, lessonId: lesson, body }, deps);
}

function read(userId: number, lesson = lessonId) {
  return getLessonNote({ userId, lessonId: lesson }, deps);
}

function remove(userId: number, lesson = lessonId) {
  return deleteLessonNote({ userId, lessonId: lesson }, deps);
}

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  currentCountry = null;
  deps = { db, lookupCountry: () => Promise.resolve(currentCountry) };
  const mod = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Module 1", position: 1 })
    .returning()
    .get();
  lessonId = db
    .insert(schema.lessons)
    .values({ moduleId: mod.id, title: "Lesson 1", position: 1 })
    .returning()
    .get().id;
});

describe("saving a note", () => {
  it("creates the learner's note, trimmed", async () => {
    enroll(base.user.id);

    const note = await save(base.user.id, "  Remember the generics bit  ");

    expect(note.body).toBe("Remember the generics bit");
    expect(await read(base.user.id)).toEqual(note);
  });

  it("replaces the body instead of adding a second note", async () => {
    enroll(base.user.id);
    const first = await save(base.user.id, "first");

    const second = await save(base.user.id, "second");

    expect(noteRows()).toHaveLength(1);
    expect(second.body).toBe("second");
    expect(second.createdAt).toBe(first.createdAt);
    expect((await read(base.user.id))?.body).toBe("second");
  });

  it("refuses an empty or whitespace-only note with 400", async () => {
    enroll(base.user.id);

    expect(await thrownStatus(() => save(base.user.id, ""))).toBe(400);
    expect(await thrownStatus(() => save(base.user.id, "   \n "))).toBe(400);
    expect(noteRows()).toHaveLength(0);
  });

  it("says why an empty note was refused", async () => {
    enroll(base.user.id);

    await expect(save(base.user.id, " ")).rejects.toMatchObject({
      data: `A note must be between 1 and ${MAX_NOTE_LENGTH} characters.`,
    });
  });

  it("accepts a note at the limit and refuses one past it", async () => {
    enroll(base.user.id);

    await save(base.user.id, "a".repeat(MAX_NOTE_LENGTH));
    expect(
      await thrownStatus(() =>
        save(base.user.id, "a".repeat(MAX_NOTE_LENGTH + 1))
      )
    ).toBe(400);
    expect((await read(base.user.id))?.body).toHaveLength(MAX_NOTE_LENGTH);
  });

  it("lets Course Staff keep a note without an Enrollment", async () => {
    await save(base.instructor.id, "staff note");

    expect((await read(base.instructor.id))?.body).toBe("staff note");
  });
});

describe("notes are private to their author", () => {
  it("gives each user their own note on the same lesson", async () => {
    const other = addUser(schema.UserRole.Student, "other@example.com");
    enroll(base.user.id);
    enroll(other.id);

    await save(base.user.id, "mine");
    await save(other.id, "theirs");

    expect((await read(base.user.id))?.body).toBe("mine");
    expect((await read(other.id))?.body).toBe("theirs");
  });

  it("returns null for a user with no note, even when others have one", async () => {
    const other = addUser(schema.UserRole.Student, "other@example.com");
    enroll(base.user.id);
    enroll(other.id);
    await save(base.user.id, "mine");

    expect(await read(other.id)).toBeNull();
  });

  it("deletes only the caller's note", async () => {
    const other = addUser(schema.UserRole.Student, "other@example.com");
    enroll(base.user.id);
    enroll(other.id);
    await save(base.user.id, "mine");
    await save(other.id, "theirs");

    await remove(other.id);

    expect(await read(other.id)).toBeNull();
    expect((await read(base.user.id))?.body).toBe("mine");
  });

  it("treats deleting a missing note as done", async () => {
    enroll(base.user.id);

    await remove(base.user.id);

    expect(noteRows()).toHaveLength(0);
  });
});

describe("access", () => {
  it("refuses a user with no Enrollment with 403", async () => {
    expect(await thrownStatus(() => save(base.user.id, "x"))).toBe(403);
    expect(await thrownStatus(() => read(base.user.id))).toBe(403);
    expect(await thrownStatus(() => remove(base.user.id))).toBe(403);
    expect(noteRows()).toHaveLength(0);
  });

  it("refuses a learner whose Enrollment has ended", async () => {
    enroll(base.user.id, "2026-01-01T00:00:00.000Z");

    expect(await thrownStatus(() => save(base.user.id, "x"))).toBe(403);
  });

  it("refuses a learner blocked by the purchase-country rule", async () => {
    db.update(schema.courses)
      .set({ price: 4999, pppEnabled: true })
      .where(eq(schema.courses.id, base.course.id))
      .run();
    enroll(base.user.id);
    db.insert(schema.purchases)
      .values({
        userId: base.user.id,
        courseId: base.course.id,
        amountPaid: 2499,
        country: "IN",
      })
      .run();
    currentCountry = "US";

    expect(await thrownStatus(() => save(base.user.id, "x"))).toBe(403);
  });

  it("refuses an unknown lesson with 404", async () => {
    enroll(base.user.id);

    expect(
      await thrownStatus(() => save(base.user.id, "x", UNKNOWN_LESSON))
    ).toBe(404);
    expect(await thrownStatus(() => read(base.user.id, UNKNOWN_LESSON))).toBe(
      404
    );
    expect(await thrownStatus(() => remove(base.user.id, UNKNOWN_LESSON))).toBe(
      404
    );
  });
});
