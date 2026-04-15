# Iteration 2 Evaluation

## Scores

| Dimension      | Score         | Weight | Weighted |
|----------------|---------------|--------|----------|
| Design Quality | 7.5 (+1.0)    | 0.35   | 2.625    |
| Originality    | 7.0 (+0.5)    | 0.30   | 2.100    |
| Craft          | 8.0 (+0.5)    | 0.25   | 2.000    |
| Functionality  | 7.0 (+0.5)    | 0.10   | 0.700    |
|                |               |        | **7.425** |

## Verdict: FAIL (threshold 7.5)

Iteration 2 moved every dimension in the right direction and closed most of the
catalogued iter-1 bugs. The weighted total missed the bar by **0.075** because
the signature mini-map interaction now works at a glance but ships with a
visible tooltip-positioning bug, and the spec's core value prop (Kokoro neural
voice) is still deferred. One more disciplined pass is enough — the gap is
small and concrete.

## Per-dimension notes

### Design Quality — 7.5 (+1.0)

The iter-1 complaint ("the mini-map is the claimed signature and it does not
read as one; the pill has no audio-app character") is largely resolved.

**What improved**
- Mini-map rail widened 8px → 16px, tick base contrast raised from 8%→18%,
  current tick gets a real playhead treatment (amber background,
  1.55×·1.08 scale, left-bleeding shadow into the player body).
  `extension/styles/tokens.css:78-80`, `extension/player/player.css:110-171`.
  In the 1440 crop (`/tmp/kokoro-shots/iter2-player-1440-crop.png`) the article
  shape is now legible at a glance; the iter-1 version in
  `/tmp/kokoro-shots/player-1440.png` read as a pinstripe. This is the biggest
  single visual win of iter 2.
- Collapsed pill rebuilt. Five explicit-width (3px) phosphor bars with at-rest
  `scaleY(0.45)` + per-bar delays, a primary "Reading / Paused / Done" label,
  a "¶ N / K" counter, and an amber progress arc along the bottom driven by
  `--kr-pill-progress`. `extension/player/PillCollapsed.js:30-66`,
  `extension/player/player.css:506-556`.
  Direct comparison: iter 1 pill on a dark bg
  (`/tmp/kokoro-shots/pill-zoom-dark-bg.png`) was a pure text pill with no
  visible bars; iter 2 (`/tmp/kokoro-shots/iter2-pill-zoom-dark-bg.png`) reads
  as an audio pill. This passes the rubric's "collapse-to-pill animation that
  feels physical" example of a memorable invention.
- Voice chip lopsidedness fixed. Speed chip is `data-kr-active="true"` only
  when `rate !== 1` (`extension/player/TransportControls.js:85-89`). Voice
  chip uses a separate `data-kr-voice-active="bella"|"michael"` to drive only
  the dot colour (`:126-127`), dropping `data-kr-active` so the two chips no
  longer fight each other for visual weight. Rendering confirmed in
  `/tmp/kokoro-shots/iter2-player-zoom-dark-bg.png`: the speed chip is
  amber-lit (1.25×), the voice chip sits quiet with an amber dot.
- Light theme now actually reachable and coherent.
  `extension/content/content-script.js:101-118` and
  `:120-142` parse body/documentElement background luminance and apply
  `data-kr-theme="light"` above 170. The light variant tokens are real
  — see `/tmp/kokoro-shots/iter2-player-light-zoom.png`: disciplined
  low-saturation palette, readable hierarchy, mini-map ticks use a darker
  tick-ahead + desaturated read-green + amber current. Both themes feel
  deliberate, which is what the rubric asked for.

**What still falls short**
- Scrub-preview tooltip mis-positions in the standard bottom-right player.
  `ProgressViz._openPreview()` at `extension/player/ProgressViz.js:143-175`
  computes `left = rootRect.right - hostRect.left + 10` where `this.root` is
  the mini-map and `host` is `.kr-root`. That places the tooltip ~38px from
  the left of `.kr-root` — which puts it **inside the player body on top of
  the serif preview**, not to the right of the rail as intended. Evidence:
  `/tmp/kokoro-shots/iter2-tooltip-open.png` shows the serif preview string
  rendered twice (once by `.kr-preview`, once by the tooltip) because the
  tooltip landed on top. `/tmp/kokoro-shots/iter2-tooltip-zoom.png` shows it
  more clearly. The tooltip styling itself (glass, amber border, serif body,
  mono uppercase label) is polished, so the fix is positional only.
- Pill has an amber progress arc, a paragraph counter, and an amber-aware
  primary label — but on a light host page with no `data-kr-theme="light"` on
  the pill itself, the dark-surface pill sits in a muddy low-contrast state
  (`/tmp/kokoro-shots/iter2-pill-light-bg.png`: "Reading" is barely legible
  against the graphite surface + light page halo). When `pickTheme()` runs at
  runtime and tags `documentElement` this resolves, but the visual margin is
  thin and worth a direct read.
- 375px viewport: the player now sits under `width: min(408px, calc(100vw - 32px))`
  with `@media (max-width: 420px)` reducing the left padding. It fits without
  clipping (`/tmp/kokoro-shots/iter2-player-375.png`) but the expanded player
  covers a meaningful block of the article at that width — the spec'd auto-collapse
  behaviour at narrow widths would feel more considered (currently the media
  query only triggers the auto-pill-only layout below 360px).

### Originality — 7.0 (+0.5)

The mini-map-as-article-shape idea from iter 1 is now **executed** rather than
just present. The hover preview tooltip (`¶ N · K words` mono label + first 14
words of the paragraph in serif, with 80ms leave debounce so brushing across
ticks doesn't flicker) is the kind of detail the rubric's 7-8 band rewards —
it's a specific, considered moment of interaction that most extension
authors would skip. `extension/player/ProgressViz.js:120-192`.

The rebuilt pill is a second, separate moment of invention. Audio-app pills in
other products tend to be either a pure label or a decorative spinner; this
one shows *both* a live wave + an article-level progress arc + an in-article
paragraph counter. The primary label cycles between "Reading / Paused / Done"
based on state (`extension/player/Player.js:121-123`), which gives it an
actual identity rather than "a capsule that exists when you collapse".

What prevents 8+: Kokoro is deferred for the second iteration. The single
biggest originality move available from the spec — a waveform that visualises
real Kokoro PCM output as it streams — is still not on the table. The
"reading-progress indicator that doubles as a mini-map" example from the
rubric is now delivered, but the "waveform that visualises the actual Kokoro
output" example is gone. That's a reviewer-memorable idea that Web Speech
cannot emulate, so the ceiling stays around 7.

### Craft — 8.0 (+0.5)

All five iter-1 correctness findings are fixed with traceable code. No
regression in the token system or MV3 plumbing.

**Hard-fail checks (all pass)**
- MV3 structure intact: `extension/manifest.json:1-71` unchanged, only the
  content-script file list gained `PillCollapsed.js` and nothing else.
- No new network fetch/XHR in runtime paths: grep confirms the only match is
  the comment in `extension/tts/worker/kokoro-worker.js`.
- `position: fixed` on `.kr-root` preserved (`extension/player/player.css:13`),
  `all: initial` + `pointer-events: none` wrapper (`:9-19`) preserved.
- `prefers-reduced-motion` still honoured (`extension/player/player.css:701-727`):
  durations collapsed to 1ms, breathing dot + bar animation disabled,
  word-active text-shadow removed. Confirmed against
  `/tmp/kokoro-shots/iter2-player-reduced.png`.

**What improved**
- Space-key collision fixed correctly. `Player._wireKeyboard()` at
  `extension/player/Player.js:357-408`. On non-player focus the handler walks
  `target.closest("button, [role='button'], a[href], select, summary,
  [tabindex]:not([tabindex='-1'])")` and returns early if anything interactive
  is hit. Inside the player, Space on a focused button defers to native
  activation instead of double-firing. This is the exact shape requested in
  iter-1 feedback.
- Web Speech stale-`onend` race closed via monotonic `_gen` counter.
  `extension/tts/WebSpeechBackend.js:47, 154, 170, 183, 193`. `_gen` is
  incremented on every `_playNext()`; `onboundary`, `onend`, `onerror` all
  return early when `gen !== this._gen`. Traced: a cancelled utterance whose
  `onend` fires after a `jumpTo`/`setRate`/`setVoice` now cannot advance the
  cursor a second time.
- `_highlightWordAt` rewritten to iterate child nodes tracking a running
  character offset (`extension/player/Player.js:298-327`), so repeated words
  inside the same paragraph align correctly.
- `pickTheme()` is now a real luminance heuristic
  (`extension/content/content-script.js:101-142`), not a tautology. Walks
  body → documentElement for the first non-transparent background (most
  light articles render `rgba(0,0,0,0)` on body but white on html), Rec.601
  luminance, threshold 170, falls back to `prefers-color-scheme`. The light
  tokens in `extension/styles/tokens.css:88-122` finally get applied.
- WebSpeech no-voices failure now emits a structured `error` event
  (`extension/tts/WebSpeechBackend.js:106-115`) so the player's `.kr-status`
  row surfaces "voice error: no system voices available" rather than
  appearing silent.
- Hover-to-expand / idle-collapse implemented per the spec
  (`extension/player/Player.js:410-469`): 220ms pill enter debounce, 1800ms
  leave-to-collapse with `document.activeElement` guard, `focusin` cancels
  pending collapse. Clean implementation.
- Token system preserved exactly. `tokens.css` diff is purely additive:
  `--kr-minimap-width`, `--kr-tick-ahead`, `--kr-tick-read`,
  `--kr-tooltip-bg`, `--kr-tooltip-border`, plus matching light-theme
  overrides. No hex gradients reintroduced, no shadow stack mutation, no
  semantic palette drift.

**What still falls short**
- Tooltip positioning bug (see Design §). This is a craft issue too — the
  `_openPreview()` positioning math is computed in root-local space but the
  resulting `left` places the tooltip inside the player overflow region,
  which defeats the "parent the tooltip on `.kr-root` so it can escape the
  player" premise.
- `splitSentences()` (`extension/tts/WebSpeechBackend.js:21-27`) treats any
  `.`, `!`, `?`, or `…` as a sentence terminator. Abbreviations like
  "Dr. Smith" or "e.g." cause false splits and an extra `sentence-start`
  event, which re-renders the preview mid-paragraph. Not caught by iter-1
  review; flagged here for iter 3.

### Functionality — 7.0 (+0.5)

All iter-1 features are present; two new UX behaviours added (hover-collapse,
voice-error status). Kokoro still absent.

- Transport controls all functional. Speed chip cycles through
  0.75 → 2 → 0.75 (`extension/player/TransportControls.js:97-103`). Voice
  toggles Bella/Michael (`:105-110`). Skip ±1 paragraph via buttons, Shift+N/P,
  and the mini-map's Home/End (`extension/player/ProgressViz.js:103-118`).
- Paragraph highlight on the host DOM cleans up on `end` event
  (`extension/player/Player.js:230`).
- Light theme triggers correctly on a `#fff` body (tested via
  `/tmp/kokoro-harness/harness-light.html`).
- Deferred: Kokoro neural voice. Same Web Speech fallback as iter 1. The
  rubric caps Functionality at ≤3 only for "no audible speech" or "reads the
  entire page including nav"; neither triggers. But the spec's pitch
  ("Kokoro sounds like a person vs 2008 satnav") is the core value prop and
  it is still missing. Holding Functionality at 7 — one point of credit for
  real UX improvements, but not 8+ until Kokoro lands.

## What improved since iter 1

- Mini-map is visible without zoom at 1440 (was a near-invisible pinstripe).
- Pill reads as an audio pill in a static screenshot (was a plain text capsule).
- Voice chip no longer permanently amber-lit; speed chip lights on non-default rate.
- Light theme is reachable in code and visually coherent.
- Space-key no longer collides with focused host-page buttons.
- Web Speech double-advance race on cancel closed.
- Word highlight walks node offsets exactly; no `indexOf` drift on repeated words.
- No-voices failure now emits a useful error instead of silent dead player.
- Hover-to-expand / idle-collapse implements the spec phrasing.
- Token system preserved exactly as requested — no palette regression.

## What regressed since iter 1

- Tooltip positioning lands the preview on top of the serif preview when the
  player is in its default bottom-right corner. Iter 1 had no tooltip at all,
  so this is a regression only in the sense that the feature that shipped
  has a visible rendering bug — it still moves the overall design score up.

## Weakest dimension

**Design Quality (2.625 of 3.50 possible)** — dominates the weighted total at
0.35 and currently has exactly one visible rendering bug (the tooltip) that
is blocking a clean 8. Originality and Craft are both in the 7-8 band and
moving in the right direction; Functionality is gated on Kokoro which is a
choice, not a bug.

## Specific changes for iteration 3

1. **Fix the mini-map tooltip positioning so it escapes the player body.**
   The current math in `extension/player/ProgressViz.js:156-172` positions the
   tooltip in `.kr-root` space at roughly `minimapRect.right + 10`, which
   lands inside the player for a right-corner player. Two viable fixes:
   - (a) Parent the tooltip on `document.documentElement` instead of
     `.kr-root`, position with `position: fixed` in viewport coordinates,
     and place it to the **left** of the player (the direction that has
     viewport space), not the right. Use `tickRect.left - tooltipWidth - 12`
     or clamp inside viewport.
   - (b) Keep it in `.kr-root` but render the tooltip *above* the rail with
     an arrow/tick pointing down — at 16px rail width the current tick has
     enough vertical real estate that a popover above the hovered tick is
     readable.
   Success: hover a tick in a 1440 screenshot → tooltip renders *outside* the
   player glass, doesn't overlap the serif preview, has a visible pointer
   edge or offset that ties it to the tick.

2. **Ship Kokoro behind a feature flag — or ship the UI moment that makes it
   worth the wait.** Two options, either moves the weighted total past 7.5:
   - (a) Wire a real `kokoro-worker.js` `speak` handler that loads the
     Kokoro-82M ONNX model via `onnxruntime-web` on first activation, runs
     inference in the Web Worker, and streams PCM chunks back. Gate behind
     a `chrome.storage.sync` boolean `kokoroEnabled` so failure modes can
     fall back to Web Speech without a hard-fail. This unlocks the
     originality moment the spec is named after (+1 to Originality, +1 to
     Functionality).
   - (b) If Kokoro is still too risky for iter 3, at minimum add a real
     audio-reactive visualisation that isn't dependent on the backend — e.g.
     drive the pill bar heights from `AnalyserNode` values read off a
     `MediaElementAudioSourceNode` attached to an `<audio>` element produced
     from Web Speech output via the `speechSynthesis` voice → audio blob
     workaround, or drive them from a synthetic envelope derived from word
     boundaries (rising-on-word, decaying-between). Either gives the pill a
     genuinely live signal rather than a synced CSS loop.

3. **Handle sentence splitting for common abbreviations.** `splitSentences()`
   in `extension/tts/WebSpeechBackend.js:21-27` splits on every `.`/`!`/`?`,
   which breaks "Dr. Smith", "e.g.", and "vs." into multiple fake sentences
   — each one fires `sentence-start` and re-renders the preview mid-paragraph.
   Add a short list of abbreviation exceptions or use a regex with a
   negative lookbehind for single-letter / 2-letter + period tokens.

## Do not touch

**The pill rebuild and the mini-map tick treatment.** The 5-bar waveform with
per-bar scaleY baselines + the amber progress arc at the bottom, and the
mini-map rail at 16px with the current-tick playhead (amber + scaleX(1.55) +
left-bleed shadow), are the two strongest visual moves of iter 2. Both land
in a static screenshot on a first look, both resolve specific iter-1
complaints, and both build directly on the untouched token system. Changing
their sizing, colour, or scale treatment would almost certainly regress the
score — iter 3 should leave these alone and spend its visual budget on the
tooltip fix and the Kokoro/audio-reactive moment.

## Screenshots

- `/tmp/kokoro-shots/iter2-player-1440.png` — expanded player on a light
  article at 1440×900. Mini-map now reads as article shape.
- `/tmp/kokoro-shots/iter2-player-1440-crop.png` — player cropped. Close-up
  view of mini-map + controls in context.
- `/tmp/kokoro-shots/iter2-player-1024.png` — 1024 variant, no visual drift.
- `/tmp/kokoro-shots/iter2-player-768.png` — 768 variant.
- `/tmp/kokoro-shots/iter2-player-375.png` — 375. Player fits without
  clipping (vs iter-1 right-edge clip), still covers a noticeable block of
  the article.
- `/tmp/kokoro-shots/iter2-player-zoom-dark-bg.png` — dark-bg zoom. Mini-map
  read/ahead/current ticks clearly distinguishable; speed chip lit at 1.25×,
  voice chip quiet with amber Bella dot.
- `/tmp/kokoro-shots/iter2-pill-zoom-dark-bg.png` — pill on dark bg.
  Direct comparison to iter-1 `/tmp/kokoro-shots/pill-zoom-dark-bg.png`:
  iter 1 was bars-invisible text-only; iter 2 has 5 phosphor bars + label
  pair + amber progress arc.
- `/tmp/kokoro-shots/iter2-pill-1024.png` — pill in corner on a light
  harness page.
- `/tmp/kokoro-shots/iter2-pill-light-bg.png` — same pill against light
  background. Contrast is thin in this edge case.
- `/tmp/kokoro-shots/iter2-player-light.png` — light-theme harness. Player
  renders in its light variant.
- `/tmp/kokoro-shots/iter2-player-light-zoom.png` — light-theme player
  cropped. Coherent visual direction.
- `/tmp/kokoro-shots/iter2-player-reduced.png` — reduced-motion variant.
  Static capture matches normal render (animations collapsed, no motion).
- `/tmp/kokoro-shots/iter2-tooltip-open.png` — tooltip forced open on the
  current tick. **Shows the positioning bug**: tooltip lands inside the
  player body, overlapping the serif preview.
- `/tmp/kokoro-shots/iter2-tooltip-zoom.png` — zoomed view of the tooltip
  bug.
