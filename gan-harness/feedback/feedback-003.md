# Iteration 3 Evaluation

## Scores

| Dimension      | Score         | Δ vs iter-2 | Weight | Weighted |
|----------------|---------------|-------------|--------|----------|
| Design Quality | 8.0           | +0.5        | 0.35   | 2.800    |
| Originality    | 7.5           | +0.5        | 0.30   | 2.250    |
| Craft          | 8.2           | +0.2        | 0.25   | 2.050    |
| Functionality  | 7.0           |  0.0        | 0.10   | 0.700    |
|                |               |             |        | **7.800** |

## Verdict: PASS (threshold 7.5, +0.300 over)

Iteration 3 is what a surgical pass is supposed to look like: three named
fixes, one behind a correct "do-not-touch" contract, zero scope creep, zero
regressions in the areas iter-2 called protected. The tooltip blocker is gone,
the audio-reactive pill is real (not a reskin), and the abbreviation handling
is tight enough that the evaluator's manual traces cannot break it on common
English cases. The Kokoro deferral is a deliberate risk trade and the rubric
does not punish it into a fail at this gate.

## Per-dimension notes

### Design Quality — 8.0 (+0.5)

The iter-2 blocker — tooltip landing on top of the serif preview — is cleanly
resolved. Evidence:

