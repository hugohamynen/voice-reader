# Brief: Kokoro Reader — Chrome Extension for Intelligent Text-to-Speech

## One-line
A Chrome extension that reads the meaningful text on any webpage aloud using the Kokoro neural TTS voice — fully local, with male and female English voices, speed control, and full transport controls (play/pause/skip forward/skip back).

## The User Experience

Imagine hitting a keyboard shortcut on a long Substack post, New York Times article, or arXiv paper. A discreet floating player slides in from the edge of the screen. A high-quality neural voice — not the flat robotic default Chrome TTS — begins reading the actual article content. It skips the author byline, the subscribe nag, the "related articles" gutter, the cookie banner, the share buttons, the "Comments (42)" link, and the ad slots. It reads like an audiobook: paragraph by paragraph, with natural pacing.

The player sits in the corner. It shows the current paragraph highlighted on the page. You can:
- Pause / resume with spacebar
- Skip forward or backward one paragraph at a time
- Adjust speed from 0.75× to 2×
- Swap between a male and female Kokoro voice
- Close the player to stop

Everything runs on-device. No API calls. No tracking. No cloud. Your reading is yours.

## Core Requirements

### Content Intelligence
- Extract the **main article content** from the current page using Readability-style heuristics (Mozilla Readability algorithm or equivalent)
- Strip out: ads, author bylines, publication metadata, share buttons, navigation, footers, comment sections, "related posts" widgets, cookie banners, newsletter signup blocks, image captions of decorative images, script/style content
- Preserve natural paragraph structure and reading order
- Handle common article patterns: Substack, Medium, NYT, Guardian, arXiv abstracts, Wikipedia, blog posts, Reddit top comments
- Fall back gracefully on pages where heuristics fail — let the user select text manually

### Voice Synthesis (Kokoro)
- **Fully local inference** using Kokoro-82M ONNX model (the 82M-parameter TTS model that fits in browser memory)
- Ship the ONNX model bundled with the extension OR download on first use with clear user consent
- Run inference in a Web Worker using `onnxruntime-web` with WASM backend (SIMD where available)
- Two voice presets: one male English voice, one female English voice (e.g. `am_michael` and `af_bella` from Kokoro voice packs)
- Streaming synthesis: start playback on the first sentence while later sentences are still generating

### Transport Controls
- Play / pause (also bound to keyboard shortcut)
- Skip forward / back one paragraph
- Speed slider: 0.75×, 1×, 1.25×, 1.5×, 1.75×, 2×
- Voice toggle (male/female)
- Progress indicator: "Paragraph 3 of 24"
- Current paragraph highlighted on the underlying page (subtle tinted background, no layout shift)

### Browser Integration
- Manifest V3 Chrome extension
- Content script injected into all pages (with sensible exclusions)
- Background service worker for model lifecycle and state
- Popup for settings: default voice, default speed, keyboard shortcut customization
- Keyboard shortcut to toggle (default: Cmd+Shift+K on macOS, Ctrl+Shift+K elsewhere)
- Works offline after initial model download

### Player UI — This Is the Design Challenge
This is where visual craft matters most. The floating player must feel **intentional and opinionated**, not a generic HTML5 audio bar. Direction:

- **Glass + grain**: a frosted-glass surface with subtle noise texture, not flat Material Design
- Dark by default, light variant for light-themed sites
- Waveform or sentence-by-sentence progress visualization — something alive, not a static progress bar
- Buttery micro-interactions: buttons that respond with weight, a playhead that breathes
- Typography with character — consider a serif for the currently-reading paragraph preview, a precise sans for controls
- Drag-to-reposition the player
- Collapse to a thin pill when not focused; expand on hover
- The highlighted paragraph on the page should glow gently, not look like a browser Find highlight

The player should look like something from an audio app built by people who care about audio apps — Overcast, Airr, Snipd — not a Chrome extension developer tutorial.

### Quality Bar
- Zero runtime network calls once model is loaded (verifiable in DevTools Network tab)
- First audio playback within 3 seconds of activation on a typical article
- Handles a 5000-word article without hanging the UI
- No layout shift on the host page when the player appears
- Keyboard accessible: all controls reachable with Tab, focus rings visible
- Respects `prefers-reduced-motion`

## Deliverables

1. A Chrome extension loadable as an unpacked extension via `chrome://extensions`
2. Complete source under `extension/` with a clear file structure
3. A README with install instructions and a 30-second demo GIF / description
4. One test article URL that demonstrates it working end-to-end

## Out of Scope
- Non-English voices (future)
- Firefox / Safari (future — MV3 first, port later)
- Cloud sync of settings
- History of what you've listened to
- Highlighting / annotation features

## Why This Matters
The existing Chrome TTS API voices sound like 2008 satnav. Kokoro sounds like a person. Putting a Kokoro-quality voice one keyboard shortcut away from any article is genuinely useful — it's how a lot of people would prefer to consume long-form writing during commutes, walks, or multitasking. The fact that it's fully local means there's no privacy cost, no subscription, no reason not to use it.

The bar is "a tool I'd actually use every day," not "a weekend hack."
