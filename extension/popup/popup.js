/**
 * popup.js — settings for default voice, default speed, shortcut link.
 */

const STORAGE_DEFAULTS = { voice: "female", rate: 1 };

init();

async function init() {
  const prefs = await new Promise((resolve) => {
    try { chrome.storage.sync.get(STORAGE_DEFAULTS, resolve); }
    catch { resolve(STORAGE_DEFAULTS); }
  });

  bindSegmented("kp-voice", "voice", String(prefs.voice));
  bindSegmented("kp-speed", "rate", String(prefs.rate));

  // Shortcut display: detect mac for glyphs
  const isMac = navigator.userAgent.includes("Mac");
  document.getElementById("kp-kbd-keys").textContent = isMac ? "⌘⇧K" : "Ctrl+Shift+K";

  document.getElementById("kp-shortcut-link").addEventListener("click", (e) => {
    e.preventDefault();
    chrome.tabs?.create({ url: "chrome://extensions/shortcuts" });
  });
}

function bindSegmented(groupId, key, current) {
  const root = document.querySelector(`[aria-labelledby="${groupId}"]`);
  if (!root) return;
  const segs = [...root.querySelectorAll(".kp-seg")];
  for (const s of segs) {
    s.setAttribute("aria-checked", String(s.dataset.value === current));
    s.addEventListener("click", () => {
      segs.forEach(x => x.setAttribute("aria-checked", String(x === s)));
      const val = key === "rate" ? Number(s.dataset.value) : s.dataset.value;
      chrome.storage.sync.set({ [key]: val });
    });
  }
}
