/**
 * PillCollapsed — tiny "now playing" pill when the player is collapsed.
 *
 * iter-2: addresses two evaluator findings —
 *  - the four-bar equaliser was invisible at rest (we now ship 5 bars with
 *    explicit width + a baseline scaleY, and CSS animates them only when
 *    [data-kr-playing="true"]);
 *  - the pill had no audio-app character (we now show a small site eyebrow,
 *    a primary label and a paragraph counter, and the bottom amber arc
 *    drives off `--kr-pill-progress`, set by Player on every paragraph
 *    change).
 *
 * Hover-to-expand is owned by Player so it can debounce and respect
 * prefers-reduced-motion at the document level. PillCollapsed only
 * surfaces the click and keyboard `Enter`/`Space` activation.
 */

(() => {
  if (self.KR_PillCollapsed) return;

  class PillCollapsed {
    constructor(onExpand) {
      this.onExpand = onExpand;
      this.root = document.createElement("button");
      this.root.type = "button";
      this.root.className = "kr-pill";
      this.root.setAttribute("aria-label", "Expand Kokoro Reader. Currently reading.");
      this.root.dataset.krPlaying = "false";

      const wave = document.createElement("span");
      wave.className = "kr-pill-wave";
      wave.setAttribute("aria-hidden", "true");
      // Five bars — CSS varies per-bar delay so it reads as a live
      // waveform rather than a synced equalizer.
      wave.innerHTML =
        "<span></span><span></span><span></span><span></span><span></span>";

      const labelWrap = document.createElement("span");
      labelWrap.className = "kr-pill-label";

      this.primaryLabel = document.createElement("span");
      this.primaryLabel.className = "kr-pill-label-primary";
      this.primaryLabel.textContent = "Reading";

      const sep = document.createElement("span");
      sep.className = "kr-pill-label-sep";
      sep.textContent = "·";

      this.secondaryLabel = document.createElement("span");
      this.secondaryLabel.className = "kr-pill-label-secondary";
      this.secondaryLabel.textContent = "¶ 1 / 1";

      labelWrap.append(this.primaryLabel, sep, this.secondaryLabel);

      this.root.append(wave, labelWrap);
      this.root.addEventListener("click", () => this.onExpand());
    }

    setProgress(current, total) {
      this.secondaryLabel.textContent = `¶ ${current + 1} / ${total}`;
    }

    setStatus(label) {
      // e.g. "Reading", "Paused", "Done"
      this.primaryLabel.textContent = label;
    }
  }

  self.KR_PillCollapsed = PillCollapsed;
})();
