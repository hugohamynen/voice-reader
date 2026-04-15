# Evaluation Rubric — Kokoro Reader

Weighted scoring. Each section gets 0–10. Weighted sum must meet `--pass-threshold` to ship.

## Design Quality (weight: 0.35)

Does the player look like something from a product team that cares about audio apps? Or does it look like a developer tutorial?

- **10** — Distinctive visual identity. Glass/grain/depth is real, not stuck-on. Typography has character. Micro-interactions feel weighted and intentional. The on-page paragraph highlight is elegant, not garish. Dark and light variants both feel deliberate. Would not look out of place next to Overcast or Airr.
- **7–8** — Clearly above template. Intentional color, spacing, and motion choices. A few details feel off but the overall impression is strong.
- **4–6** — Functional but generic. Default shadcn/Tailwind vibe. No real point of view.
- **0–3** — HTML5 audio bar aesthetic. No hierarchy, no craft, no atmosphere.

Hard fails (cap at 5):
- Uses default browser `<audio>` controls
- Flat gray rectangle with no layering
- Highlighted paragraph uses default `<mark>` yellow
- Looks like every other extension popup

## Originality (weight: 0.30)

Does the solution push on the problem in interesting ways? Or is it a paint-by-numbers Readability + TTS clone?

- **10** — At least one genuinely inventive element. Examples: a waveform that visualizes the actual Kokoro output, a reading-progress indicator that doubles as a mini-map of the article, a collapse-to-pill animation that feels physical, a way to "scrub" through paragraphs by dragging. Something a reviewer would remember.
- **7–8** — Solid interaction design with one or two moments of invention. Composition breaks out of the standard player-bar-at-the-bottom trope.
- **4–6** — Competent but expected. Player is functional, no surprises.
- **0–3** — Copy of an existing tutorial or generic floating-player pattern.

## Craft (weight: 0.25)

Does the code and implementation show attention to quality?

- **10** — Clean separation: content extraction / TTS worker / UI layers. Web Worker used correctly for inference. Streaming synthesis works (playback starts before full article is synthesized). No layout shift. Keyboard nav works. `prefers-reduced-motion` respected. Error states exist and look designed. File organization follows feature-folder conventions.
- **7–8** — Most of the above, one or two rough edges.
- **4–6** — Works but blocks the main thread during inference, or has obvious layout shift, or error handling is missing.
- **0–3** — Janky. Freezes on long articles, crashes on model load errors, no keyboard support.

Hard fails (cap at 5):
- Inference runs on the main thread (UI freezes during synthesis)
- Any network call after initial model download (violates "fully local")
- Missing manifest.json or broken MV3 structure
- Throws on any of three test articles (Substack, Wikipedia, arXiv)

## Functionality (weight: 0.10)

Does it actually do the thing?

- **10** — All features work as specced: smart extraction, male/female voice swap, speed control, skip ±1 paragraph, pause/resume, keyboard shortcut, paragraph highlighting, settings popup.
- **7–8** — All core features present, one or two minor features missing or flaky.
- **4–6** — Reads text aloud, but skip controls don't work or voice swap is broken.
- **0–3** — Doesn't produce audible speech on a real article.

Hard fails (cap at 3):
- No audible speech output
- Reads the entire page including nav/ads/author byline without any content cleaning

---

## Scoring Example

```
Design Quality:   8.0 × 0.35 = 2.80
Originality:      7.0 × 0.30 = 2.10
Craft:            7.5 × 0.25 = 1.88
Functionality:    8.0 × 0.10 = 0.80
                              -----
Weighted total:               7.58  → PASS (threshold 7.5)
```

## Iteration Guidance for the Generator

When the score is below threshold, the Evaluator must give the Generator:
1. The weakest dimension and why it scored low
2. Two or three specific, concrete changes to try next
3. One thing that's already working and should not be touched

Do not rewrite everything each iteration. Fix the weakest link.
