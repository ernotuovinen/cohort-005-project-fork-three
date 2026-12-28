## Verification checks

Do these checks in this order before you report a change to `app/` as complete (`npm run check` runs all six; the pre-commit hook runs it too):

1. `npm run format:check` (fix with `npx prettier --write .`)
2. `npm run lint:file-size`
3. `npm run lint:oxlint` (the repo's own rules are in `lint/`)
4. `npm run typecheck`
5. `npm run lint:boundaries`
6. `npm run test`
7. `npm run test:mutation`, after the six above pass. It is too slow for `check` and the hook.

### About agent-browser

agent-browser lets you drive a real browser through the app from the
terminal: open a page, click, and read the DOM back. Use it to check a change
that `typecheck` and `test` cannot see, and to answer a question about the
page yourself rather than asking the person you are working for. See
`docs/agents/agent-browser.md`.

## When something breaks

| Symptom                                         | Cause                                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 401 "Select a user from the DevUI panel"        | No user in the session — switch users and country in the floating panel (`app/components/dev-ui.tsx`). |
| `tsc` reports every `./+types/*` import missing | Typegen has not run. Use `npm run typecheck`, which runs `react-router typegen` first.                 |

## Modules

Folders in `app/modules` are deep modules: see [app/modules/README.md](./app/modules/README.md) before adding or importing one. Import a module only through its root files.

## Vocabulary

Use the terms in `GLOSSARY.md` in UI copy, emails, and code identifiers. When a word for a concept is missing or disputed, add it there first.

## Agent skills

### Issue tracker

Issues and PRDs live as GitHub issues on your own copy of this repo (the `origin` remote), never on `ai-hero-dev/cohort-005-project`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.
