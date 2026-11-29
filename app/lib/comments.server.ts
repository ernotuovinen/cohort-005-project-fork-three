import { eq } from "drizzle-orm";
import { db } from "~/db";
import {
  comments,
  courses,
  lessons,
  modules,
  NotificationKind,
} from "~/db/schema";
import { assertValidCommentBody } from "~/lib/comments";
import { notify } from "~/lib/notifications.server";

type NewComment = {
  authorId: number;
  lessonId: number;
  // null for a question; the id of a top-level comment for a reply.
  parentId: number | null;
  body: string;
};

/**
 * The one place a comment is created, from the lesson page and the instructor
 * Questions page alike. Throws an Error with a user-facing message when the
 * body, lesson or parent is not acceptable; callers turn that into a toast.
 */
export function createComment({
  authorId,
  lessonId,
  parentId,
  body,
}: NewComment) {
  const trimmed = assertValidCommentBody(body);

  const course = db
    .select({ courseId: courses.id, instructorId: courses.instructorId })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .where(eq(lessons.id, lessonId))
    .get();
  if (!course) {
    throw new Error("Lesson not found");
  }

  if (parentId !== null) {
    const parent = db
      .select({ lessonId: comments.lessonId, parentId: comments.parentId })
      .from(comments)
      .where(eq(comments.id, parentId))
      .get();
    if (!parent) {
      throw new Error("Parent comment not found");
    }
    if (parent.lessonId !== lessonId) {
      throw new Error("Parent comment belongs to a different lesson");
    }
    if (parent.parentId !== null) {
      throw new Error("Replies can only be one level deep");
    }
  }

  const comment = db
    .insert(comments)
    .values({ userId: authorId, lessonId, parentId, body: trimmed })
    .returning()
    .get();

  notify(
    parentId === null
      ? NotificationKind.NewQuestion
      : NotificationKind.StaffReply,
    comment.id,
    authorId
  );

  return comment;
}
