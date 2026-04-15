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
 * before you click.
 *
 * iter-3: the tooltip is parented on `document.documentElement` and
 * positioned with `position: fixed` in viewport coordinates so it can
 * never land inside the player overflow region. Because the player sits
 * in the bottom-right corner with the rail on its left edge, the
 * tooltip is anchored to the LEFT of the rail (clamped into viewport)
 * and carries a right-pointing caret aimed at the hovered tick.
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

      // Floating tooltip — Player.mount() appends this on
      // document.documentElement so it lives in viewport coordinates and
      // can never land inside the player's `overflow: hidden` clip.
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

      // The tooltip is parented on `document.documentElement` and uses
      // `position: fixed` in viewport coordinates so it is *guaranteed*
      // to escape the player's `overflow: hidden` clip and never overlap
      // the serif preview. (iter-2 bug: tooltip was parented on
      // `.kr-root` and computed `left` in root-local space, which placed
      // it inside the player body.)
      //
      // Geometry: anchor the tooltip to the LEFT of the rail (the
      // direction with viewport space when the player is in its default
      // bottom-right corner), vertically centred on the hovered tick,
      // with an 8px gap and a right-pointing caret. Clamp into viewport.
      const railRect = this.root.getBoundingClientRect();
      const tickRect = tickEl.getBoundingClientRect();
      const t = this.tooltip;

      // Measure FIRST while the tooltip is still hidden — visibility:hidden
      // contributes to layout, so getBoundingClientRect returns real
      // dimensions without a visible flicker.
      const ttRect = t.getBoundingClientRect();
      const ttW = ttRect.width || 200;
      const ttH = ttRect.height || 56;

      const GAP = 10;
      const VIEW_PAD = 8;

      // Default placement: left of the rail.
      let side = "left";
      let left = railRect.left - ttW - GAP;
      // If we don't fit on the left (rare — narrow viewport with player
      // pushed flush to the left), fall back to right of the rail.
      if (left < VIEW_PAD) {
        side = "right";
        left = railRect.right + GAP;
        // Clamp right edge into viewport.
        const maxLeft = window.innerWidth - ttW - VIEW_PAD;
        if (left > maxLeft) left = Math.max(VIEW_PAD, maxLeft);
      }

      // Vertical: centre on the tick, then clamp into viewport.
      const tickCenterY = tickRect.top + tickRect.height / 2;
      let top = tickCenterY - ttH / 2;
      const maxTop = window.innerHeight - ttH - VIEW_PAD;
      if (top < VIEW_PAD) top = VIEW_PAD;
      else if (top > maxTop) top = maxTop;

      // Caret position: anchor it at the tick's centre, expressed as a
      // pixel offset from the tooltip's top edge so it tracks the tick
      // even when the tooltip is clamped against a viewport edge.
      const caretY = Math.round(tickCenterY - top);
      // Clamp caret into the tooltip body so it never floats off the edge.
      const safeCaretY = Math.max(10, Math.min(ttH - 10, caretY));

      t.style.left = `${Math.round(left)}px`;
      t.style.top = `${Math.round(top)}px`;
      t.style.setProperty("--kr-tooltip-caret-y", `${safeCaretY}px`);
      t.dataset.krSide = side;
      t.dataset.krOpen = "true";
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
