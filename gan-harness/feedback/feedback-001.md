# Iteration 1 Evaluation

## Scores
| Dimension      | Score | Weight | Weighted |
|----------------|-------|--------|----------|
| Design Quality | 6.5   | 0.35   | 2.275    |
| Originality    | 6.5   | 0.30   | 1.950    |
| Craft          | 7.5   | 0.25   | 1.875    |
| Functionality  | 6.5   | 0.10   | 0.650    |
|                |       |        | **6.75** |

## Verdict: FAIL (threshold 7.5)

## Per-dimension notes

### Design Quality — 6.5

The palette, typography system, and layered shadow stack are clearly considered, and
the player is visibly above a "shadcn + Tailwind" baseline. But the signature
interaction — the paragraph mini-map — is so visually subtle that at normal viewing
distance it reads as a decorative pinstripe rather than a scrubber, and the pill
state has no distinct audio-app character.

**What works**
- OKLCH palette with an intentional phosphor/amber semantic split
  (`styles/tokens.css:21-25`) — accents are used semantically (phosphor = UI,
  amber = "currently reading"), which is the rubric asking for color used
  semantically rather than decoratively.
- Shadow stack is real and layered (`styles/tokens.css:56-64`): inner 1px highlight,
  inner ring, two offset drop shadows. This is the kind of detail that separates
  "designed" from "Tailwind default".
- Phosphor inner highlight via radial gradient + blur (`player/player.css:89-102`)
  adds genuine depth rather than flat Material.
- Grain via feTurbulence + mix-blend overlay (`styles/grain.svg:3`,
  `player/player.css:76-87`) is the right technical approach for texture.
- Serif preview with per-word teleprompter highlight (`player/player.css:210-238`)
  is a nice, legible moment — the active word uses an amber `text-shadow` rather
  than a block highlight.
- Typography pairing is deliberate: serif preview, sans controls, mono labels
  (`styles/tokens.css:28-30`).
- `position: fixed` on `.kr-root` plus `pointer-events: none` with `auto` on
  children (`player/player.css:13-18`, `:61`) — no host layout shift.
- On-page paragraph glow uses box-shadow stripe + amber tint rather than `<mark>`
  yellow (`player/player.css:500-509`). This passes the hard-fail.

**What falls short**
- The mini-map is the claimed signature and it does not read as one. The ticks are
  2px min-height × 8px wide rail with `--kr-surface-edge` = 8% white alpha
  (`player/player.css:111-132`, `styles/tokens.css:14`). In the rendered
  screenshot at 1440 the rail is nearly invisible on the graphite surface, and the
  amber current tick — supposedly the anchor of the interaction — only widens to
  `scaleX(2.2)` on an 8px rail. That's a 17px wide amber pip, still smaller than
  most of the typography. If the signature move is glanceable article shape, the
  rail needs to be at least ~14–16px wide, the tick contrast needs to come up, and
  the current tick needs more than a 2.2× scale (try background + box-shadow + a
  left-edge bleed into the player body).
  Screenshot evidence: `/tmp/kokoro-shots/player-zoom-dark-bg.png`,
  `/tmp/kokoro-shots/player-1440.png`.
- The collapsed pill has no audio-app identity. At rest the four wave bars sit at
  `scaleY(0.3)` with no width rule on the span children (`player/player.css:421-427`)
  — in the screenshot they're invisible, so the pill reads as a text label
  "P 5 / 24" in a capsule. Spec explicitly calls out "animated four-bar equaliser
  on the collapsed pill" and it is not selling that.
  Screenshot evidence: `/tmp/kokoro-shots/pill-zoom-dark-bg.png`.
- The expanded player is cramped. At `min-height: 132px` × `width: 384px`
  (`player/player.css:60-74`) the controls row has 8 hit targets packed into
  ~340px after the mini-map rail. Add breathing room or stack the voice/speed
  chips onto their own row so the primary transport can be larger.
