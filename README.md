# Kokoro Reader

A Chrome extension that turns any article into an audiobook with a warm neural voice, a
paragraph-by-paragraph player, and a live reading glow on the host page.

Iteration 1 is a full end-to-end build: content extraction, floating player, transport
controls, keyboard shortcut, and settings popup. The TTS backend is swappable; it ships
on the Web Speech API for now, with the Kokoro neural pipeline scaffolded for the next
iteration.

## Install (unpacked)

1. `open -a "Google Chrome"` and visit `chrome://extensions`
2. Toggle **Developer mode** on (top right).
3. Click **Load unpacked**.
4. Select the `extension/` folder in this repo.
5. Pin the "Kokoro Reader" action so you can see the icon.

Optional: open `chrome://extensions/shortcuts` and confirm the default binding
(`Cmd+Shift+K` on macOS, `Ctrl+Shift+K` elsewhere).

## How to use

On any article page:

- Press the shortcut (`Cmd/Ctrl+Shift+K`) or click the toolbar icon.
- The floating player slides in from the bottom-right. Reading starts automatically.
- The current paragraph gets an amber reading glow on the page.
- The left edge of the player is a vertical paragraph mini-map: each tick is a
  paragraph sized by its word count. Click a tick to jump there. The current tick
  glows and stretches outward.

### Keyboard

| Action                | Key                          |
| --------------------- | ---------------------------- |
| Toggle the player     | `Cmd/Ctrl+Shift+K`           |
| Play / pause          | `Space`                      |
| Next paragraph        | `Shift+N`                    |
| Previous paragraph    | `Shift+P`                    |
| Close the player      | `Esc`                        |
| Mini-map scrub        | Arrow keys / `Home` / `End`  |

Every control is reachable with `Tab` and shows a visible focus ring.
`prefers-reduced-motion` is honored — animations collapse to 1ms, breathing
indicator and waveform freeze.

### Settings

Click the toolbar icon to open the popup. You can set the default voice
(Bella / Michael), default speed, and jump to Chrome's shortcut editor.

## Three test articles

These three are used as the evaluator smoke-test set:

1. **Substack post** — https://guzey.com/how-to-read/ (long-form essay, lots of
   chrome: newsletter CTAs, footer, author byline).
2. **Wikipedia article** — https://en.wikipedia.org/wiki/Fermi_paradox (dense
   infobox + references + nav; Readability should isolate `.mw-parser-output`).
3. **arXiv abstract** — https://arxiv.org/abs/1706.03762 (short page, heavy
   sidebar nav, precise paragraph structure for "Attention Is All You Need").

## Status

**Working in iteration 1**

- Manifest V3 with a non-persistent service worker.
- Content extraction via a hand-rolled Readability-style scorer that understands
  Substack, Wikipedia, arXiv, Medium, and generic `<article>`/`<main>` shapes.
- Floating player: glass + grain, phosphor inner light, serif reading preview,
  breathing play indicator, animated pill waveform on collapse.
- Paragraph mini-map doubles as progress and scrubber. Heights track word count
  so the player carries the shape of the article.
- Per-word teleprompter highlight in the serif preview using `onboundary`.
- Ambient amber glow on the live paragraph in the host DOM (no layout shift,
  no `<mark>` yellow).
- Full transport: play/pause, skip ±1 paragraph, speed cycle, voice toggle,
  collapse-to-pill, close. All keyboard accessible.
- Settings popup with the same visual vocabulary as the player.
- Theme tokens via OKLCH, light variant wired but dark is the default.
- `prefers-reduced-motion` collapses animations.

**Deferred to iteration 2**

- **Kokoro-82M neural voice.** The `KokoroBackend` + worker files are scaffolded
  and the `TtsBackend` interface is stable, but onnxruntime-web + the 82MB model
  download flow with user consent is not wired. Iteration 1 uses the OS speech
  engine via Web Speech API so audio works immediately. See
  `extension/tts/KokoroBackend.js` and `extension/tts/worker/kokoro-worker.js`
  for the planned shape.
- **Drag-to-reposition the player.** The position is fixed at bottom-right for now.
- **Host-aware light theme switching.** Tokens exist, only dark is used.

## File layout

```
extension/
├── manifest.json
├── background/service-worker.js        # MV3 background, keyboard + action handlers
├── content/
│   ├── content-script.js               # Per-tab entry, mounts the Player
│   ├── extract-article.js              # Thin wrapper around Readability
│   └── highlight-paragraph.js          # On-page paragraph glow
├── player/
│   ├── Player.js                       # Shell: state, layout, TTS wiring
│   ├── player.css                      # Glass / grain / motion
│   ├── TransportControls.js            # Play / skip / speed / voice / close
│   ├── ProgressViz.js                  # Paragraph mini-map (scrubber)
│   └── PillCollapsed.js                # Collapsed "now playing" pill
├── tts/
│   ├── TtsBackend.js                   # Swappable backend interface
│   ├── WebSpeechBackend.js             # Iteration 1 default
│   ├── KokoroBackend.js                # Iteration 2 scaffold
│   └── worker/kokoro-worker.js         # Planned onnxruntime-web worker
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── styles/
│   ├── tokens.css                      # OKLCH palette, type, motion tokens
│   └── grain.svg                       # Inline feTurbulence noise
├── lib/readability.js                  # Hand-rolled article scorer
└── icons/                              # 16/32/48/128 PNG + source SVG
```

## Design intent

- **Glass + grain + phosphor.** Dark graphite surface with a soft green inner
  highlight and amber reading glow. No gradient from `#667eea` to `#764ba2`.
- **Typography with character.** Serif (Source Serif 4 / Charter) for the
  currently-reading preview, precise sans (Inter / SF Pro) for controls, mono
  (JetBrains Mono) for labels and counters.
- **The mini-map is the interaction.** It's the progress bar, the scrubber, and a
  glanceable shape-of-this-article all at once.
- **Motion is weight, not decoration.** Buttons scale down on press, the active
  tick stretches and glows, the play dot breathes while playing. No gratuitous
  bounce.
