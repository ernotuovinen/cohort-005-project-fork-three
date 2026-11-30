import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import {
  isBookmarked,
  listBookmarks,
  toggleBookmark,
} from "./bookmarks.server";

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

describe("toggling a Bookmark", () => {
  it("creates one on a Lesson with none, and removes it on the second press", () => {
    expect(toggleBookmark(db, base.user.id, lessonIds[0], NOW)).toBe(true);
    expect(isBookmarked(db, base.user.id, lessonIds[0])).toBe(true);

    expect(toggleBookmark(db, base.user.id, lessonIds[0], LATER)).toBe(false);
    expect(isBookmarked(db, base.user.id, lessonIds[0])).toBe(false);
  });

  it("never leaves a Student with two Bookmarks on the same Lesson", () => {
    toggleBookmark(db, base.user.id, lessonIds[0], NOW);
    toggleBookmark(db, base.user.id, lessonIds[0], LATER);
    toggleBookmark(db, base.user.id, lessonIds[0], LATER);

    const rows = db
      .select()
      .from(schema.bookmarks)
      .where(eq(schema.bookmarks.userId, base.user.id))
      .all();
    expect(rows).toHaveLength(1);
  });

  it("is enforced by the database, not only by the toggle", () => {
    toggleBookmark(db, base.user.id, lessonIds[0], NOW);

    expect(() =>
      db
        .insert(schema.bookmarks)
        .values({ userId: base.user.id, lessonId: lessonIds[0] })
        .run()
    ).toThrow(/UNIQUE/);
  });
});

describe("the Bookmarks list on the Saved page", () => {
  it("holds only the Student's own rows, newest first, naming Lesson and Course", () => {
    const other = addStudent("Priya");
    toggleBookmark(db, base.user.id, lessonIds[0], NOW);
    toggleBookmark(db, base.user.id, lessonIds[1], LATER);
    toggleBookmark(db, other.id, lessonIds[0], LATER);

    expect(listBookmarks(db, base.user.id)).toMatchObject([
      {
        lessonId: lessonIds[1],
        lessonTitle: "Lesson 2",
        courseTitle: "Test Course",
        courseSlug: "test-course",
        createdAt: LATER.toISOString(),
      },
      { lessonId: lessonIds[0], lessonTitle: "Lesson 1" },
    ]);
    expect(listBookmarks(db, other.id)).toHaveLength(1);
  });

  it("is empty for a Student with no Bookmarks", () => {
    expect(listBookmarks(db, base.user.id)).toEqual([]);
  });
});
