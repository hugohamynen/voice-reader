/**
 * service-worker.js — MV3 background, non-persistent.
 *
 * Responsibilities:
 *   1. Forward the toggle shortcut + action click to the active tab's
 *      content script (injecting it on first use if needed).
 *   2. Manage the offscreen document that hosts the Piper TTS pipeline.
 *      Content scripts send { target: "kr-sw-tts", action, ... } and we
 *      proxy to { target: "kr-offscreen", ... }, returning the reply.
 *   3. Relay progress events from offscreen → content scripts so the
 *      pill can show a "downloading voice…" state on first use.
 */

const OFFSCREEN_PATH = "offscreen/offscreen.html";
const CONTENT_SCRIPT_FILES = [
  "lib/readability.js",
  "tts/TtsBackend.js",
  "tts/WebSpeechBackend.js",
  "tts/KokoroBackend.js",
  "tts/PiperBackend.js",
  "content/extract-article.js",
  "content/highlight-paragraph.js",
  "player/PillCollapsed.js",
  "player/ProgressViz.js",
  "player/TransportControls.js",
  "player/Player.js",
  "content/content-script.js",
];

chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== "toggle-reader") return;
  toggleInTab(tab?.id);
});

chrome.action.onClicked.addListener((tab) => {
  toggleInTab(tab?.id);
});

async function toggleInTab(tabId) {
  if (!tabId) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id;
  }
  if (!tabId) return;
  try {
    await chrome.tabs.sendMessage(tabId, { type: "kr:toggle" });
  } catch (err) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: CONTENT_SCRIPT_FILES,
      });
      await chrome.scripting.insertCSS({
        target: { tabId },
        files: ["styles/tokens.css", "player/player.css"],
      });
      await chrome.tabs.sendMessage(tabId, { type: "kr:toggle" });
    } catch (injectErr) {
      console.warn("[Kokoro] could not toggle on tab", tabId, injectErr);
    }
  }
}

// ---------- Offscreen document management --------------------------------

let creatingOffscreen = null;

async function ensureOffscreen() {
  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }
  // hasDocument() exists in modern Chrome. Fall back to contexts query.
  const exists = await offscreenExists();
  if (exists) return;

  creatingOffscreen = chrome.offscreen.createDocument({
    url: OFFSCREEN_PATH,
    reasons: ["WORKERS"],
    justification: "Run onnxruntime-web Piper TTS inference off the host page.",
  }).catch((err) => {
    // Race: another call may have created it concurrently. If the error
    // is "Only a single offscreen document may be created" we're fine.
    if (String(err?.message || err).includes("Only a single offscreen")) return;
    throw err;
  });
  try {
    await creatingOffscreen;
  } finally {
    creatingOffscreen = null;
  }
}

async function offscreenExists() {
  if (chrome.offscreen?.hasDocument) {
    try { return await chrome.offscreen.hasDocument(); } catch {}
  }
  // Fallback for older Chrome: check contexts.
  try {
    const contexts = await chrome.runtime.getContexts?.({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)],
    });
    return Array.isArray(contexts) && contexts.length > 0;
  } catch {
    return false;
  }
}

// ---------- Content script → SW → offscreen proxy ------------------------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== "kr-sw-tts") return undefined;

  const tabId = sender.tab?.id;
  (async () => {
    try {
      await ensureOffscreen();
      const resp = await chrome.runtime.sendMessage({
        target: "kr-offscreen",
        action: msg.action,
        voiceId: msg.voiceId,
        text: msg.text,
      });
      // Remember last tab so we can relay progress to it.
      if (tabId) lastTtsTabId = tabId;
      sendResponse(resp);
    } catch (err) {
      sendResponse({ ok: false, error: String(err?.message || err) });
    }
  })();
  return true; // async
});

// ---------- Progress relay: offscreen → content script -------------------

let lastTtsTabId = null;

chrome.runtime.onMessage.addListener((msg, sender) => {
  // Progress + ready events come from the offscreen document (no tab).
  if (sender.tab) return undefined;
  if (msg?.type !== "kr:tts:progress" && msg?.type !== "kr:tts:offscreen-ready") {
    return undefined;
  }
  if (lastTtsTabId != null) {
    chrome.tabs.sendMessage(lastTtsTabId, msg).catch(() => {});
  }
  return undefined;
});
