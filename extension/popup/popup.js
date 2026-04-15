/**
 * popup.js — surfaces the open-overlay shortcut. Voice and speed live in the overlay itself.
 */

init();

function init() {
  const isMac = navigator.userAgent.includes("Mac");
  document.getElementById("kp-kbd-keys").textContent = isMac ? "⌘⇧K" : "Ctrl+Shift+K";

  document.getElementById("kp-shortcut-link").addEventListener("click", (e) => {
    e.preventDefault();
    chrome.tabs?.create({ url: "chrome://extensions/shortcuts" });
  });
}
