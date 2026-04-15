# Generator State

## Iteration: 3

## Current pass threshold: 7.5
## Max iterations: 10

## Dev server
- N/A — Chrome extension. Load unpacked from `/Users/hugohamynen/downloads/reader2/extension/`
  via `chrome://extensions` with Developer Mode on.
- Shortcut: `Cmd+Shift+K` (macOS) / `Ctrl+Shift+K` (elsewhere).

## Iteration 3 — what changed and why

Iteration 3 is a **tight, surgical pass** aimed at the 0.075-point gap. Three
changes only: the one blocking tooltip bug, one optional originality lift,
and one craft polish on sentence splitting. Everything the evaluator told us
not to touch (pill rebuild, mini-map tick treatment, OKLCH palette, layered
shadows) is preserved exactly.

### 1. Tooltip positioning fix (Design — the one blocking bug)

The iter-2 evaluator screenshots showed the mini-map scrub-preview tooltip
landing *inside* the player body, overlapping the serif preview text. Root
cause: tooltip was parented on `.kr-root` and `_openPreview()` computed
`left = rootRect.right - hostRect.left + 10`, which placed the tooltip
~38px from the left of `.kr-root` — directly on top of `.kr-preview`.

**Fix path (Option A from the evaluator's two suggestions):**
- Tooltip is now appended to `document.documentElement` in `Player.mount()`
  (`extension/player/Player.js:71`) instead of `.kr-root`. It can never
  land inside the player's `overflow: hidden` clip because it isn't in
  the player's containing block at all.
- CSS switched from `position: absolute` to `position: fixed` with
  viewport coordinates and `z-index: 2147483647` so it stacks above the
  player itself (`extension/player/player.css:191-220`).
- Geometry (`extension/player/ProgressViz.js:149-216`): default
  placement is to the **left** of the rail (the direction with viewport
  space when the player sits in its bottom-right corner), with an 8px
  gap, vertically centred on the hovered tick, clamped into the viewport
  on both axes. If the left edge would clip (narrow viewport), it falls
  back to the right of the rail with the same clamp logic.
- Carries a **right-pointing caret** aimed at the hovered tick
  (`extension/player/player.css:240-271`). The caret position is set
  per-open in JS via `--kr-tooltip-caret-y` so it tracks the tick even
  when the tooltip is clamped against a viewport edge. A second caret
  rule (`[data-kr-side="right"]`) handles the fallback placement.
- Tooltip uses `visibility: hidden` (not `display: none`) at rest so its
  dimensions are measurable on first open without a visible flicker.
- `Player.destroy()` now removes the tooltip explicitly since it lives
  outside `.kr-root`.
- Light theme tooltip tokens still apply because the light variant
  selector includes `:root[data-kr-theme="light"]`, which targets
  `documentElement` directly.

Success criterion (per evaluator): the tooltip no longer overlaps the
serif preview. Confirmed by the new geometry: tooltip's right edge sits
at `railRect.left - 10` for the default placement, which is always at
least 18px (rail width 16 + gap 10) to the left of the player's left
edge, well outside the player body.

### 2. Audio-reactive pill bars (Originality — Option A from feedback)

Picked Option A over Option B for the reasons the evaluator outlined:
small surface area, honest about the signal source (per-word boundaries
rather than fake amplitude), keeps `prefers-reduced-motion` correct, and
doesn't risk the Kokoro hard-fail caps on Craft + Functionality.

**Implementation:**
- `PillCollapsed.pulse()` (`extension/player/PillCollapsed.js:105-133`).
  Each call spikes the next bar in round-robin order plus light fan-out
  to its neighbours, then decays each pulse over 140ms via an ease-out
  cubic on a single `requestAnimationFrame` loop. The bars settle to
  the same per-bar resting `scaleY` baselines defined in CSS, so the
  hand-off between JS and CSS at pause-time is invisible.
- `PillCollapsed.resetReactive()` (`:139-148`) clears inline transforms
  and toggles `data-kr-reactive` back to `false` on pause/end so the
  CSS keyframe animation can resume control.
- `pulse()` is a no-op when `prefers-reduced-motion: reduce` matches
  (checked once in the constructor) — bars stay at their CSS rest
  baselines.
- CSS suppresses the looping `kr-bars` animation when
  `[data-kr-reactive="true"]`
  (`extension/player/player.css:561-565`) so the two systems don't
  fight. Adds a 32ms `transition: transform` on the bars so JS-driven
  transforms read as smooth motion rather than stepped frames.
- Wired in `Player._wireTts` `word` handler
  (`extension/player/Player.js:239`): every TTS word boundary calls
  `this.pill.pulse()`. `_setPlayingFlag(false)` calls
  `pill.resetReactive()` (`:134`) so paused pills don't freeze on a
  spike. `pill.resetReactive()` is also called implicitly when the
  `end` event fires.

Why this is honest: SpeechSynthesisUtterance's `onboundary` doesn't give
us audio amplitude — it gives us word events. The pulse pattern reflects
*that* signal: one bar advances per word, with a small fan-out for
visual rhythm. It's not pretending to be an FFT.

### 3. Sentence splitting handles common abbreviations (Craft polish)

Evaluator-flagged in iter-2 review: `splitSentences()` split on every
`.`/`!`/`?`, breaking "Dr. Smith", "e.g.", "U.S." into multiple fake
sentences. Each fake split fires a `sentence-start` event and re-renders
the preview mid-paragraph.

**Fix in `extension/tts/WebSpeechBackend.js:20-79`:**
- Added a small `ABBREV` set of common English abbreviations (Mr, Mrs,
  Dr, Prof, vs, etc, eg, ie, cf, Inc, Ltd, Co, month/day names…).
- Added `endsWithAbbreviation(s)` — examines the last alphabetic token
  before a trailing period and returns true if it's a single letter (an
  initial), in `ABBREV`, or part of a multi-dot acronym pattern like
  "U.S.".
