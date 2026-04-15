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
      showToast("Voice Reader couldn't find an article on this page.");
      return;
    }

    // Pick a backend. The neural scaffold isn't wired yet (iter 1) so init()
    // throws and we fall back to Web Speech. Same call-site wiring will apply
    // in iter 2.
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
    // Prefer the bundled Piper neural voice. Fall back to the OS's
    // Web Speech voice if the offscreen pipeline can't be reached —
    // that keeps the extension usable on pages / browsers where the
    // offscreen doc fails to initialise.
    try {
      const p = new self.KR_PiperBackend();
      await p.init();
      wireVoiceProgressToasts(p);
      return p;
    } catch (err) {
      console.warn("[VoiceReader] Piper unavailable, falling back to Web Speech", err);
      const w = new self.KR_WebSpeechBackend();
      await w.init();
      return w;
    }
  }

  /**
   * First-time voice downloads are ~63 MB — noticeable on slow networks.
   * Surface a single updating toast so the pill isn't silent for 5-10s.
   *
   * Dismissal is driven by whichever signal lands first:
   *   - a `progress` event with loaded >= total
   *   - `ready` (pipeline verified)
   *   - `start` / `sentence-start` (audio actually playing)
   * This guards against the "stuck at 99%" case where the download
   * finishes without a final progress tick.
   */
  function wireVoiceProgressToasts(backend) {
    let toastEl = null;
    let lastPct = -1;
    let dismissed = false;

    const dismiss = (finalText) => {
      if (dismissed || !toastEl) return;
      dismissed = true;
      const node = toastEl;
      toastEl = null;
      if (finalText) node.textContent = finalText;
      setTimeout(() => {
        node.style.opacity = "0";
        setTimeout(() => node.remove(), 260);
      }, finalText ? 900 : 0);
    };

    backend.on("progress", ({ loaded, total }) => {
      if (dismissed || !total) return;
      const pct = Math.min(99, Math.floor((loaded / total) * 100));
      if (pct === lastPct) return;
      lastPct = pct;
      if (!toastEl) toastEl = showPersistentToast(`Loading voice… ${pct}%`);
      else toastEl.textContent = `Loading voice… ${pct}%`;
      if (loaded >= total) dismiss("Voice ready");
    });
    backend.on("ready", () => dismiss("Voice ready"));
    backend.on("start", () => dismiss(null));
    backend.on("sentence-start", () => dismiss(null));
    backend.on("error", ({ message }) => {
      dismiss(null);
      showToast(`Voice Reader: ${message}`);
    });
  }

  function showPersistentToast(message) {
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
    return t;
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
    // Pick whichever theme contrasts with the host page so the floating
    // player reads as a discrete object, not as a hole in the page.
    //
    // Walk body → documentElement looking for the first non-transparent
    // background. Most light articles render `rgba(0,0,0,0)` on body but
    // white on html; reading body alone misclassifies them as dark.
    try {
      const luminance = readPageLuminance();
      if (luminance == null) return "dark";
      // > 170 ≈ a clearly light surface → use the light variant of the
      // player so it doesn't punch a graphite hole in the page.
      // Otherwise stay on the dark default.
      return luminance > 170 ? "light" : "dark";
    } catch {
      return "dark";
    }
  }

  function readPageLuminance() {
    const candidates = [document.body, document.documentElement].filter(Boolean);
    for (const el of candidates) {
      const bg = getComputedStyle(el).backgroundColor;
      const lum = parseLuminance(bg);
      if (lum != null) return lum;
    }
    // Nothing opaque — fall back to the user's OS preference if exposed.
    try {
      if (matchMedia("(prefers-color-scheme: light)").matches) return 240;
    } catch {}
    return null;
  }

  function parseLuminance(color) {
    if (!color) return null;
    const m = color.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const parts = m[1].split(",").map((n) => parseFloat(n));
    const [r, g, b, a] = parts;
    if (parts.length === 4 && a === 0) return null; // transparent — skip
    return 0.299 * r + 0.587 * g + 0.114 * b;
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
