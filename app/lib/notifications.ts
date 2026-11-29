import type { NotificationKind } from "~/db/schema";

/**
 * One Notification as a loader hands it to the UI, already rendered. Lives
 * outside the server module so components can name it.
 */
export interface NotificationSummary {
  id: number;
  kind: NotificationKind;
  /** One line with markdown-style `**bold**` around the actor and the course. */
  text: string;
  link: string;
  createdAt: string;
  read: boolean;
}
