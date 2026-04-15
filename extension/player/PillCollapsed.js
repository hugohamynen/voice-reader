/**
 * PillCollapsed — tiny "now playing" pill when the player is collapsed.
 * Shows an animated bar-equaliser, the current paragraph number, and
 * clicks to re-expand.
 */

(() => {
  if (self.KR_PillCollapsed) return;

  class PillCollapsed {
    constructor(onExpand) {
      this.onExpand = onExpand;
      this.root = document.createElement("button");
      this.root.type = "button";
      this.root.className = "kr-pill";
      this.root.setAttribute("aria-label", "Expand Kokoro Reader");

      const wave = document.createElement("span");
      wave.className = "kr-pill-wave";
      wave.innerHTML = "<span></span><span></span><span></span><span></span>";

      this.label = document.createElement("span");
      this.label.textContent = "Paragraph 1";

      this.root.append(wave, this.label);
      this.root.addEventListener("click", () => this.onExpand());
    }

    setProgress(current, total) {
      this.label.textContent = `P ${current + 1} / ${total}`;
    }
  }

  self.KR_PillCollapsed = PillCollapsed;
})();
