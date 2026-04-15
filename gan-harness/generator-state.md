# Generator State

## Iteration: 2

## Current pass threshold: 7.5
## Max iterations: 10

## Dev server
- N/A — Chrome extension. Load unpacked from `/Users/hugohamynen/downloads/reader2/extension/`
  via `chrome://extensions` with Developer Mode on.
- Shortcut: `Cmd+Shift+K` (macOS) / `Ctrl+Shift+K` (elsewhere).

## Iteration 2 — what changed and why

Iteration 2 is a **design + correctness pass**, not a rewrite. The OKLCH token
system, layered shadow stack, grain, phosphor highlight and serif-preview that
the evaluator told us not to touch are all preserved. Every change below is
traceable to a specific line in `gan-harness/feedback/feedback-001.md` or to
the rubric dimension it lifts.

### Design (rubric dimension that scored worst at 6.5)

**Mini-map signature interaction** — addresses feedback "the mini-map is the
claimed signature and it does not read as one":
- Rail widened from 8px → 16px and pulled out of the player body, with the
  player's left padding bumped to 40px so the rail breathes
  (`extension/styles/tokens.css:78` `--kr-minimap-width`,
  `extension/player/player.css:60-75` `.kr-player`,
  `extension/player/player.css:110-131` `.kr-minimap`).
- Tick base contrast raised from 8% white to a tokenised 18%
  (`extension/styles/tokens.css:79` `--kr-tick-ahead`).
- Current tick now reads as a true playhead: phosphor amber background, a
  left-bleed shadow that reaches into the player body, and a 1.55× × 1.08
  scale combined with a soft halo
  (`extension/player/player.css:149-159`). On hover the playhead grows
  further (`:169-171`) so the scrubbing affordance is felt.
- Hover scrub-preview tooltip — new (`extension/player/ProgressViz.js:36-44,
  120-175`, styles `extension/player/player.css:189-236`,
  tokens `extension/styles/tokens.css:82-84`). On tick hover, a floating
  glass tooltip parented to `.kr-root` (so it can escape the player overflow)
  shows `¶ N · K words` plus the first 14 words of that paragraph in the
  serif typeface used by the live preview. `mouseleave` debounces close by
  80ms so brushing across ticks doesn't flicker.

**Collapsed pill audio-app character** — addresses "the collapsed pill has
no audio-app identity, four wave bars sit invisible":
- Pill rebuilt with five explicit-width waveform bars + a primary
  ("Reading" / "Paused" / "Done") + counter (`¶ N / K`) label pair
  (`extension/player/PillCollapsed.js`). CSS already had nth-child
  per-bar delays for 5 bars; the JS now matches.
- Bars have `width: 3px`, `height: 100%`, an amber-green glow, and an at-rest
  `scaleY(0.45)` so they read as a muted wave even when paused
  (`extension/player/player.css:537-546`). The `kr-bars` keyframe animation
  only runs when `data-kr-playing="true"` (`:548-550`) — driven by
  `Player._setPlayingFlag()` (`extension/player/Player.js:113-124`) so paused
  pills don't pretend to play.
- Bottom amber progress arc on the pill — new pseudo-element driven by
  `--kr-pill-progress` set by `Player._updatePillProgress()`
  (`extension/player/player.css:506-524`,
  `extension/player/Player.js:268-273`). The pill now shows where you are
  in the article without expanding.

**Voice-chip state lopsidedness** — addresses "voice chip permanently in
its amber-ish active state":
- `_renderVoiceChip()` no longer sets `data-kr-active="true"` unconditionally
  (`extension/player/TransportControls.js:103-122`). Instead the chip uses
  `data-kr-voice-active="bella" | "michael"` to drive only the dot color,
  and sits in the resting chip style. The speed chip uses `data-kr-active`
  only when rate ≠ 1× (`:78-90`), so the chip row now reads as "two quiet
  chips, the speed one lights up when you change it".

### Craft (7.5 → push higher by fixing the bugs the evaluator catalogued)

**Space-key collision with focused host buttons** —
`extension/player/Player.js:357-408`. The capture-phase keydown handler now
walks `target.closest("button, [role='button'], a[href], select, summary,
[tabindex]:not([tabindex='-1'])")` when the focus is outside `.kr-root` and
returns early. Inside `.kr-root` Space on our own buttons defers to the
native button activation to avoid double-firing.

**WebSpeech cancel/microtask race** —
`extension/tts/WebSpeechBackend.js`. Added a monotonic `_gen` counter
incremented on every `_playNext()`. `onend`, `onboundary`, and `onerror`
ignore events whose `gen` no longer matches `this._gen`, so a cancelled
utterance whose `onend` fires after `cancel()` cannot double-advance the
cursor. This fixes the evaluator-flagged "skip a paragraph after rate
change / voice swap / jumpTo".

**WebSpeech no-voices silent failure** —
`extension/tts/WebSpeechBackend.js:73-104`. The 600ms safety timeout now
emits an `error` event with a useful message if no voices materialised, so
the player's `.kr-status` row displays "voice error: no system voices
available" instead of appearing then producing nothing.

**Word-highlight indexOf misalignment** —
`extension/player/Player.js:298-326` `_highlightWordAt()`. Replaced the
`indexOf`-with-cursor walk with a strict child-by-child running-offset
walk over the preview's tokenized DOM. Repeated words in the same
paragraph now align correctly.

