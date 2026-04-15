/**
 * ProgressViz — the paragraph mini-map.
 *
 * Each paragraph in the article gets a vertical tick whose height is
 * proportional to the paragraph's length (words). Ticks to the left of
 * the current one are "read", the current one is a glowing amber bar
 * scaled out, and future ticks stay subtle.
 *
 * Clicking a tick jumps to that paragraph. This doubles as the scrubber.
 */

(() => {
  if (self.KR_ProgressViz) return;

  class ProgressViz {
    constructor(onJump) {
      this.onJump = onJump;
      this.root = document.createElement("div");
      this.root.className = "kr-minimap";
      this.root.setAttribute("role", "slider");
      this.root.setAttribute("tabindex", "0");
      this.root.setAttribute("aria-label", "Article progress. Click a tick or use arrow keys to scrub paragraphs.");
      this.root.setAttribute("aria-valuemin", "0");
      this.root.setAttribute("aria-valuemax", "0");
      this.root.setAttribute("aria-valuenow", "0");

      this._ticks = [];
      this._current = -1;
      this._total = 0;

      this.root.addEventListener("click", (e) => this._onClickOrKey(e));
      this.root.addEventListener("keydown", (e) => this._onKey(e));
    }

    /** @param {{ wordCount: number }[]} paragraphs */
    render(paragraphs) {
      this.root.innerHTML = "";
      this._ticks = [];
      this._total = paragraphs.length;
      this.root.setAttribute("aria-valuemax", String(Math.max(0, paragraphs.length - 1)));

      // Normalise tick flex values to word counts so long paragraphs take
      // more space, giving the mini-map the shape of the article.
      const maxWords = Math.max(1, ...paragraphs.map(p => p.wordCount));
      paragraphs.forEach((p, i) => {
        const tick = document.createElement("div");
        tick.className = "kr-minimap-tick";
        tick.dataset.krState = "ahead";
        tick.dataset.krIndex = String(i);
        tick.style.flex = `${0.3 + 0.7 * (p.wordCount / maxWords)} 1 0`;
        tick.setAttribute("title", `Paragraph ${i + 1} of ${paragraphs.length}`);
        this.root.appendChild(tick);
        this._ticks.push(tick);
      });
    }

    setCurrent(index) {
      this._current = index;
      this.root.setAttribute("aria-valuenow", String(index));
      for (let i = 0; i < this._ticks.length; i++) {
        const t = this._ticks[i];
        if (i < index) t.dataset.krState = "read";
        else if (i === index) t.dataset.krState = "current";
        else t.dataset.krState = "ahead";
      }
    }

    _onClickOrKey(e) {
      const t = e.target;
      if (!(t instanceof HTMLElement)) return;
      const idx = Number(t.dataset.krIndex);
      if (Number.isFinite(idx)) this.onJump(idx);
    }

    _onKey(e) {
      if (!this._total) return;
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        e.preventDefault();
        this.onJump(Math.max(0, this._current - 1));
      } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        e.preventDefault();
        this.onJump(Math.min(this._total - 1, this._current + 1));
      } else if (e.key === "Home") {
        e.preventDefault();
        this.onJump(0);
      } else if (e.key === "End") {
        e.preventDefault();
        this.onJump(this._total - 1);
      }
    }
  }

  self.KR_ProgressViz = ProgressViz;
})();
