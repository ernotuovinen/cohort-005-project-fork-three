import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { getNote, listNotes, saveNote } from "./notes.server";
import { MAX_NOTE_LENGTH } from "./notes";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 10, 30, 12, 0, 0);
const LATER = new Date(2026, 10, 30, 13, 0, 0);

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let lessonIds: number[];

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);

  const module = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get();

  lessonIds = ["Lesson 1", "Lesson 2"].map(
    (title, position) =>
      db
        .insert(schema.lessons)
        .values({ moduleId: module.id, title, position: position + 1 })
        .returning()
        .get().id
  );
});

function addStudent(name: string) {
  return db
    .insert(schema.users)
    .values({
      name,
      email: `${name.toLowerCase()}@example.com`,
      role: schema.UserRole.Student,
    })
    .returning()
    .get();
}

describe("saving a Note", () => {
  it("creates the Note with the body trimmed and both times set to now", () => {
    const result = saveNote(
      db,
      base.user.id,
      lessonIds[0],
      "  Remember this  ",
      NOW
    );

    expect(result).toMatchObject({
      ok: true,
      note: {
        body: "Remember this",
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      },
    });
    expect(getNote(db, base.user.id, lessonIds[0])).toMatchObject({
      body: "Remember this",
    });
  });

  it("replaces the body and moves 'last edited' on, keeping the creation time", () => {
    saveNote(db, base.user.id, lessonIds[0], "First draft", NOW);

    const result = saveNote(
      db,
      base.user.id,
      lessonIds[0],
      "Second draft",
      LATER
    );

    expect(result).toMatchObject({
      ok: true,
      note: {
        body: "Second draft",
        createdAt: NOW.toISOString(),
        updatedAt: LATER.toISOString(),
      },
    });
    const rows = db
      .select()
      .from(schema.notes)
      .where(eq(schema.notes.userId, base.user.id))
      .all();
    expect(rows).toHaveLength(1);
  });

  it("keeps characters like # and * exactly as typed", () => {
    const result = saveNote(
      db,
      base.user.id,
      lessonIds[0],
      "# not a heading *x*",
      NOW
    );

    expect(result).toMatchObject({
      ok: true,
      note: { body: "# not a heading *x*" },
    });
  });

  it("accepts a Note at exactly the cap and refuses one character over it", () => {
    const atCap = "a".repeat(MAX_NOTE_LENGTH);
    const overCap = "a".repeat(MAX_NOTE_LENGTH + 1);

    expect(saveNote(db, base.user.id, lessonIds[0], atCap, NOW)).toMatchObject({
      ok: true,
    });
    expect(
      saveNote(db, base.user.id, lessonIds[1], overCap, NOW)
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining("2,000"),
    });
    expect(getNote(db, base.user.id, lessonIds[1])).toBeUndefined();
  });

  it("refuses an empty Note", () => {
    expect(saveNote(db, base.user.id, lessonIds[0], "   ", NOW)).toMatchObject({
      ok: false,
    });
    expect(getNote(db, base.user.id, lessonIds[0])).toBeUndefined();
  });

  it("is held to one per Student per Lesson by the database", () => {
    saveNote(db, base.user.id, lessonIds[0], "One", NOW);

    expect(() =>
      db
        .insert(schema.notes)
        .values({ userId: base.user.id, lessonId: lessonIds[0], body: "Two" })
        .run()
    ).toThrow(/UNIQUE/);
  });
});

describe("the Notes list on the Saved page", () => {
  it("holds only the Student's own rows, most recently edited first, naming Lesson and Course", () => {
    const other = addStudent("Priya");
    saveNote(db, base.user.id, lessonIds[1], "Second lesson", NOW);
    saveNote(db, base.user.id, lessonIds[0], "First lesson", NOW);
    saveNote(db, base.user.id, lessonIds[0], "First lesson, edited", LATER);
    saveNote(db, other.id, lessonIds[1], "Priya's private note", LATER);

    const rows = listNotes(db, base.user.id);

    expect(rows).toMatchObject([
      {
        lessonId: lessonIds[0],
        lessonTitle: "Lesson 1",
        courseTitle: "Test Course",
        courseSlug: "test-course",
        body: "First lesson, edited",
        updatedAt: LATER.toISOString(),
      },
      { lessonId: lessonIds[1], body: "Second lesson" },
    ]);
    expect(rows.map((row) => row.body)).not.toContain("Priya's private note");
  });

  it("is empty for a Student with no Notes", () => {
    expect(listNotes(db, base.user.id)).toEqual([]);
  });
});
