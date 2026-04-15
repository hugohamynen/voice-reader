/**
 * service-worker.js — MV3 background, non-persistent.
 * Forwards the toggle shortcut and action click to the active tab's content script.
 */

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
    // Content script may not be injected (e.g. chrome:// pages, first-install). Try injecting.
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: [
          "lib/readability.js",
          "tts/TtsBackend.js",
          "tts/WebSpeechBackend.js",
          "tts/KokoroBackend.js",
          "content/extract-article.js",
          "content/highlight-paragraph.js",
          "player/PillCollapsed.js",
          "player/ProgressViz.js",
          "player/TransportControls.js",
          "player/Player.js",
          "content/content-script.js",
        ],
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
