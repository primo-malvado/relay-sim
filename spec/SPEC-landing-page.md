# Spec: Landing page

## Goal

Someone who arrives from a link has never seen Relay Lab and will not read the README. Today the link
opens an empty editor and they do not know what they are looking at. A landing page at the site root
says what Relay Lab is and walks them from one relay to a counter in 4 steps. Each step opens the
editor with that example loaded.

Success: a new visitor understands the page in a few seconds, clicks a card, and sees a simple circuit
work in the editor.

## Out of scope

- Moving the CPU into its own project (later).
- Any mention of the CPU (or of building a computer) on the landing page.
- New complex examples.
- Changes to the editor beyond reading `?example=` (its Examples menu, topbar and behaviour stay as
  they are).
- Images, animations or screenshots on the landing page.

## URLs

The site is deployed under a base href (`/relay-sim/` on GitHub Pages, `/` locally).

| URL | Shows |
|---|---|
| `<base>` | Landing page |
| `<base>editor/` | Editor, as it works today |
| `<base>editor/?example=<name>` | Editor with `public/<name>.json` loaded |

- `<name>` is only looked up in the editor's existing example map (`fetchExample` in
  `src/app/app.ts`). A name that is not in it shows the existing "could not be loaded" toast. The query
  string is never used as a path or URL.
- The example replaces the restored project on screen. The project saved in `localStorage` is not
  touched: only Save writes it, so a returning user loses nothing unless they save.
- A user who bookmarks `<base>editor/` never sees the landing page. Old links to `<base>` now show the
  landing page. That is intended.

## Routing without a router

`@angular/router` is not installed and the app has one component. No router is added.

- `src/main.ts` bootstraps `Landing` or `App` based on `location.pathname`: a path whose last
  segment is `editor` gets `App`, and any other path gets `Landing`. Both components use the `app-root`
  selector, so `src/index.html` does not change.
- GitHub Pages has no SPA fallback. The deploy workflow copies the built `index.html` to
  `editor/index.html`, so `<base>editor/` is a real file and returns 200 (a `404.html` fallback would
  answer with status 404, which breaks link previews). GitHub Pages redirects `<base>editor` to
  `<base>editor/`.
- `ng serve` already serves `index.html` for unknown paths, so `/editor` works locally with no change.

## Landing page content

A new standalone component in `src/app/landing.ts` (template and styles inline or beside it, whichever
is smaller), with no new dependencies:

1. Title "Simulate relay circuits in your browser" and one sentence: Relay Lab is a relay circuit
   editor and simulator, with nothing to install. Visitors already want to simulate relay circuits, so
   the page does not explain what a relay is.
2. A short "What the simulator does" list, before the examples, with 5 points that describe what the
   editor already does (README): draw (components and wires), simulate with real timing (20 ms / 10 ms,
   the click, the Delay selector), generate from a truth table (File > From truth table…, small tables
   only), reuse (Create from circuit), save and share (JSON export and import).
   Advanced features (arrays, terminal groups, Arrange) are left out.
3. Under "Start with an example", four cards in order. Each has a title, one sentence and a button that links to
   `editor/?example=<name>` (relative, so the base href applies):

   | # | Card | Example file | Status |
   |---|---|---|---|
   | 1 | A relay switches a lamp | `relay-lamp.json` | **new**: battery, switch, one relay, lamp |
   | 2 | Logic gates from relays | `logic-gates.json` | exists (12 components) |
   | 3 | Memory: a latch | `latch-memory.json` | exists (5 components) |
   | 4 | A counter | `counter.json` | exists (22 components, uses a clock) |

4. A secondary link "Open an empty editor" to `editor/` and the GitHub link the topbar already uses.

Accessibility: real `<a>` elements (not buttons with click handlers), one `<h1>`, an `<h2>` per section, an `<h3>` per card,
readable contrast. The page also works on a phone, with the cards stacked.

## Testing

- `Landing`: renders the 4-point feature list before the cards, contains no "CPU" or "computer", and renders 4 cards in the order above, and each link's `href` ends in
  `editor/?example=<name>`.
- `App`: with `?example=latch-memory` in the URL, `ngOnInit` loads that example. With an unknown name
  it shows the toast and keeps the restored project.
- The new `relay-lamp.json` loads with no toast, and simulating with the switch on lights the lamp.
- `npm test` and `npm run build` pass. After deploy, `<base>`, `<base>editor/` and each card's link work
  on GitHub Pages.

## Open questions (defaults used until answered)

- **Language of the landing text:** English, matching the editor UI (`index.html` says `lang="pt"`,
  but the UI is in English).
- **Card 4:** `counter.json` (22 components). `counter-one.json` (11) is smaller but uses Input/Output
  markers, which a newcomer has not met yet.
- **Page title:** stays "Relay Lab — Circuit editor" for both pages.
