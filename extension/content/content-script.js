/**
 * content-script.js — per-tab entrypoint.
 * Listens for the toggle message from the service worker, extracts the
 * article, mounts the Player, and tears it down on close.
 */

(() => {
  if (self.__KR_CONTENT_INSTALLED__) return;
  self.__KR_CONTENT_INSTALLED__ = true;

  /** @type {any} */
  let currentPlayer = null;
  /** @type {any} */
  let currentBackend = null;

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "kr:toggle") {
      togglePlayer()
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
      return true; // async
    }
    return undefined;
  });

  async function togglePlayer() {
    if (currentPlayer) {
      closePlayer();
      return { ok: true, action: "closed" };
    }
    await openPlayer();
    return { ok: true, action: "opened" };
  }

  async function openPlayer() {
    const article = self.KR_extractArticle();
    if (!article.ok) {
      showToast("Kokoro Reader couldn't find an article on this page.");
      return;
    }

    // Pick a backend. Kokoro isn't wired yet (iter 1) so init() throws and
    // we fall back to Web Speech. Same call-site wiring will apply in iter 2.
    currentBackend = await pickBackend();

    const prefs = await readPrefs();
    const grainUrl = chrome.runtime.getURL("styles/grain.svg");
    const theme = pickTheme();

    const highlighter = new self.KR_Highlighter();
    const player = new self.KR_Player({
      tts: currentBackend,
      highlighter,
      article,
      grainUrl,
      initialVoice: prefs.voice,
      initialRate: prefs.rate,
      onClose: () => closePlayer(),
    });
    document.documentElement.dataset.krTheme = theme;
    player.mount(document.documentElement);
    currentPlayer = player;

    // Autoplay starts reading immediately.
    player.play();
  }

  function closePlayer() {
    if (!currentPlayer) return;
    currentPlayer.destroy();
    currentPlayer = null;
    currentBackend = null;
  }

  async function pickBackend() {
    try {
      const k = new self.KR_KokoroBackend();
      await k.init();
      return k;
    } catch (err) {
      const w = new self.KR_WebSpeechBackend();
      await w.init();
      return w;
    }
  }

  /** @returns {Promise<{ voice: "male"|"female", rate: number }>} */
  function readPrefs() {
    return new Promise((resolve) => {
      try {
        chrome.storage.sync.get({ voice: "female", rate: 1 }, (v) => resolve({
          voice: v.voice === "male" ? "male" : "female",
          rate: Number(v.rate) || 1,
        }));
      } catch {
        resolve({ voice: "female", rate: 1 });
      }
    });
  }

  function pickTheme() {
    // Use the host page's background luminance to pick a theme so the player
    // contrasts with its surroundings.
    try {
      const bg = getComputedStyle(document.body).backgroundColor || "rgb(255,255,255)";
      const m = bg.match(/rgba?\(([^)]+)\)/);
      if (!m) return "dark";
      const [r, g, b] = m[1].split(",").map(n => parseFloat(n));
      const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
      return luminance > 170 ? "dark" : "dark";
      // Default: dark. Light is opt-in via popup toggle (future iter).
    } catch {
      return "dark";
    }
  }

  function showToast(message) {
    const t = document.createElement("div");
    t.textContent = message;
    Object.assign(t.style, {
      position: "fixed",
      right: "24px",
      bottom: "24px",
      zIndex: "2147483647",
      padding: "12px 16px",
      borderRadius: "12px",
      background: "oklch(18% 0.015 265 / 0.85)",
      color: "oklch(96% 0.01 260)",
      font: "13px/1.3 'Inter', system-ui, sans-serif",
      backdropFilter: "blur(24px) saturate(160%)",
      boxShadow: "0 18px 36px -18px rgba(0,0,0,0.5)",
      transition: "opacity 0.24s cubic-bezier(0.16,1,0.3,1)",
    });
    document.documentElement.appendChild(t);
    setTimeout(() => { t.style.opacity = "0"; setTimeout(() => t.remove(), 260); }, 2400);
  }
})();
