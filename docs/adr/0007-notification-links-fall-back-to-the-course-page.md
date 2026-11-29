---
status: accepted
date: 2026-11-29
---

# A notification whose target is gone links to the course page

A notification points at something that can stop being reachable before it is opened: a staff reply on a lesson the learner can no longer open because their enrollment ended, or a comment that was deleted after the reply. We decided the row always renders its text, and the link is computed when the row is read, with one fallback: if the deep target is not reachable, the link goes to the course page instead. No per-case copy, no hidden rows.

We could have removed or rewritten such notifications, or shown a message explaining what happened. We chose the single fallback because it keeps notification rows free of access logic and keeps the kinds few. The cost is that a learner may land on the course page without being told why they are not on the lesson.

## Consequences

If that confusion turns out to matter, the fix is a short explanation on the course page when it is reached from a notification, not a change to the notification rows. Decline reasons for refunds are never affected: that kind links to the settings page, which the learner can always open.
