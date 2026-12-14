import { data, redirect } from "react-router";
import { z } from "zod";
import type { Route } from "./+types/api.notifications";
import { requireUserId } from "~/modules/course-access/server";
import { parseFormData } from "~/lib/validation";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  renderNotification,
} from "~/lib/notifications.server";

// Read state for the signed-in user's Notifications. POST only: there is no
// loader, so a GET is refused by React Router.

const intentSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("open"),
    notificationId: z.coerce.number().int().positive(),
  }),
  z.object({ intent: z.literal("mark-all-read") }),
]);

export async function action({ request }: Route.ActionArgs) {
  const userId = await requireUserId(request);
  const parsed = parseFormData(await request.formData(), intentSchema);

  if (!parsed.success) {
    throw data("Invalid notification request.", { status: 400 });
  }

  if (parsed.data.intent === "mark-all-read") {
    markAllNotificationsRead(userId);
    return { ok: true };
  }

  // Opening a Notification: mark it read, then send the user where it points.
  // The link is rendered here from the stored row, never taken from the form,
  // so the redirect cannot be pointed anywhere else.
  const { notificationId } = parsed.data;
  if (!markNotificationRead(notificationId, userId)) {
    throw data("Notification not found.", { status: 404 });
  }

  const notification = listNotifications(userId).find(
    (n) => n.id === notificationId
  );
  return redirect(notification ? renderNotification(notification).link : "/");
}
