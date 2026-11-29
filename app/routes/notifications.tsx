import { isRouteErrorResponse, Link, useFetcher } from "react-router";
import { AlertTriangle, Bell } from "lucide-react";
import type { Route } from "./+types/notifications";
import { requireUserId } from "~/lib/access.server";
import {
  listNotifications,
  renderNotification,
} from "~/lib/notifications.server";
import {
  NotificationRow,
  type NotificationSummary,
} from "~/components/notification-bell";
import { Button } from "~/components/ui/button";

export function meta() {
  return [
    { title: "Notifications — Cadence" },
    { name: "description", content: "Every notification you have received" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const userId = await requireUserId(request);

  // Every Notification, newest first, rendered the same way the layout
  // renders the bell's five. No pagination: rows are never deleted, but a
  // user's volume is small enough to list in full for now.
  const notifications: NotificationSummary[] = listNotifications(userId).map(
    (notification) => ({
      id: notification.id,
      kind: notification.kind,
      ...renderNotification(notification),
      createdAt: notification.createdAt,
      read: notification.readAt !== null,
    })
  );

  return { notifications };
}

function NotificationGroup({
  title,
  notifications,
}: {
  title: string;
  notifications: NotificationSummary[];
}) {
  if (notifications.length === 0) return null;
  return (
    <section className="mb-8">
      <h2 className="mb-4 text-sm font-semibold text-muted-foreground">
        {title}
      </h2>
      <div className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm">
        {notifications.map((notification) => (
          <NotificationRow key={notification.id} notification={notification} />
        ))}
      </div>
    </section>
  );
}

export default function Notifications({ loaderData }: Route.ComponentProps) {
  const markAll = useFetcher();

  // While "Mark all as read" is in flight, show the outcome it will have, as
  // the bell does; the revalidation that follows brings the real state.
  const markingAll = markAll.state !== "idle";
  const notifications = markingAll
    ? loaderData.notifications.map((n) => ({ ...n, read: true }))
    : loaderData.notifications;

  // The loader lists newest first; filtering keeps that order in each group.
  const unread = notifications.filter((n) => !n.read);
  const earlier = notifications.filter((n) => n.read);

  return (
    <div className="mx-auto max-w-3xl p-6 lg:p-8">
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <h1 className="mb-2 text-2xl font-bold">Notifications</h1>
          <p className="text-muted-foreground">
            {unread.length > 0
              ? `${unread.length} unread`
              : "You're all caught up."}
          </p>
        </div>
        <markAll.Form method="post" action="/api/notifications">
          <input type="hidden" name="intent" value="mark-all-read" />
          <Button
            type="submit"
            variant="outline"
            disabled={unread.length === 0}
          >
            Mark all as read
          </Button>
        </markAll.Form>
      </div>

      <NotificationGroup title="Unread" notifications={unread} />
      <NotificationGroup title="Earlier" notifications={earlier} />

      {notifications.length === 0 && (
        <div className="rounded-xl border p-12 text-center text-sm text-muted-foreground">
          <Bell className="mx-auto mb-3 size-8" />
          No notifications yet. When someone acts on something of yours, it
          shows up here.
        </div>
      )}
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "Something went wrong";
  let message = "An unexpected error occurred while loading notifications.";

  if (isRouteErrorResponse(error)) {
    if (error.status === 401) {
      title = "Sign in required";
      message =
        typeof error.data === "string"
          ? error.data
          : "Please select a user from the DevUI panel.";
    } else {
      title = `Error ${error.status}`;
      message = typeof error.data === "string" ? error.data : error.statusText;
    }
  }

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="text-center">
        <AlertTriangle className="mx-auto mb-4 size-12 text-muted-foreground" />
        <h1 className="mb-2 text-2xl font-bold">{title}</h1>
        <p className="mb-6 text-muted-foreground">{message}</p>
        <Link to="/">
          <Button>Go Home</Button>
        </Link>
      </div>
    </div>
  );
}