- `_renderVoiceChip()` unconditionally sets
  `voiceChip.dataset.krActive = "true"` (`player/TransportControls.js:110`), so the
  `.kr-chip[data-kr-active=true]` rule (`player/player.css:358-362`) keeps the
  voice chip permanently in its amber-ish active state while the speed chip sits
  inactive. That removes the visual contrast between "toggled" vs "default" and
  makes the chip row feel lopsided.
- Light theme tokens are written (`styles/tokens.css:78-106`) but never applied —
  `pickTheme()` in `content/content-script.js:108-115` returns `"dark"` in every
  branch (the ternary has identical outcomes, effectively dead code). The rubric
  asks for dark AND light both feeling deliberate; only one exists.
- Spec says "collapse to a thin pill when not focused; expand on hover". The
  collapse is only on click — there is no hover-expand from the pill or
  auto-collapse on blur.
- Fixed 384px width with no responsive fallback (`player/player.css:63`). On narrow
  viewports (e.g. Chrome with side DevTools open, ~375px) the player clips.
  Screenshot evidence: `/tmp/kokoro-shots/player-375.png` shows the right edge
  clipped.
- No hover/focus/active states on the mini-map *ticks* — only the rail container
  has a focus ring (`player/player.css:158-161`). Individual ticks don't show a
  pointer, don't preview on hover, don't show a tooltip beyond the native
  `title`. For a scrubber this is thin.

**Screenshots taken**
- `/tmp/kokoro-shots/player-1440.png` — player in context on a light article page
- `/tmp/kokoro-shots/player-1024.png`
- `/tmp/kokoro-shots/player-768.png`
- `/tmp/kokoro-shots/player-375.png` — clips the right edge
- `/tmp/kokoro-shots/player-zoom-dark-bg.png` — player on dark bg, mini-map detail
- `/tmp/kokoro-shots/pill-zoom-dark-bg.png` — pill on dark bg (waveform invisible at rest)
- `/tmp/kokoro-shots/popup-1.png` — popup
- `/tmp/kokoro-shots/player-reduced.png` — reduced-motion variant

### Originality — 6.5

The paragraph mini-map sized by word count is the most inventive idea here
(`player/ProgressViz.js:36-55`). Splitting progress into per-paragraph ticks,
weighting by word count so the "shape" of the article is visible, and making it
clickable for scrub is genuinely a nicer move than a flat progress bar. That is
reviewer-memorable in concept.

In execution it's a progress bar with tick marks, not a mini-map. There's:
- no hover scrub-preview (hovering a tick could show the first line of that paragraph)
- no section awareness (H2/H3 breaks could become thicker ticks)
- no density cue other than height (the rail is too narrow to see height variation
  at 2–4px deltas)
- no indication of where images/code blocks sit

The per-word teleprompter highlight is nice but audiobook-industry standard.
The pill, the transport row, the popup — all competent but expected.

Deferring Kokoro removes the option to make the originality move of the spec — an
actual waveform visualisation of the Kokoro PCM output, streaming a visible wave
as the voice generates. That would have been a 9-territory moment. With Web
Speech you can't, and the UI doesn't try to replace that with anything equivalent.

### Craft — 7.5

MV3 plumbing is clean and the layering is right. Hard-fail checks pass.

**Hard-fail checks (rubric caps)**
- No inference on main thread: N/A in iter 1 because Kokoro isn't active. No cap.
- No runtime network calls after load: verified via `Grep` for `fetch\(` and
  `XMLHttpRequest` — only match is a comment in
  `extension/tts/worker/kokoro-worker.js:6`. Confirmed no runtime calls. Pass.
- MV3 structure correct: `manifest.json:1-71` valid, non-persistent service worker
  (`background/service-worker.js:1-51`), content scripts registered, commands
  registered, `web_accessible_resources` scoped correctly. Pass.
- Three test articles: traced extraction logic below — no throws expected, but
  arXiv `/abs/` is weak. Not a hard fail.

**What works**
- Feature-folder file organisation matches the project's own web coding rules.
- Swappable backend contract is clean (`tts/TtsBackend.js:27-73`) — event emitter
  interface with documented event payloads. WebSpeech and Kokoro conform.