**Light theme tautology** — addresses "pickTheme() returns 'dark' in every
branch, light tokens are dead":
- `extension/content/content-script.js:101-148`. `pickTheme()` now walks
  `document.body` then `documentElement` for the first non-transparent
  background (most light articles render `rgba(0,0,0,0)` on body but white
  on html), parses the rgb, and returns `"light"` for luminance > 170 and
  `"dark"` otherwise. Falls back to `prefers-color-scheme` if everything
  is transparent. The dark-vs-light tokens are unchanged
  (`extension/styles/tokens.css:87-122`); they finally get applied. Only
  one of the two themes is now selectable in code; both are reachable.

**Stale on-page glow** — addresses "ensure reading glow removes cleanly":
- `Player._wireTts` `end` handler calls `this.highlighter.clear()` before
  setting status (`extension/player/Player.js:225-235`). The Highlighter's
  `setCurrent` already removes the previous element's
  `data-kr-highlight` attribute on each paragraph change
  (`extension/content/highlight-paragraph.js:19-29`), so jumps are clean.

**Hover-to-expand / auto-collapse on idle** — implements the spec line
"collapse to a thin pill when not focused; expand on hover":
- `Player._wireHoverCollapse()` (`extension/player/Player.js:422-475`).
  Pill `mouseenter` → expand after 220ms debounce. `.kr-root` `mouseleave`
  with no focus inside → collapse after 1.8s. Cancelled by `mouseenter`
  back into the player or by focus moving inside it.
  `prefers-reduced-motion` is honoured at the CSS layer.

### Known issues

- Web Speech voice quality varies by OS. On macOS the voice mapping picks
  Samantha/Daniel, which sound human enough; on a stripped Windows install
  the voice list could fall back to David/Zira, in which case "Bella" and
  "Michael" labels are aspirational. Documented in
  `extension/tts/WebSpeechBackend.js:1-11`.
- arXiv `/abs/` pages are short — the mini-map will be one or two ticks,
  which undersells the signature interaction on those pages. Not fixable
  without falling back to `/html/` or building a different surface for
  abstract-only pages; deferred.

## Kokoro decision: Option B (pragmatic) for iteration 2

The evaluator flagged that wiring Kokoro is at most a +1 to Functionality
(weight 0.10), so the weighted upside is about +0.10. The downside of
shipping a half-working Kokoro pipeline is much larger: any inference path
that throws or stalls would invoke the rubric's hard-fail caps on Craft
(inference-on-main-thread, network-call-after-load) and Functionality
(no-audible-speech). With Design + Originality together carrying 0.65 of
the rubric weight, iteration 2 invests entirely in fixing the design
weaknesses and the catalogued correctness bugs. Kokoro is committed to
iteration 3 with the worker scaffold (`extension/tts/worker/kokoro-worker.js`)
already in place.

## Riskiest spots for the iteration-2 evaluator to check

1. **Mini-map readability on a long article.** The widened 16px rail and
   raised tick contrast should make the article shape obvious in a
   screenshot at 1440 — but on a *very* long article (50+ paragraphs) the
   word-count flex weighting compresses each tick to ~4-5px tall, so the
   shape is encoded mostly in horizontal scale-bleed of the current tick
   rather than in vertical density variation. If the evaluator screenshots
   a 5000-word article and the rail still reads as a uniform stripe, that
   is the limit of word-count-as-density on short rails.
2. **Hover-collapse interaction on the evaluator's Playwright run.** The
   pill expands on hover after a 220ms debounce, then auto-collapses 1.8s
   after `mouseleave`. If Playwright's `hover()` doesn't fire a real
   `mouseenter` on the pill, the auto-expand won't trigger and the
   evaluator may judge it as "missing". The behaviour is keyboard-reachable
   too (focus the pill, press Enter), but the spec-quoted phrasing is
   "expand on hover".
3. **Light theme on Wikipedia.** `pickTheme()` reads the host page's body
   then documentElement background. Wikipedia's body is `#fff`, so the
   player should now render in its light variant — this is the *first*
   surface where both theme variants are visible. Light tokens were
   designed but never tested on a real page in iter 1; visual polish
   on the light variant could be uneven.

## What was NOT touched (per evaluator's "do not regress")

- `extension/styles/tokens.css` palette — OKLCH values, semantic split
  (phosphor `--kr-accent` vs amber `--kr-glow`), and the layered
  `--kr-shadow-lift` are unchanged. Iteration 2 only *added* tokens:
  `--kr-minimap-width`, `--kr-tick-ahead`, `--kr-tick-read`,
  `--kr-tooltip-bg`, `--kr-tooltip-border`. The light-theme block now
  ships matching versions of the new tokens so both themes have parity.
- The grain SVG, the serif preview's per-word teleprompter, the radial
  phosphor inner highlight, the breathing eyebrow dot — all preserved.

## History

| Iteration | Date        | Summary                                                                 | Score | Verdict |
| --------- | ----------- | ----------------------------------------------------------------------- | ----- | ------- |
| 1         | 2026-04-14  | End-to-end MV3 extension, Web Speech TTS.                                | 6.75  | FAIL    |
| 2         | 2026-04-14  | Design + correctness pass: visible mini-map + tooltip, audio-pill, theme, key collisions, race fix. Kokoro deferred to iter 3 (Option B). | TBD   | TBD     |

## Notes
- Design-focused harness: no planner agent
- Generator must prioritize visual excellence alongside functional correctness
- Hard fails in rubric override weighted totals