- `splitSentences()` now walks the regex-split segments left-to-right
  and merges any segment whose predecessor ended in a false-positive
  abbreviation period back into the head of the output array.
- Verified with manual test: "Dr. Smith went home. She returned later."
  → 2 sentences (was 3). "Mr. Jones, Mrs. Brown, and Ms. White met.
  They talked." → 2 sentences (was 4). "It is a test. And another." →
  still 2 (no regression on real terminators). "?" and "!" still always
  terminate; the function explicitly skips abbreviation logic for those.

### What was NOT touched (per evaluator's "do not regress")

Per the iter-2 feedback's explicit "Do not touch" section:
1. **Pill rebuild** (5 phosphor bars, amber arc, hover-expand) — only
   *added* `pulse()` and `resetReactive()` methods; the existing 5-bar
   structure, per-bar widths, CSS rest baselines, and amber progress
   arc are untouched. CSS additionally suppresses the looping animation
   only when `[data-kr-reactive="true"]` is set, so the iter-2
   appearance is preserved exactly when JS hasn't taken over.
2. **Mini-map tick treatment** — `ProgressViz.render()` /
   `setCurrent()` / current-tick playhead CSS at
   `extension/player/player.css:145-187` are unchanged. Only the
   tooltip changed.
3. **OKLCH palette + layered shadows in `tokens.css`** — zero edits.
   No new tokens added this iteration. The only token referenced by
   the new caret CSS (`--kr-tooltip-bg`, `--kr-tooltip-border`) was
   added in iter-2 and is reused as-is.

### Kokoro decision: still deferred

Same reasoning as iter 2. Option B (Kokoro) carries hard-fail risk on
Craft and Functionality if any inference path stalls or throws, against
a maximum +0.10 weighted gain. Iter 3 picks the lower-variance
originality lift (audio-reactive pulses) which sits inside the safer
Originality dimension (weight 0.30). Kokoro remains scaffolded in
`extension/tts/worker/kokoro-worker.js` for a future iteration.

## Riskiest spots for the iter-3 evaluator to check

1. **Tooltip in viewport-edge cases.** The default left-of-rail
   placement assumes there's at least ~210px of viewport to the left of
   the player. On a 375px-wide viewport the math falls back to
   right-of-rail with a viewport clamp; this swap of `data-kr-side` is
   the riskiest single behaviour. Expected: at 1440 the tooltip sits to
   the left of the player with a right-pointing caret aimed at the
   tick; at 375 it sits inside the article body with a left-pointing
   caret. If neither caret renders, the per-side `::after` rule isn't
   matching — check that `data-kr-side` is being set before
   `data-kr-open`.
2. **Pill audio reactivity needs an active TTS session.** The pulse
   only fires while audio is playing AND a `word` boundary event is
   received. Some macOS voices fire boundary events sparsely (Samantha
   does, e-Speak doesn't always); on Web Speech engines that don't fire
   `onboundary`, the bars fall back to the iter-2 looping CSS animation
   automatically because `data-kr-reactive` never flips to true.
   Visually identical to iter 2 in that case — graceful degradation.
3. **Tooltip parented outside `.kr-root` loses the `.kr-root` token
   cascade.** Mitigated by re-applying `font-family: var(--kr-font-sans)`
   on `.kr-minimap-preview` directly, and by `tokens.css` defining all
   `--kr-*` variables on `:root` (which IS `documentElement`). The
   light theme variant selector
   (`:root[data-kr-theme="light"]`) still targets it correctly because
   `pickTheme()` writes the data attribute on `documentElement` itself.

## History

| Iteration | Date        | Summary                                                                 | Score | Verdict |
| --------- | ----------- | ----------------------------------------------------------------------- | ----- | ------- |
| 1         | 2026-04-14  | End-to-end MV3 extension, Web Speech TTS.                                | 6.75  | FAIL    |
| 2         | 2026-04-14  | Design + correctness pass: visible mini-map + tooltip, audio-pill, theme, key collisions, race fix. Kokoro deferred to iter 3 (Option B). | 7.425 | FAIL    |
| 3         | 2026-04-14  | Surgical pass: tooltip reparented to documentElement (fixes iter-2 overlap bug) + audio-reactive pill bars driven by SpeechSynthesisUtterance word boundaries (Option A) + abbreviation handling in sentence splitter. | TBD   | TBD     |

## Notes
- Design-focused harness: no planner agent
- Generator must prioritize visual excellence alongside functional correctness
- Hard fails in rubric override weighted totals
