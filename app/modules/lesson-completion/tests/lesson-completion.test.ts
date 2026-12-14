import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import {
  WATCH_EVENT_TYPES,
  markLessonComplete,
  recordWatchEvent,
} from "../server";

let db: ReturnType<typeof createTestDb>;
let base: ReturnType<typeof seedBaseData>;
let lessonId: number;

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

function progressRows(userId: number) {
  return db
    .select()
    .from(schema.lessonProgress)
    .where(eq(schema.lessonProgress.userId, userId))
    .all();
}

function watchRows(userId: number) {
  return db
    .select()
    .from(schema.videoWatchEvents)
    .where(eq(schema.videoWatchEvents.userId, userId))
    .all();
}

/** Runs `fn` and returns the status of the Response it throws. */
async function thrownStatus(fn: () => unknown): Promise<number> {
  try {
    await fn();
  } catch (error) {
    // react-router's `data()` throws a DataWithResponseInit.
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

function complete(userId: number, lesson = lessonId) {
  return markLessonComplete({ userId, lessonId: lesson }, { db });
}

function watch(
  userId: number,
  lesson = lessonId,
  eventType: (typeof WATCH_EVENT_TYPES)[number] = "play"
) {
  return recordWatchEvent(
    { userId, lessonId: lesson, eventType, positionSeconds: 42 },
    { db }
  );
}

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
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

describe("markLessonComplete", () => {
  it("lets an enrolled learner complete a lesson", async () => {
    enroll(base.user.id);

    await complete(base.user.id);

    const rows = progressRows(base.user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      lessonId,
      status: schema.LessonProgressStatus.Completed,
    });
    expect(rows[0].completedAt).not.toBeNull();
  });

  it("updates an in-progress row instead of adding a second one", async () => {
    enroll(base.user.id);
    db.insert(schema.lessonProgress)
      .values({
        userId: base.user.id,
        lessonId,
        status: schema.LessonProgressStatus.InProgress,
      })
      .run();

    await complete(base.user.id);

    const rows = progressRows(base.user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe(schema.LessonProgressStatus.Completed);
  });

  it("refuses a learner with no Enrollment with 403", async () => {
    expect(await thrownStatus(() => complete(base.user.id))).toBe(403);
    expect(progressRows(base.user.id)).toHaveLength(0);
  });

  it("refuses a learner whose Enrollment has ended with 403", async () => {
    enroll(base.user.id, "2026-02-01T00:00:00.000Z");

    expect(await thrownStatus(() => complete(base.user.id))).toBe(403);
    expect(progressRows(base.user.id)).toHaveLength(0);
  });

  it("lets the course's own Instructor complete a lesson", async () => {
    await complete(base.instructor.id);

    expect(progressRows(base.instructor.id)).toHaveLength(1);
  });

  it("lets an Admin complete a lesson", async () => {
    const admin = addUser(schema.UserRole.Admin, "admin@example.com");

    await complete(admin.id);

    expect(progressRows(admin.id)).toHaveLength(1);
  });

  it("refuses an unknown lesson with 404", async () => {
    enroll(base.user.id);

    expect(await thrownStatus(() => complete(base.user.id, UNKNOWN_LESSON))).toBe(
      404
    );
    expect(progressRows(base.user.id)).toHaveLength(0);
  });
});

describe("recordWatchEvent", () => {
  it("records a watch event for an enrolled learner", async () => {
    enroll(base.user.id);

    await watch(base.user.id, lessonId, "progress");

    const rows = watchRows(base.user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      lessonId,
      eventType: "progress",
      positionSeconds: 42,
    });
  });

  it("refuses a learner with no Enrollment with 403", async () => {
    expect(await thrownStatus(() => watch(base.user.id))).toBe(403);
    expect(watchRows(base.user.id)).toHaveLength(0);
  });

  it("refuses a learner whose Enrollment has ended with 403", async () => {
    enroll(base.user.id, "2026-02-01T00:00:00.000Z");

    expect(await thrownStatus(() => watch(base.user.id))).toBe(403);
    expect(watchRows(base.user.id)).toHaveLength(0);
  });

  it("records watch events for Course Staff", async () => {
    const admin = addUser(schema.UserRole.Admin, "admin@example.com");

    await watch(base.instructor.id);
    await watch(admin.id);

    expect(watchRows(base.instructor.id)).toHaveLength(1);
    expect(watchRows(admin.id)).toHaveLength(1);
  });

  it("refuses an unknown lesson with 404", async () => {
    enroll(base.user.id);

    expect(await thrownStatus(() => watch(base.user.id, UNKNOWN_LESSON))).toBe(
      404
    );
    expect(watchRows(base.user.id)).toHaveLength(0);
  });

  it("refuses an event type outside the closed set with 400", async () => {
    enroll(base.user.id);

    const status = await thrownStatus(() =>
      recordWatchEvent(
        {
          userId: base.user.id,
          lessonId,
          // Simulates a caller that skipped the route's schema.
          eventType: "seek" as (typeof WATCH_EVENT_TYPES)[number],
          positionSeconds: 0,
        },
        { db }
      )
    );

    expect(status).toBe(400);
    expect(watchRows(base.user.id)).toHaveLength(0);
  });

  it("accepts exactly the event types the video player sends", () => {
    expect([...WATCH_EVENT_TYPES].sort()).toEqual(
      ["ended", "pause", "play", "progress"].sort()
    );
  });
});
