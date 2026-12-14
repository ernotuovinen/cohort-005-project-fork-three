import { describe, it, expect, vi, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { setCurrentUserId } from "~/lib/session";

// The gates read the live database; point it at a fresh in-memory one.
let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import { requireCourseStaff } from "../server";

let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  testDb = createTestDb();
  base = seedBaseData(testDb);
});

function addUser(role: schema.UserRole, email: string) {
  return testDb
    .insert(schema.users)
    .values({ name: email, email, role })
    .returning()
    .get();
}

const URL = "http://localhost/instructor/1";

/** A request carrying the session cookie the session module writes on sign-in. */
async function requestAs(userId: number | null) {
  if (userId === null) return new Request(URL);
  const setCookie = await setCurrentUserId(new Request(URL), userId);
  const cookie = setCookie.split(";")[0];
  return new Request(URL, { headers: { Cookie: cookie } });
}

/** The HTTP status the gate threw, or fails if it did not throw. */
async function thrownStatus(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { init?: { status?: number } }).init?.status;
  }
  throw new Error("Expected the gate to throw.");
}

describe("requireCourseStaff", () => {
  it("lets the course's own Instructor through as Course Staff", async () => {
    const access = await requireCourseStaff(
      await requestAs(base.instructor.id),
      base.course.id
    );

    expect(access.isCourseStaff).toBe(true);
    expect(access.userId).toBe(base.instructor.id);
  });

  it("refuses another Instructor with 403", async () => {
    const other = addUser(schema.UserRole.Instructor, "other@example.com");

    expect(
      await thrownStatus(
        requireCourseStaff(await requestAs(other.id), base.course.id)
      )
    ).toBe(403);
  });

  it("lets any Admin through", async () => {
    const admin = addUser(schema.UserRole.Admin, "admin@example.com");

    const access = await requireCourseStaff(
      await requestAs(admin.id),
      base.course.id
    );

    expect(access.isCourseStaff).toBe(true);
    expect(access.userId).toBe(admin.id);
  });

  it("refuses a learner with 403", async () => {
    expect(
      await thrownStatus(
        requireCourseStaff(await requestAs(base.user.id), base.course.id)
      )
    ).toBe(403);
  });

  it("refuses a signed-out visitor with 401", async () => {
    expect(
      await thrownStatus(
        requireCourseStaff(await requestAs(null), base.course.id)
      )
    ).toBe(401);
  });
});