- Web Speech keep-alive hack is implemented correctly
  (`tts/WebSpeechBackend.js:63-70`), with guards for stopped/paused so it doesn't
  tick when the user pauses.
- Keyboard support is real: Space, Shift+N, Shift+P, Esc at
  `player/Player.js:308-328`; mini-map arrow keys + Home/End at
  `player/ProgressViz.js:75-90`. Focus rings visible at
  `player/player.css:286-290`, `:351-356`, `:158-161`.
- `prefers-reduced-motion` collapses durations to 1ms and disables infinite
  animations (`player/player.css:519-544`). Good.
- Non-persistent service worker with `chrome.scripting.executeScript` fallback
  (`background/service-worker.js:15-50`) — handles the "not yet injected on a tab
  at install time" case correctly.
- `all: initial` + universal reset inside the host container
  (`player/player.css:9-33`) is a reasonable iso strategy for iteration 1. Shadow
  DOM would be stricter; the Generator's self-assessment names this as a risk.
- DOM-reference preservation in the extractor (`lib/readability.js:52-58`,
  `content/extract-article.js:22-27`) — paragraphs carry a live `el` reference so
  the Highlighter glows without re-querying. Small but careful.

**What falls short**
- `pickTheme()` in `content/content-script.js:108-115` has a tautological ternary
  (`luminance > 170 ? "dark" : "dark"`) — the light tokens exist but are
  structurally unreachable. Dead logic.
- Voice chip `data-kr-active="true"` is unconditionally set
  (`player/TransportControls.js:110`). If the intent is "always active" remove the
  attribute and drop the rule. If the intent is toggled state, set it only on one
  side.
- `WebSpeechBackend._loadVoices()` resolves with a 600ms timeout whether or not
  voices loaded (`tts/WebSpeechBackend.js:94-95`). On systems with no voices the
  player will appear and nothing will play. At minimum emit an `error` event with
  a useful message so the player can show the `.kr-status` "voice error" row that
  already exists (`player/Player.js:286-300`).
- `WebSpeechBackend.jumpTo()` and `setRate()` cancel + microtask-restart the
  utterance (`tts/WebSpeechBackend.js:200-218`). Chromium's `cancel()` is async;
  restarting in a microtask can race with the `onend` of the cancelled utterance
  firing, which will mark the old item "done" and advance the cursor a second
  time. Use a generation counter or ignore `onend` for a cancelled utterance.
- `Player._highlightWordAt` (`player/Player.js:259-278`) uses `indexOf` with a
  `pos` cursor to map char-offsets to word spans. If a paragraph contains the same
  word twice and the earlier occurrence is shorter than the cursor's expected
  advance, the lookup can mis-align. Robust: iterate the span list tracking a
  running char offset exactly, don't `indexOf`.
- Kokoro worker scaffold (`tts/worker/kokoro-worker.js`) is 22 lines. The
  generator-state.md claim that the "message protocol and message shapes are
  pinned" is overstating — the worker handles only `ping` and returns `error` for
  anything else. There's no typed contract, no schema, no `speak` handler shape
  defined even as a TODO with fields. Iteration 2 will effectively rewrite this
  file.
- Width fixed 384px (`player/player.css:63`) breaks in narrow viewports. Use
  `width: min(384px, calc(100vw - 48px))`.

**Accessibility**
- Mini-map is `role="slider"` with min/max/now (`player/ProgressViz.js:20-25`).
  Good.
- `aria-live="polite"` on preview (`player/Player.js:146`). Good.
- Every button has `aria-label` + `title` (`player/TransportControls.js:120-121`).
  Good.
- Not tested: focus order when Tab-cycling through buttons, since the
  keydown listener captures at `document.addEventListener("keydown", onKey, true)`
  (`player/Player.js:327`) — with capture, the Space handler will also fire when
  focus is on a host page button. The `inForm` guard (`player/Player.js:312`)
  checks INPUT/TEXTAREA/contentEditable only, not `role="button"` or `<button>`.
  So pressing Space on a focused host-page button will trigger both play/pause
  AND the host button. That's a real bug for any page where the player is open
  and the user tabs into host UI.

