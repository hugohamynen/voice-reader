/**
 * ProgressViz — the paragraph mini-map.
 *
 * Each paragraph in the article gets a vertical tick whose height is
 * proportional to the paragraph's length (words). Ticks to the left of
 * the current one are "read", the current one is a glowing amber bar
 * scaled out, and future ticks stay subtle.
 *
 * Clicking a tick jumps to that paragraph. This doubles as the scrubber.
 *
 * iter-2: widened rail (16px), raised tick contrast, and a hover
 * scrub-preview tooltip that shows the first words of each paragraph
 * before you click. The tooltip lives on an overlay node that the caller
 * parents outside the player's overflow clip.
 */

(() => {
  if (self.KR_ProgressViz) return;

  const PREVIEW_WORDS = 14;
  const HOVER_LEAVE_MS = 80;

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

      // Floating tooltip — parented to .kr-root (outside player overflow).
      this.tooltip = document.createElement("div");
      this.tooltip.className = "kr-minimap-preview";
      this.tooltip.dataset.krOpen = "false";
      this.tooltip.setAttribute("role", "tooltip");
      this.tooltip.innerHTML =
        '<span class="kr-minimap-preview-label"></span>' +
        '<span class="kr-minimap-preview-text"></span>';
      this._tooltipLabel = this.tooltip.querySelector(".kr-minimap-preview-label");
      this._tooltipText = this.tooltip.querySelector(".kr-minimap-preview-text");

      this._ticks = [];
      this._paragraphs = [];
      this._current = -1;
      this._total = 0;
      this._hoverTick = null;
      this._hoverCloseTimer = 0;

      this.root.addEventListener("click", (e) => this._onClickOrKey(e));
      this.root.addEventListener("keydown", (e) => this._onKey(e));
      this.root.addEventListener("mousemove", (e) => this._onHover(e), { passive: true });
      this.root.addEventListener("mouseleave", () => this._closePreview());
    }

    /** @param {{ text: string, wordCount: number }[]} paragraphs */
    render(paragraphs) {
      this.root.innerHTML = "";
      this._ticks = [];
      this._paragraphs = paragraphs;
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
      if (Number.isFinite(idx)) {
        this.onJump(idx);
        this._closePreview();
      }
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

    _onHover(e) {
      const t = e.target;
      if (!(t instanceof HTMLElement) || !t.classList.contains("kr-minimap-tick")) {
        this._scheduleClose();
        return;
      }
      const idx = Number(t.dataset.krIndex);
      if (!Number.isFinite(idx)) return;

      if (this._hoverCloseTimer) {
        clearTimeout(this._hoverCloseTimer);
        this._hoverCloseTimer = 0;
      }

      if (this._hoverTick !== t) {
        if (this._hoverTick) this._hoverTick.dataset.krHover = "false";
        t.dataset.krHover = "true";
        this._hoverTick = t;
      }

      this._openPreview(idx, t);
    }

    _openPreview(idx, tickEl) {
      const para = this._paragraphs[idx];
      if (!para) return;
      const words = (para.text || "").split(/\s+/).filter(Boolean);
      const snippet = words.slice(0, PREVIEW_WORDS).join(" ");
      const more = words.length > PREVIEW_WORDS ? "…" : "";

      this._tooltipLabel.textContent = `¶ ${idx + 1} · ${para.wordCount} words`;
      this._tooltipText.textContent = snippet + more;

      // Position the tooltip relative to the player parent (.kr-root).
      // We position so that the tooltip sits to the right of the tick,
      // vertically centered on it, clipped so it never goes off screen.
      const rootRect = this.root.getBoundingClientRect();
      const tickRect = tickEl.getBoundingClientRect();
      const host = this.tooltip.parentElement;
      if (!host) return;
      const hostRect = host.getBoundingClientRect();

      // offset X: rail right edge + 10px gap, measured in .kr-root space
      const left = rootRect.right - hostRect.left + 10;
      // vertical: center on the tick, measured in .kr-root space
      const tickCenter = tickRect.top + tickRect.height / 2 - hostRect.top;

      this.tooltip.style.left = `${Math.round(left)}px`;
      this.tooltip.style.top = `${Math.round(tickCenter)}px`;
      this.tooltip.style.transform = ""; // reset; real transform is in CSS
      // Fine-adjust with translate so the tooltip is vertically centered.
      this.tooltip.style.setProperty("--kr-tooltip-nudge-y", "-50%");
      this.tooltip.style.translate = `0 var(--kr-tooltip-nudge-y)`;

      this.tooltip.dataset.krOpen = "true";
    }

    _scheduleClose() {
      if (this._hoverCloseTimer) return;
      this._hoverCloseTimer = setTimeout(() => this._closePreview(), HOVER_LEAVE_MS);
    }

    _closePreview() {
      if (this._hoverCloseTimer) {
        clearTimeout(this._hoverCloseTimer);
        this._hoverCloseTimer = 0;
      }
      if (this._hoverTick) {
        this._hoverTick.dataset.krHover = "false";
        this._hoverTick = null;
      }
      this.tooltip.dataset.krOpen = "false";
    }
  }

  self.KR_ProgressViz = ProgressViz;
})();
