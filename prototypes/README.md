# Prototypes

Throwaway HTML mockups that answer one design question each. They live outside the app build, lint and tests. Never ship their markup; the implementing slice lifts the winning variant's class strings into real components.

- Open: double-click `prototypes/<ticket>-<slug>/index.html`. No server needed (the Tailwind Play CDN script must come before `_shared/tailwind.cdn-config.js`; uses the CDN and lucide from a CDN, so it needs network).
- Switch variants: `?variant=a|b|c` in the URL or the arrow keys. The pill at the bottom names the variant and the active breakpoint.
- Fake state: the yellow bar top-right flips `data-*` attributes on `<body>`.
- Tokens: `_shared/tokens.css` and `_shared/tailwind.cdn-config.js` are copied from `app/app.css`. Each carries the commit it was taken from; resync by hand when the app styles change.
- Each mockup's intro block lists the question, the variants and what is approximated.
