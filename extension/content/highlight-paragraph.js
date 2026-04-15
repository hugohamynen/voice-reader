/**
 * highlight-paragraph.js — adds the amber "currently reading" glow to the
 * live paragraph in the host page and scrolls it into view smoothly.
 *
 * We set `data-kr-highlight="true"` on the element and clear it on the
 * previous one. Styles live in player.css.
 */

(() => {
  if (self.KR_Highlighter) return;

  class Highlighter {
    constructor() {
      /** @type {Element|null} */
      this._current = null;
    }

    /** @param {Element|null} el */
    setCurrent(el) {
      if (this._current === el) return;
      if (this._current) {
        this._current.removeAttribute("data-kr-highlight");
      }
      this._current = el || null;
      if (el) {
        el.setAttribute("data-kr-highlight", "true");
        this._scrollIntoView(el);
      }
    }

    clear() {
      this.setCurrent(null);
    }

    /** @param {Element} el */
    _scrollIntoView(el) {
      try {
        const rect = el.getBoundingClientRect();
        const viewportH = self.innerHeight || document.documentElement.clientHeight;
        const off = rect.top;
        if (off < 80 || off > viewportH - 160) {
          const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
          el.scrollIntoView({
            behavior: reduce ? "auto" : "smooth",
            block: "center",
          });
        }
      } catch (err) { /* non-fatal */ }
    }
  }

  self.KR_Highlighter = Highlighter;
})();
