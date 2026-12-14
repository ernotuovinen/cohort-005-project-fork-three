import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "~/test/setup";
import * as schema from "~/db/schema";
import { setCurrentUserId } from "~/lib/session";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import { requireAdmin } from "../server";

function addUser(role: schema.UserRole) {
  return testDb
    .insert(schema.users)
    .values({ name: role, email: `${role}@example.com`, role })
    .returning()
    .get();
}

/** A Request carrying the session cookie the session module writes. */
async function requestSignedInAs(userId: number) {
  const setCookie = await setCurrentUserId(
    new Request("http://localhost/admin"),
    userId
  );
  return new Request("http://localhost/admin", {
    headers: { Cookie: setCookie.split(";")[0] },
  });
}

async function statusOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (thrown) {
    return (thrown as { init?: { status?: number } }).init?.status;
  }
  return undefined;
}

describe("requireAdmin", () => {
  beforeEach(() => {
    testDb = createTestDb();
  });

  it("throws 401 when signed out", async () => {
    const status = await statusOf(
      requireAdmin(new Request("http://localhost/admin"))
    );
    expect(status).toBe(401);
  });

  it("throws 401 when the session's user does not exist", async () => {
    const status = await statusOf(requireAdmin(await requestSignedInAs(999)));
    expect(status).toBe(401);
  });

  it("throws 403 for a learner", async () => {
    const learner = addUser(schema.UserRole.Student);
    const status = await statusOf(
      requireAdmin(await requestSignedInAs(learner.id))
    );
    expect(status).toBe(403);
  });

  it("throws 403 for an Instructor", async () => {
    const instructor = addUser(schema.UserRole.Instructor);
    const status = await statusOf(
      requireAdmin(await requestSignedInAs(instructor.id))
    );
    expect(status).toBe(403);
  });

  it("returns the Admin's user row", async () => {
    const admin = addUser(schema.UserRole.Admin);
    const result = await requireAdmin(await requestSignedInAs(admin.id));
    expect(result).toEqual(admin);
  });
});
