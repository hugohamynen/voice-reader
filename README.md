# Voice Reader

A Chrome extension that turns any article into an audiobook. Select text, press a shortcut, and a floating player slides in — paragraph by paragraph, with the current sentence highlighted on the page.

![Voice Reader demo](demo-video/demo.gif)

---

## Install (no coding required)

These steps take about two minutes. You do not need to be technical.

### Step 1 — Download the code

1. Click the green **Code** button at the top of this page.
2. Click **Download ZIP**.
3. Unzip the downloaded file. You will get a folder called `reader2-main` (or similar).

### Step 2 — Open Chrome Extensions

1. Open **Google Chrome**.
2. In the address bar, type `chrome://extensions` and press **Enter**.
3. In the top-right corner of that page, toggle **Developer mode** on. A few extra buttons will appear.

### Step 3 — Load the extension

1. Click **Load unpacked** (top-left area).
2. In the file picker that opens, navigate into the folder you unzipped, then select the **`extension`** folder inside it (not the outer folder — the inner one named `extension`).
3. Click **Select** (or **Open**).

The "Voice Reader" card will appear in your extensions list. Done.

### Step 4 — Pin it (optional but handy)

1. Click the puzzle-piece icon in Chrome's toolbar (top right).
2. Find **Voice Reader** in the list and click the pin icon next to it.
3. A small icon will appear in your toolbar permanently.

### Step 5 — Set your keyboard shortcut (optional)

The default shortcut is **⌘ Cmd + Shift + K** on Mac and **Ctrl + Shift + K** on Windows/Linux.

To change it:
1. Go to `chrome://extensions/shortcuts` in Chrome.
2. Find **Voice Reader → Toggle Voice Reader**.
3. Click the field and press your preferred key combination.

---

## How to use it

1. Go to any article, blog post, or web page with text.
2. **Select some text** (highlight it with your mouse), or just open the page — the reader will find the article automatically.
3. Press **⌘ Shift K** (Mac) or **Ctrl Shift K** (Windows/Linux), or click the toolbar icon.
4. A floating player appears in the bottom-right corner. Reading starts automatically.
5. The current paragraph is highlighted on the page as it is read.

### Controls

| What you want to do       | How                          |
|---------------------------|------------------------------|
| Play / pause              | Click the play button, or press `Space` |
| Skip to next paragraph    | Click `›` button, or press `Shift + N`  |
| Go back a paragraph       | Click `‹` button, or press `Shift + P`  |
| Close the player          | Click `✕`, or press `Esc`    |
| Change voice or speed     | Inside the player, use the Voice and Speed selectors |
| Open the player again     | Press the shortcut again     |

### The mini-map

On the left edge of the player is a small vertical bar. Each tick represents one paragraph — taller ticks mean longer paragraphs. The glowing tick is where you are now. You can **click any tick to jump** to that paragraph.

---

## Frequently asked questions

**Does this send my text anywhere?**
No. Everything runs entirely on your device. No data leaves your browser.

**It says "⌘ Shift K" but nothing happens.**
Another extension or macOS might be using that shortcut. Go to `chrome://extensions/shortcuts` and pick a different key combination.

**The player appeared but there is no audio.**
Make sure Chrome has permission to play audio (it usually does by default). Also check your system volume. If you are on a page where Chrome blocks audio autoplay, click anywhere on the page first, then try the shortcut again.

**I want to remove the extension.**
Go to `chrome://extensions`, find Voice Reader, and click **Remove**.

---

## What's inside

```
extension/
├── manifest.json                       # Extension configuration
├── background/service-worker.js        # Handles the keyboard shortcut
├── content/                            # Runs on every web page
│   ├── content-script.js               # Mounts the player
│   ├── extract-article.js              # Finds the article text
│   └── highlight-paragraph.js          # Adds the reading glow
├── player/                             # The floating player UI
│   ├── Player.js
│   ├── TransportControls.js
│   ├── ProgressViz.js                  # The paragraph mini-map
│   └── player.css
├── tts/                                # Text-to-speech backends
│   ├── TtsBackend.js                   # Shared interface
│   ├── WebSpeechBackend.js             # Uses your OS voice engine
│   └── NeuralBackend.js                # Neural voices (coming soon)
├── popup/                              # The toolbar popup
└── styles/tokens.css                   # Design tokens
```

---

## Status

**Working now**
- Article extraction that understands Substack, Wikipedia, arXiv, Medium, and most standard pages
- Paragraph-by-paragraph reading with per-word highlight
- Floating glass player with mini-map scrubber
- Voice and speed controls (inside the player overlay)
- Full keyboard navigation
- All processing stays on your device

**Coming next**
- Neural voices (warm, human-sounding, still fully offline)
- Light theme
- Drag-to-reposition the player

---

## License

MIT
