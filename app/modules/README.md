# Modules

Every folder here is a **deep module**: a lot of behaviour behind a small interface. A module's public surface is its **entry points**, the files at its root. Everything in a subfolder is private. `npm run lint:boundaries` enforces this with dependency-cruiser and runs before every commit.

## Layout

```
app/modules/
  <name>/
    server.ts      ← an entry point. Import this from outside.
    index.ts       ← another entry point, if the module has a client-safe face.
    lib/           ← implementation: private, free to import each other.
    tests/         ← tests and fixtures: private, go through the entry points.
```

Copy `example/` to start a new module, or delete it. Name an entry point `server.ts` when it reaches the database or anything else that must never ship to the browser, and keep the code it leads to in `lib/*.server.ts` so the bundler refuses to ship it.

## The four rules

**Entry-point boundary.** Code outside a module, whether a route, `app/lib`, or another module, imports only that module's root files. Reaching into `lib/` or any other subfolder is an error.

**Intra-module freedom.** A module's own files import each other however they like. The rule is about the seam, not the inside.

**Tests through the entry points.** Files under `tests/` are callers like any other: they may import any module's entry points and their own `tests/` fixtures, never a subfolder, not even their own module's. If a test needs something only `lib/` exposes, the interface is the wrong shape.

**No cycles.** No file may depend on itself through any chain of imports.

## No barrel files

Expose several small entry points rather than one `index.ts` that re-exports a whole subtree. A barrel makes everything public again and hides which parts callers lean on. Re-export a type or two from an entry point when a caller needs them; do not re-export a folder.

## Running the check

```
npm run lint:boundaries
```

It cruises `app/` so violations in routes and `app/lib` are caught too. To add a module, add a folder. To add an entry point, add a root file. The config in `.dependency-cruiser.cjs` never needs editing for either.
