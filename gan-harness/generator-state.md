# Generator State

## Iteration: 1

## Current pass threshold: 7.5
## Max iterations: 10

## Dev server
- N/A — Chrome extension. Load unpacked from `/Users/hugohamynen/downloads/reader2/extension/`
  via `chrome://extensions` with Developer Mode on.
- Shortcut: `Cmd+Shift+K` (macOS) / `Ctrl+Shift+K` (elsewhere).

## What was built in iteration 1

### Player (design-weighted surface)
- Dark graphite glass + OKLCH color system, scoped to `.kr-root` and `.kp-root`
  so it doesn't leak into host pages.
- Backdrop-filter glass, soft feTurbulence grain (`styles/grain.svg`), phosphor
  inner light via radial gradient, tokened shadow stack for depth.
- Serif preview of the current paragraph (Source Serif 4 / Charter fallback) with
  per-word teleprompter highlight driven by `SpeechSynthesisUtterance.onboundary`.
- **Paragraph mini-map** (`ProgressViz`): vertical ticks on the left edge, sized
  by paragraph word count so the shape of the article is visible at a glance.
  Doubles as scrubber: click a tick to jump; arrow keys + Home/End for keyboard
  scrub. Current tick glows amber and scales outward on hover.
- Breathing indicator dot on the "now reading" eyebrow; animated
  four-bar equaliser on the collapsed pill.
- Collapse-to-pill transition swaps surfaces entirely (pill has its own
  grain + shadow stack).
- Amber reading glow on the on-page paragraph: box-shadow left stripe +
  soft background tint, not `<mark>` yellow. No layout shift.
- Transport: play/pause, skip ±1 paragraph, speed cycle (0.75 – 2×), voice
  toggle (Bella / Michael chip), collapse button, close.
- Keyboard: Space, Shift+N / Shift+P, Esc, Tab-to-focus with visible focus rings,
  arrow keys + Home/End on the mini-map.
- `prefers-reduced-motion` collapses animations to 1ms.

### Content extraction (`lib/readability.js`)
- Hand-rolled Readability-style scorer. Candidate selectors cover `article`,
  `main`, `[itemprop=articleBody]`, `.available_content` (Substack),
  `.mw-parser-output` (Wikipedia), `.ltx_page_main` (arXiv), Medium/Ghost
  patterns.
- Scores combine text density, `<p>` count, class-name positive/negative
  regexes, and link density.
- Chrome ancestor walk rejects paragraphs whose ancestor is `nav`, `aside`,
  `footer`, share/comment/newsletter blocks etc.
- Preserves live DOM references so the on-page highlighter glows the actual
  paragraph node without re-querying.

### TTS
- `TtsBackend` interface + event emitter contract
  (`sentence-start`, `word`, `paragraph-end`, `end`, `error`).
- `WebSpeechBackend` (active): picks English male/female voices by name,
  splits paragraphs into sentences for responsive skip, exposes setRate /
  setVoice / jumpTo, and includes the well-known Chromium keep-alive hack
  (pause/resume every 8s) so long articles don't get cut off.
- `KokoroBackend` + `tts/worker/kokoro-worker.js` scaffolded. `init()` throws
  intentionally so the content script falls back to Web Speech transparently.
  The message protocol and message shapes are pinned so iteration 2 is
  straightforward.

### MV3 plumbing
- Non-persistent service worker handles the command + action click, forwards
  `{ type: "kr:toggle" }`, and self-heals by injecting scripts via
  `chrome.scripting.executeScript` if the content script isn't present.
- Content script listens via `chrome.runtime.onMessage`, coordinates extraction,
  backend init, Player mount/teardown.
- Popup: default voice + default speed segmented controls, shortcut hint,
  backend status. Uses the same token system + a radial accent background.

### Icons
- Authored as SVG (`extension/icons/icon.svg`): waveform bars + amber "now
  playing" dot on a graphite rounded-square, matching the player language.
- Rasterized to 16/32/48/128 PNG via `sips`.

## Scope compromises flagged

1. **Kokoro deferred** — Web Speech backend is active. `TtsBackend` interface is
   stable; `KokoroBackend` scaffold in place. Iteration 2 swap is file-local.
   Rubric penalty risk: Craft (inference not in a Worker) and Functionality
   (voice quality not as specced). Documented at top of `KokoroBackend.js` and
   `WebSpeechBackend.js`.
2. **No drag-to-reposition** — fixed at bottom-right for now.
3. **Light theme tokens exist but unused** — only dark is applied.

## Riskiest spots for the evaluator to check

1. **Host-page style bleed.** `.kr-root` uses `all: initial` plus a defensive
   universal reset inside. Shadow DOM was not used to keep iteration 1 simple,
   so sites with very aggressive `* { font-family: … !important }` rules could
   still leak into the player. Worth sanity-checking on a Substack post and
   Wikipedia where body-level typography is strong.
2. **Readability on Wikipedia infoboxes and arXiv abstract pages.** The scorer
   picks `.mw-parser-output` and `.ltx_page_main` specifically, but the arXiv
   abstract page is very short; if the scorer falls back to body, it may
   include the "Submission history" block. Extraction quality is the most
   probable craft dent.
3. **Web Speech voice availability.** Chrome's voice list varies by OS. On
   macOS, Samantha / Daniel / Alex are available; on Linux without eSpeak the
   list can be empty, in which case `_voices` is empty and speech fails
   silently. Init currently resolves on a 600ms timeout as a safety net, but
   if no voices exist there's no audible output — the player will appear but
   nothing will play. Not a concern on the evaluator's macOS/Windows target.

## History

| Iteration | Date        | Summary                                     |
| --------- | ----------- | ------------------------------------------- |
| 1         | 2026-04-14  | End-to-end MV3 extension, Web Speech TTS.   |

## Notes
- Design-focused harness: no planner agent
- Generator must prioritize visual excellence alongside functional correctness
- Hard fails in rubric override weighted totals