- Tooltip at 1440px viewport (`/tmp/kokoro-shots/iter3-tooltip-open.png`,
  `iter3-tooltip-zoom.png`): tooltip now sits to the LEFT of the player,
  fully outside the glass panel, with a right-pointing caret aimed at the
  current tick. The in-player serif preview ("A reader in 1850 faced real
  constraints: lamplight, the cost of books, the slowness of the post.") is
  NOT overlapped. Direct comparison to iter-2
  (`/tmp/kokoro-shots/iter2-tooltip-open.png`, where the serif string was
  rendered twice) confirms the positional bug is gone.
- Playwright harness logged `tooltip side @1440 = left` and
  `tooltip side @375 = right`, confirming the `data-kr-side` swap fires on
  viewport width. Both `::after` rules exist in
  `extension/player/player.css:237` (left caret on tooltip right edge) and
  `:253` (right caret on tooltip left edge).
- The positioning math (`extension/player/ProgressViz.js:151-216`) is
  computed in viewport coordinates with `position: fixed` on a tooltip
  parented on `document.documentElement`. That structurally forecloses
  the iter-2 overflow-clip class of bug; it isn't just a different number,
  it's a different containing block.
- Caret tracks the hovered tick via `--kr-tooltip-caret-y` set per-open
  (`ProgressViz.js:209-215`), clamped so it never escapes the tooltip body.
  Legit detail.
- Measurement via `visibility: hidden` (`player.css:218`) is the correct
  trick: the tooltip contributes to layout so `getBoundingClientRect()`
  returns real width/height on first open, without a visible flicker.
- Token system is untouched (`git diff 1c95aa0 ceb96c4 -- extension/styles/tokens.css`
  returns empty). Pill rebuild and mini-map tick treatment are unchanged.
  The do-not-touch contract was honoured.

Light theme variant still renders cleanly
(`/tmp/kokoro-shots/iter3-player-light.png`) — tooltip tokens
`--kr-tooltip-bg`/`--kr-tooltip-border` defined on `:root[data-kr-theme="light"]`
still apply because the parent element IS `:root`.

**What prevents 9+**: a tooltip fix is not a new design moment — it removes
a blocker rather than adding a memorable move. To push Design into the 9s you
would need a second signature interaction beyond the mini-map, or a visual
polish pass on something like the transport row's chip treatment.

**Minor caveat (not score-changing)**: at 375px the fallback right-of-rail
placement (`/tmp/kokoro-shots/iter3-tooltip-375.png`) overlaps the
in-player preview because there's no horizontal room to escape the player
body. This is the *expected* fallback per the generator's spec, and only
triggers on hover, which is a non-primary interaction at that width. Noting
for record rather than deducting.

### Originality — 7.5 (+0.5)

Option A (audio-reactive pulses driven by `SpeechSynthesisUtterance.onboundary`)
is a legitimate originality lift, not a reskin of the iter-2 CSS loop.

- Signal source traced end-to-end:
  `WebSpeechBackend.js:221` (`u.onboundary`) → emits `word` event →
  `Player.js:223` `word` handler → `this.pill?.pulse?.()` at line 239.
  Every real TTS word boundary spikes a bar.
- `PillCollapsed.pulse()` (`PillCollapsed.js:105-133`) advances a round-robin
  cursor across 5 bars, spiking the primary at amplitude 1.0 and its two
  neighbours at 0.78 (only if their decayed amplitude is currently lower,
  so a quieter fan-out can't clobber a louder earlier spike). Ease-out
  cubic decay over 140ms on a single rAF loop (`_tick` at line 162-183).
  This is what honest audio-reactivity looks like when the backend doesn't
  give you amplitude — you reflect the cadence signal you actually have.
- CSS hand-off is clean: `player.css:611-613` suppresses the looping
  `kr-bars` keyframe animation when `[data-kr-reactive="true"]`, so JS and
  CSS never fight over the same `transform` property.
  `PillCollapsed.resetReactive()` (`:139-148`) releases JS control on
  pause/end, letting the CSS baseline take over again. No stale transforms,
  no frozen spikes.
- `prefers-reduced-motion` correctly short-circuits pulse entirely
  (`PillCollapsed.js:106`), checked once at construction via
  `matchesReducedMotion()`. Bars stay at the CSS rest baselines.
- Generator is up-front that this is NOT sample-level amplitude — it's
  per-word pulses. That honesty is the right posture and the rubric rewards
  it: "a way to push on the problem".

**What prevents 8+**: the pulse signal is not visible in a static screenshot,
so it can only be graded by reading the code and the wiring. The
rubric's 9-10 band rewards a "reviewer would remember" move; a Kokoro
waveform visualisation would be that move, and it's still not on the table.
Audio-reactive per-word pulses is a solid 7-8 band move: specific, considered,
wired correctly end-to-end.

### Craft — 8.2 (+0.2)

All iter-2 craft wins preserved. Three new correct pieces land:

- Tooltip measurement-before-position is the right shape: tooltip is
  visibility-hidden (measurable) at rest, switched to
  `visibility: visible` via `[data-kr-open="true"]` with a
  `visibility 0s linear var(--kr-dur-fast)` on the closing transition so
  it doesn't disappear mid-fade.
- `Player.destroy()` now explicitly removes the tooltip since it's parented
  outside `.kr-root` (`Player.js:91`). Cleanup is correct — no orphan nodes
  after close.
- `splitSentences()` abbreviation logic (`WebSpeechBackend.js:33-79`) walks
  the regex-split segments left-to-right and merges when the preceding
  segment ends in a false-positive period. Traced cases that work:
  - `"Dr. Smith went home. She returned later."` → 2 (ABBREV hit on "dr")
  - `"It is a test. And another."` → 2 (no abbrev, unchanged)
  - `"Hello, i.e., a point. Then done."` → 2 (i→single-letter,
    e→single-letter; merges hold)
  - `"U.S. went home."` → 1 (U single-letter → merge, then S single-letter
    + multi-dot pattern → merge)
  - `"What? Why!"` → 2 (explicit skip at line 65: `!` and `?` never match
    abbreviation)
- Generation counter lifecycle intact: `_gen++` still runs on every
  `_playNext()`, and pulse wiring doesn't introduce a new race because
  `pulse()` is fired inline from the `word` event handler — which already
  guards on `gen !== this._gen`.

**Hard-fail checks — all pass:**
- MV3 structure intact: `manifest.json` has zero diff iter-2 → iter-3.
- No new network fetch/XHR/dynamic import in runtime paths: grep confirms
  no matches anywhere under `extension/`.
- `position: fixed` on the tooltip does not introduce host layout shift —
  the tooltip is on `document.documentElement` with `pointer-events: none`
  and only becomes visible while hovered.
- `prefers-reduced-motion` respected (Player.css :701+ still collapses
  durations to 1ms; `PillCollapsed.pulse()` no-ops under reduce).

**What prevents 9+**: the `_reduced` snapshot in `PillCollapsed` constructor
is computed once and won't react if a user toggles the OS reduced-motion
preference mid-session. This is typical library behaviour and not worth
fixing now, but it's the one non-airtight spot I found. Also: the tooltip
at 375px doesn't have a "no room to show on either side" branch — it just
falls back to right-of-rail and clamps. A third branch that suppresses the
tooltip when both sides would overlap the preview would be the polish move,
but not required.

### Functionality — 7.0 (0.0)

Per the evaluator brief: Kokoro is still deferred by design, so Functionality
holds at 7.0 rather than being penalised further. Nothing in Web Speech
regressed. The abbreviation fix is a functional polish (fewer mid-paragraph
preview re-renders on articles containing "Dr.", "e.g.", initials), and the
audio-reactive pill is a visible signal that "real speech is happening"
which subtly improves the functional feel of the product. But the core value
prop ("Kokoro sounds like a person vs 2008 satnav") is still not shipped,
so a Functionality ceiling ~7 is appropriate.

## What improved since iter-2

- Tooltip positioning is now structurally correct (parented on
  `documentElement`, `position: fixed` viewport coords, per-side caret,
  viewport clamping). The iter-2 "tooltip landing on top of the serif
  preview" bug is gone.
- Pill bars now twitch with real TTS word-boundary events, not a CSS loop.
- Sentence splitter no longer splits on common abbreviations, so long
  articles with "Dr.", "Mrs.", "e.g.", "U.S." no longer trigger spurious
  `sentence-start` events mid-paragraph.
- `Player.destroy()` correctly cleans up the reparented tooltip.

## What regressed since iter-2

Nothing material. At 375px the hover tooltip overlaps the in-player preview
in its right-of-rail fallback placement, but that's the expected narrow-
viewport fallback per the generator's implementation plan — and at 375 hover
is a non-primary interaction in the first place. Not a regression in the
strict sense because iter-2 had the same overlap problem at all widths.

## Screenshots

- `/tmp/kokoro-shots/iter3-tooltip-open.png` — tooltip at 1440, left-of-rail,
  right-pointing caret, no overlap with serif preview. THE KEY PROOF.
- `/tmp/kokoro-shots/iter3-tooltip-zoom.png` — cropped zoom on the
  tooltip+player region at 1440. Clean separation between tooltip glass
  and player glass.
- `/tmp/kokoro-shots/iter3-tooltip-375.png` — tooltip fallback at 375,
  right-of-rail with left-pointing caret. Sits over the in-player preview
  because there's no horizontal room; expected narrow-viewport fallback.
- `/tmp/kokoro-shots/iter3-player-1440.png` — expanded player in context
  on a light article at 1440.
- `/tmp/kokoro-shots/iter3-player-375.png` — 375 viewport, no clipping.
- `/tmp/kokoro-shots/iter3-player-zoom-dark-bg.png` — dark-bg zoom of
  the player. Mini-map + controls unchanged from iter-2.
- `/tmp/kokoro-shots/iter3-pill-zoom-dark-bg.png` — dark-bg zoom of the
  pill. Bars, amber arc, labels preserved from iter-2.
- `/tmp/kokoro-shots/iter3-player-reduced.png` — reduced-motion variant,
  animations suppressed, bars static.
- `/tmp/kokoro-shots/iter3-player-light.png` — light-theme variant
  rendering. Tooltip tokens still resolve correctly via
  `:root[data-kr-theme="light"]`.
- `/tmp/kokoro-shots/iter3-pill-1024.png` — pill in its harness.

## Recommendation on iteration 4

The project has passed its gate. The user now decides whether to stop here or
pursue iter-4 for Kokoro. Honest read:

- **Stop at iter-3**: Weighted total 7.80 is a comfortable pass with a real
  design win and a correct craft pass. The spec's visual/interaction bar is
  met; the extension looks and behaves like a product, not a tutorial. The
  only thing still missing is the neural voice, which the spec frames as the
  "why this matters" but which the rubric scores under Functionality (weight
  0.10).
- **Pursue iter-4 (Kokoro)**: The ceiling is high if it lands (+1.5 on
  Originality would become available via a real Kokoro PCM waveform in the
  pill instead of per-word pulses; +1-2 on Functionality). The floor is
  scary: onnxruntime-web + 82M model is the class of feature that hits
  Craft hard-fail caps if inference stalls, WebAssembly loading is janky,
  or fallback isn't bulletproof. A Kokoro iteration needs to gate behind a
  `chrome.storage.sync.kokoroEnabled` flag with a clean fallback to the
  current Web Speech path on any failure mode.

If pursued, iter-4's specific targets should be (1) streaming PCM synthesis
in the Web Worker, (2) the pill's bars driven by an `AnalyserNode` hooked
to the streamed audio element (replacing the word-boundary pulses when
Kokoro is active), (3) an expanded-player waveform preview of the currently
speaking sentence. That trio would plausibly land Design 8.5, Originality
9.0, Craft 8.0, Functionality 9.0 → 8.55 weighted. Worth the risk if the
user wants the product to actually be "the thing the spec is named after"
rather than a design-polished Web Speech shell.

My recommendation: ship iter-3 as the passing gate, and treat iter-4 as a
separate, explicitly-scoped product milestone rather than a harness iteration.
The GAN gate has served its purpose.
