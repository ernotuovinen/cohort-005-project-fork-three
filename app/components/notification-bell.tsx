import { useState } from "react";
import { Form, Link, useFetcher } from "react-router";
import { Bell, MessageSquare, ReceiptText, UserRoundCheck } from "lucide-react";
import { NotificationKind } from "~/db/schema";
import { cn, formatRelativeTime } from "~/lib/utils";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";

/** One Notification as the layout loader hands it to the UI, already rendered. */
export interface NotificationSummary {
  id: number;
  kind: NotificationKind;
  /** One line with markdown-style `**bold**` around the actor and the course. */
  text: string;
  link: string;
  createdAt: string;
  read: boolean;
}

/** Where the bell posts read state; see app/routes/api.notifications.ts. */
const NOTIFICATIONS_ACTION = "/api/notifications";

const kindIcons: Record<NotificationKind, typeof Bell> = {
  [NotificationKind.RefundDecided]: ReceiptText,
  [NotificationKind.RefundRequested]: ReceiptText,
  [NotificationKind.StaffReply]: MessageSquare,
  [NotificationKind.NewQuestion]: MessageSquare,
  [NotificationKind.SeatClaimed]: UserRoundCheck,
};

/**
 * Renders the `**bold**` segments of a Notification's text as <strong>, and
 * everything else as plain text. React escapes every segment, so a course
 * title can never inject markup.
 */
export function NotificationText({ text }: { text: string }) {
  // split with a capture group alternates plain, bold, plain, bold, ...
  const segments = text.split(/\*\*(.+?)\*\*/g);
  return (
    <>
      {segments.map((segment, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-semibold">
            {segment}
          </strong>
        ) : (
          segment
        )
      )}
    </>
  );
}

/**
 * One Notification row, shared by the bell's popover and the notifications
 * page. Opening it is a form POST: the resource route marks the row read and
 * redirects to the link it renders itself, so the navigation that follows
 * revalidates the layout and the badge drops without a reload.
 */
export function NotificationRow({
  notification,
  onOpen,
}: {
  notification: NotificationSummary;
  onOpen?: () => void;
}) {
  const Icon = kindIcons[notification.kind] ?? Bell;
  const unread = !notification.read;

  return (
    <Form method="post" action={NOTIFICATIONS_ACTION} onSubmit={onOpen}>
      <input type="hidden" name="intent" value="open" />
      <input type="hidden" name="notificationId" value={notification.id} />
      <button
        type="submit"
        className={cn(
          "flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-accent",
          unread && "bg-accent/60"
        )}
      >
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block text-sm leading-snug",
              !unread && "text-muted-foreground"
            )}
          >
            <NotificationText text={notification.text} />
          </span>
          <span
            className="mt-1 block text-xs text-muted-foreground"
            suppressHydrationWarning
          >
            {formatRelativeTime(notification.createdAt)}
          </span>
        </span>
        {unread && (
          <span
            className="mt-2 size-2 shrink-0 rounded-full bg-primary"
            title="Unread"
          >
            <span className="sr-only">Unread</span>
          </span>
        )}
      </button>
    </Form>
  );
}

/** Formats the badge number: hidden at zero (null), capped at "99+". */
function badgeLabel(unreadCount: number): string | null {
  if (unreadCount <= 0) return null;
  return unreadCount > 99 ? "99+" : String(unreadCount);
}

/**
 * The bell in the sidebar header: Unread Notification count on a badge, and a
 * popover with the most recent Notifications. Data comes from the app layout
 * loader; nothing is polled.
 */
export function NotificationBell({
  unreadCount,
  recent,
}: {
  unreadCount: number;
  recent: NotificationSummary[];
}) {
  const [open, setOpen] = useState(false);
  const markAll = useFetcher();

  // While "Mark all as read" is in flight, show the outcome it will have; the
  // layout revalidation that follows brings the real state.
  const markingAll = markAll.state !== "idle";
  const shownCount = markingAll ? 0 : unreadCount;
  const shownRows = markingAll
    ? recent.map((n) => ({ ...n, read: true }))
    : recent;
  const badge = badgeLabel(shownCount);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className="relative block rounded-md p-1 text-sidebar-foreground/50 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        title="Notifications"
        aria-label={
          badge ? `Notifications, ${shownCount} unread` : "Notifications"
        }
      >
        <Bell className="size-4" />
        {badge && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
            {badge}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={8}
        className="w-96 overflow-hidden rounded-xl p-0"
      >
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="text-sm font-semibold">Notifications</div>
          <markAll.Form method="post" action={NOTIFICATIONS_ACTION}>
            <input type="hidden" name="intent" value="mark-all-read" />
            <button
              type="submit"
              disabled={shownCount === 0}
              className="text-xs font-medium text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
            >
              Mark all as read
            </button>
          </markAll.Form>
        </div>
        {shownRows.length > 0 ? (
          <div className="divide-y">
            {shownRows.map((notification) => (
              <NotificationRow
                key={notification.id}
                notification={notification}
                onOpen={() => setOpen(false)}
              />
            ))}
          </div>
        ) : (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            You're all caught up.
          </div>
        )}
        <Link
          to="/notifications"
          onClick={() => setOpen(false)}
          className="block border-t px-4 py-2.5 text-center text-sm font-medium hover:bg-accent"
        >
          See all notifications
        </Link>
      </PopoverContent>
    </Popover>
  );
}
