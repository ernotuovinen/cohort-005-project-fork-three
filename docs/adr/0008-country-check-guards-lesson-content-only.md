---
status: accepted
date: 2026-12-14
---

# The purchase-country check guards lesson content only

A learner with a discounted purchase who visits from another country is turned away only from lesson content: the lesson page and its actions. The module page, the welcome page and notification links ask only whether an Enrollment exists, so the learner can still see lesson titles, their progress, the course details and the Discord invite. We kept this when moving Course Access into its own module, because those pages carry no paid content and the lesson page already shows the paywall when a notification link leads there.

## Considered options

- **Every enrolled page asks "may they read the content?".** Rejected for now: it changes what learners see on pages that hold nothing the discount paid for, and it would turn a refactor into a product change.
- **Lesson content only (chosen).** Course Access answers both questions, "is there an Enrollment?" and "may they read the content?", and each page asks the one it needs.

## Consequences

An architecture review will see two meanings of "can open the course" and may suggest merging them. That is deliberate. If the Discord invite should also be locked by country, change the welcome page to ask the content question. That is a separate decision.