### Functionality — 6.5

**Extraction walk-through**

- **Substack** (`guzey.com/how-to-read`): `readability.js:80` targets
  `.available_content`; Guzey is a self-hosted site so that selector may not hit,
  but fallback via the scorer on `<article>` / `<main>` should. The
  `NEGATIVE_CLASS_RE` at `:26` strips newsletter/subscribe blocks. Likely works
  well.

- **Wikipedia** (`en.wikipedia.org/wiki/Fermi_paradox`): `readability.js:79`
  targets `.mw-parser-output`, which scores high (lots of `<p>`, POSITIVE class
  regex hits `content`). Infoboxes are `<table>` and only OK_TAGS
  (`readability.js:29`) are walked — infobox rows excluded. But the References
  section is `<ol class="references">`: `<li>` nodes will be walked, passed
  through `isListlikeNav()` (`readability.js:221-233`) — reference items are often
  short and link-heavy, so the list may be rejected (good). Borderline: a long
  `<p>` inside an `<ol>` will pass. Expected outcome: body reads well, References
  mostly skipped, a stray citation `<li>` might sneak in.

- **arXiv abstract** (`arxiv.org/abs/1706.03762`): `.ltx_page_main`
  (`readability.js:80`) is only for the HTML5 rendering at `/html/`. The `/abs/`
  page has no such container. Fallback: `<main>` exists on arXiv abstract pages
  and contains `<blockquote class="abstract mathjax">` + "Submission history" +
  "Bibliographic Tools" + side nav. The scorer will likely pick `<main>` and
  walk blockquotes — but `BLOCKQUOTE` is in OK_TAGS, so the abstract text will
  be captured. However the "Submission history" section is a series of `<div>`s,
  which are SKIPPED (not in OK_TAGS) — good. The "Comments", "Subjects", "Cite
  as" rows are `<td>`s inside a table — skipped. So functionally the abstract
  should read OK. The Generator's self-assessment slightly over-worries; the real
  risk is that arXiv abstract pages are very short (one paragraph) and the
  mini-map will be a single tick, which undersells the signature interaction.

- **Boilerplate sentinels** (`readability.js:236`): regex catches "share this",
  "subscribe", "related articles", "read more", "advertisement", "comments (". 
  Fine. Will not catch "Image credit:", "Photo:", "via Bloomberg", etc — minor.

**Transport + keyboard**
- All controls present (`player/TransportControls.js:62-68`).
- Speed cycles 0.75 → 2 via chip click (`:88-94`).
- Voice toggles Bella/Michael via chip click (`:96-101`).
- Keyboard: Space / Shift+N / Shift+P / Esc wired (`player/Player.js:308-328`).
- The Space handler will conflict with focused host-page `<button>` (noted in
  Craft).

**Voice quality**
- Web Speech backend on macOS: voice matching is keyword-based
  (`tts/WebSpeechBackend.js:80-87`). On a macOS machine with Samantha/Daniel, the
  matching picks reasonable voices. On a Windows machine with David/Zira, the
  regex hits "Mark"/"George" or falls back to `female`/`male` substring or the
  first voice. Works, but "Bella" and "Michael" labels in the UI mislead the
  user — the voice they hear is not Bella.

**Kokoro**
- Not wired. `tts/KokoroBackend.js:43` throws on init(), content-script falls
  back transparently. The core originality and "why this matters" pitch of the
  spec ("Kokoro sounds like a person vs 2008 satnav") is entirely deferred. The
  rubric only caps Functionality at ≤3 for "no audible speech" or "reads the
  entire page including nav". Neither triggers, but losing the neural voice
  directly hits both Originality (no waveform to visualise) and Functionality.
  The deferral is the single biggest contributor to Functionality sitting at 6.5
  rather than 8+.

**Popup**
- Settings popup persists voice + speed to `chrome.storage.sync`
  (`popup/popup.js:28-40`). Does not persist back to an open player — changes
  take effect on next open. Fine for iter 1.

## Feedback to Generator for iteration 2

### Weakest dimension

**Design Quality (2.275 of 3.50 possible) — primarily because the signature
interaction (the paragraph mini-map) does not visually dominate the player, and
the pill has no audio-app character.** You named the mini-map as your anchor; the
current rendering makes it vanish. The rubric weights Design at 0.35, and Design
+ Originality together are 0.65 of the total — investing here is where the
weighted total moves fastest.

### Specific changes for iteration 2

1. **Make the mini-map the thing the eye lands on.**
   Widen the rail from 8px to 14–16px, raise tick default background from
   `--kr-surface-edge` (8% white) to ~14–18% so the shape is visible before any
   state highlight. Make the current tick much more present: use `background: var(--kr-glow)` plus a left-bleed box-shadow that extends
   *into* the player body, and a subtle 1–2px vertical extension (via
   `transform: scaleY(1.08)` + scaleX) so it feels like it's reaching. Add a
   hover preview: on tick hover, show a floating mini-tooltip above the rail
   with the first 8–10 words of that paragraph and the `¶ N` label.
   Files: `extension/player/player.css:111-156`,
   `extension/player/ProgressViz.js:46-55` (add tooltip element +
   mouseenter/leave).
   Success: in a screenshot of the expanded player, the mini-map is immediately
   readable as "the article's shape" rather than a pinstripe — and hovering any
   tick surfaces that paragraph's opening without clicking.

2. **Give the collapsed pill an actual audio signature.**
   Fix the waveform: give each `.kr-pill-wave span` an explicit `width: 2px`,
   raise `scaleY` baseline so at rest (paused state) the bars read as a muted
   wave, and add a third visual layer — a soft amber ring or ticking underline
   that shows paragraph progress within the pill itself (a thin amber arc
   along the bottom that fills as you advance). Also wire hover-to-expand
   (spec-required): `mouseenter` on the pill → `setCollapsed(false)` after a
   200–300ms hover delay; `mouseleave` on the expanded player after 1.5s of no
   focus/hover → recollapse, respecting `prefers-reduced-motion`.
   Files: `extension/player/player.css:378-432`,
   `extension/player/PillCollapsed.js:1-35`, `extension/player/Player.js:99-103`.
   Success: the pill reads as an audio pill even in a static screenshot, and
   hovering expands it; moving the cursor away collapses it.

3. **Fix the Space-handler + host-page collision, fix voice chip state, and
   ship the light theme.**
   - Change the Space guard at `extension/player/Player.js:308-328` to include
     `target.closest("button, [role='button'], a, select")` so Space on a
     focused host-page button doesn't play/pause the reader.
   - Fix `voiceChip.dataset.krActive` in
     `extension/player/TransportControls.js:110` so only the currently-selected
     voice renders the highlighted style, or drop the attribute entirely and
     restyle.
   - Either wire the light theme (pick by host-page luminance in
     `extension/content/content-script.js:108-115` — the function is already
     structured for it, just fix the ternary; threshold 170 is reasonable), or
     remove the unused `--kr-theme=light` tokens to reduce cognitive noise.
   Success: pressing Space on a focused host-page button doesn't also toggle
   the player; the voice chip visually distinguishes its two states; light
   theme triggers on a light Wikipedia background (or is gone).

### Do not touch

**The design-token system and shadow stack in `extension/styles/tokens.css`.**
The OKLCH palette with phosphor/amber semantic split and the layered
`--kr-shadow-lift` (inset highlight + ring + two drop shadows) are the
strongest craft move in the iteration and everything else is scaffolded on top
of them. If iteration 2 regresses the token system — reintroduces hex
gradients, drops the inset highlights, changes the semantic meaning of
`--kr-accent` vs `--kr-glow` — the design score will fall even as you fix the
issues above. Build on these tokens; don't rewrite them.
