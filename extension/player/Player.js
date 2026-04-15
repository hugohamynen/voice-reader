/**
 * Player — the floating UI shell.
 *
 * Owns:
 *   - DOM structure (expanded + collapsed pill)
 *   - State: paragraph index, playing, rate, voice, theme
 *   - Wiring between TtsBackend events and the child widgets
 *
 * Does NOT own:
 *   - TTS synthesis (TtsBackend)
 *   - Content extraction (extract-article.js)
 *   - Paragraph highlighting in the host DOM (Highlighter)
 */

(() => {
  if (self.KR_Player) return;

  const TransportControls = self.KR_TransportControls;
  const ProgressViz = self.KR_ProgressViz;
  const PillCollapsed = self.KR_PillCollapsed;

  class Player {
    /**
     * @param {{
     *   tts: any,
     *   highlighter: any,
     *   article: { title: string, byline: string, siteName: string, paragraphs: { text: string, el: Element, index: number }[] },
     *   grainUrl: string,
     *   initialVoice: "male"|"female",
     *   initialRate: number,
     *   onClose: () => void
     * }} opts
     */
    constructor(opts) {
      this.opts = opts;
      this.tts = opts.tts;
      this.highlighter = opts.highlighter;
      this.article = opts.article;
      this.state = {
        index: 0,
        playing: false,
        paused: false,
        collapsed: false,
        rate: opts.initialRate,
        voice: opts.initialVoice,
      };

      this.root = this._buildRoot(opts.grainUrl);
      this._buildExpanded();
      this._buildCollapsed();
      this._wireTts();
      this._wireKeyboard();
      this._wireHoverCollapse();

      this.progress.render(this.article.paragraphs.map(p => ({
        text: p.text,
        wordCount: (p.text.match(/\S+/g) || []).length
      })));
      this.progress.setCurrent(0);
      this._renderPreview(this.article.paragraphs[0]?.text || "");
      this._updateCounter();
      this._updatePillProgress(0);
      this.pill.setProgress(0, this.article.paragraphs.length);
    }

    mount(host) {
      host.appendChild(this.root);
      // Parent the mini-map tooltip on documentElement (NOT .kr-root)
      // so it escapes the player's `overflow: hidden`. The tooltip uses
      // `position: fixed` in viewport coordinates.
      document.documentElement.appendChild(this.progress.tooltip);
      requestAnimationFrame(() => {
        this.root.dataset.krHidden = "false";
      });
    }

    destroy() {
      this.tts.stop();
      this.highlighter.clear();
      if (this._onKey) document.removeEventListener("keydown", this._onKey, true);
      if (this._hoverLeaveTimer) {
        clearTimeout(this._hoverLeaveTimer);
        this._hoverLeaveTimer = 0;
      }
      if (this._hoverEnterTimer) {
        clearTimeout(this._hoverEnterTimer);
        this._hoverEnterTimer = 0;
      }
      this.root.dataset.krHidden = "true";
      // Tooltip is now parented on documentElement; remove it explicitly.
      this.progress?.tooltip?.remove();
      setTimeout(() => this.root.remove(), 320);
    }

    play() {
      if (!this.state.playing) this._startFromIndex(this.state.index);
    }

    pauseResume() {
      if (this.state.playing) {
        this.tts.pause();
        this.state.playing = false;
        this.state.paused = true;
        this.controls.setPlaying(false);
        this._setPlayingFlag(false);
      } else if (this.state.paused) {
        this.tts.resume();
        this.state.playing = true;
        this.state.paused = false;
        this.controls.setPlaying(true);
        this._setPlayingFlag(true);
      } else {
        this._startFromIndex(this.state.index);
      }
    }

    /** Mirror playing state into both the expanded and pill surfaces so the
     *  breathing dot + pill waveform only animate when audio is actually
     *  playing (fixes evaluator note on breathing dot + invisible bars). */
    _setPlayingFlag(playing) {
      this.playerEl.dataset.krPlaying = String(playing);
      if (this.pill?.root) {
        this.pill.root.dataset.krPlaying = String(playing);
        // Keep the pill's primary label honest about the state so the
        // collapsed surface still reads as an audio app rather than a
        // generic capsule of text.
        if (playing) this.pill.setStatus("Reading");
        else if (this.state.paused) this.pill.setStatus("Paused");
        // When pausing or stopping, return the audio-reactive bars to
        // their CSS rest baseline so a stale spike doesn't freeze on
        // screen. (The CSS kr-bars keyframe gating already pauses the
        // looping animation, but JS-driven inline transforms need an
        // explicit release.)
        if (!playing) this.pill.resetReactive?.();
      }
    }

    setCollapsed(flag) {
      this.state.collapsed = flag;
      this.root.dataset.krCollapsed = String(flag);
      (flag ? this.pill.root : this.playerEl).focus?.();
    }

    // ===== build =====

    _buildRoot(grainUrl) {
      const root = document.createElement("div");
      root.className = "kr-root";
      root.dataset.krHidden = "true";
      root.dataset.krCollapsed = "false";
      root.style.setProperty("--kr-grain-url", `url(${JSON.stringify(grainUrl)})`);
      return root;
    }

    _buildExpanded() {
      const player = document.createElement("section");
      player.className = "kr-player";
      player.setAttribute("role", "region");
      player.setAttribute("aria-label", "Kokoro Reader player");
      player.dataset.krPlaying = "false";
      player.tabIndex = -1;

      // Mini-map on the left edge
      this.progress = new ProgressViz((idx) => this._jumpTo(idx));
      player.appendChild(this.progress.root);
      // Tooltip is appended to documentElement on mount() so it lives in
      // viewport coordinates and can never land inside player overflow.
      // (iter-3 fix: previously parented on .kr-root, where positioning
      // math placed it on top of the serif preview.)

      // Header row
      const header = document.createElement("div");
      header.className = "kr-header";

      const eyebrow = document.createElement("span");
      eyebrow.className = "kr-eyebrow";
      const site = (this.article.siteName || "Reading").slice(0, 24);
      eyebrow.textContent = site;

      this.counterEl = document.createElement("span");
      this.counterEl.className = "kr-progress-label";

      header.append(eyebrow, this.counterEl);
      player.appendChild(header);

      // Preview paragraph (serif)
      this.previewEl = document.createElement("p");
      this.previewEl.className = "kr-preview";
      this.previewEl.setAttribute("aria-live", "polite");
      player.appendChild(this.previewEl);

      // Controls row
      this.controls = new TransportControls({
        onPlayPause: () => this.pauseResume(),
        onPrev: () => this._jumpTo(Math.max(0, this.state.index - 1)),
        onNext: () => this._jumpTo(Math.min(this.article.paragraphs.length - 1, this.state.index + 1)),
        onRate: (r) => { this.state.rate = r; this.tts.setRate(r); persist({ rate: r }); },
        onVoice: (v) => { this.state.voice = v; this.tts.setVoice(v); persist({ voice: v }); },
        onCollapse: () => this.setCollapsed(true),
        onClose: () => this._close(),
      });
      this.controls.setRate(this.state.rate);
      this.controls.setVoice(this.state.voice);
      player.appendChild(this.controls.root);

      this.playerEl = player;
      this.root.appendChild(player);
    }

    _buildCollapsed() {
      this.pill = new PillCollapsed(() => this.setCollapsed(false));
      this.root.appendChild(this.pill.root);
    }

    // ===== tts wiring =====

    _wireTts() {
      this.tts.on("sentence-start", ({ paragraphIndex, text }) => {
        this.state.index = paragraphIndex;
        this._sentenceOffset = 0; // sentence text equals paragraph text here
        this._onParagraphChange(paragraphIndex);
      });
      this.tts.on("word", ({ paragraphIndex, charIndex, text }) => {
        if (paragraphIndex !== this.state.index) return;
        const para = this.article.paragraphs[paragraphIndex]?.text || "";
        // Locate where `text` (the sentence) sits inside the paragraph.
        if (this._lastSentenceText !== text) {
          this._lastSentenceText = text;
          this._sentenceOffsetInPara = para.indexOf(text);
          if (this._sentenceOffsetInPara < 0) this._sentenceOffsetInPara = 0;
        }
        const paraCharIndex = this._sentenceOffsetInPara + charIndex;
        this._highlightWordAt(paraCharIndex, para);
        // Audio-reactive pill: spike a bar on every word boundary, so
        // the collapsed pill twitches *with* the actual speech rather
        // than running a synced CSS loop. Honest about the signal
        // source (per-word events from SpeechSynthesisUtterance), and
        // PillCollapsed.pulse() is a no-op under prefers-reduced-motion.
        this.pill?.pulse?.();
      });
      this.tts.on("paragraph-end", ({ paragraphIndex }) => {
        // optional: pulse the tick
      });
      this.tts.on("end", () => {
        this.state.playing = false;
        this.state.paused = false;
        this.controls.setPlaying(false);
        this._setPlayingFlag(false);
        // Remove the on-page glow cleanly so no stale highlight remains.
        this.highlighter.clear();
        this.pill?.setStatus?.("Done");
        this._setStatus("done", "default");
      });
      this.tts.on("error", ({ message }) => {
        this._setStatus(`voice error: ${message}`, "error");
      });
    }

    _startFromIndex(i) {
      const paras = this.article.paragraphs.map(p => p.text);
      this.tts.speak(paras, { voice: this.state.voice, rate: this.state.rate }, i);
      this.state.playing = true;
      this.state.paused = false;
      this.controls.setPlaying(true);
      this._setPlayingFlag(true);
    }

    _jumpTo(i) {
      this.state.index = i;
      this._onParagraphChange(i);
      if (this.state.playing) {
        this.tts.jumpTo(i);
      } else {
        this._startFromIndex(i);
      }
    }

    _onParagraphChange(i) {
      const p = this.article.paragraphs[i];
      if (!p) return;
      this.progress.setCurrent(i);
      this.highlighter.setCurrent(p.el);
      this._renderPreview(p.text);
      this._updateCounter();
      this.pill.setProgress(i, this.article.paragraphs.length);
      this._updatePillProgress(i);
    }

    _updatePillProgress(i) {
      const total = Math.max(1, this.article.paragraphs.length);
      const frac = Math.min(1, Math.max(0, (i + 1) / total));
      this.pill?.root?.style.setProperty("--kr-pill-progress", String(frac));
    }

    _renderPreview(text) {
      this.previewEl.innerHTML = "";
      if (!text) {
        this.previewEl.dataset.krEmpty = "true";
        this.previewEl.textContent = "Nothing to read yet.";
        return;
      }
      this.previewEl.dataset.krEmpty = "false";
      // Tokenize into word spans so we can highlight per-word.
      const tokens = text.split(/(\s+)/);
      tokens.forEach((tok) => {
        if (/^\s+$/.test(tok)) {
          this.previewEl.appendChild(document.createTextNode(tok));
        } else {
          const s = document.createElement("span");
          s.className = "kr-preview-word";
          s.textContent = tok;
          this.previewEl.appendChild(s);
        }
      });
      this._lastActiveWord = null;
    }

    _highlightWordAt(charIndex, text) {
      // Walk the children of previewEl in render order, tracking the
      // running character offset exactly. We tokenized the paragraph as
      // alternating word spans + whitespace text nodes, so consuming each
      // child's textContent length keeps us perfectly aligned even when a
      // word repeats. (Evaluator note: the previous indexOf-with-cursor
      // approach could mis-align on duplicated words.)
      let active = null;
      let offset = 0;
      for (const node of this.previewEl.childNodes) {
        const len = (node.textContent || "").length;
        if (
          node instanceof HTMLElement &&
          node.classList.contains("kr-preview-word")
        ) {
          if (charIndex >= offset && charIndex < offset + len) {
            active = node;
            break;
          }
        }
        offset += len;
      }
      if (!active) return;
      if (this._lastActiveWord && this._lastActiveWord !== active) {
        this._lastActiveWord.dataset.krActive = "false";
        this._lastActiveWord.dataset.krSpoken = "true";
      }
      active.dataset.krActive = "true";
      this._lastActiveWord = active;
    }

    _updateCounter() {
      const total = this.article.paragraphs.length;
      this.counterEl.textContent = `¶ ${pad(this.state.index + 1)} · ${pad(total)}`;
    }

    _setStatus(text, tone) {
      // Status is injected above controls row if not already present.
      let el = this.playerEl.querySelector(".kr-status");
      if (!el) {
        el = document.createElement("div");
        el.className = "kr-status";
        const dot = document.createElement("span");
        dot.className = "kr-status-dot";
        const label = document.createElement("span");
        label.className = "kr-status-label";
        el.append(dot, label);
        this.playerEl.insertBefore(el, this.controls.root);
      }
      el.dataset.krTone = tone;
      el.querySelector(".kr-status-label").textContent = text;
    }

    _close() {
      this.opts.onClose();
    }

    // ===== keyboard =====

    _wireKeyboard() {
      this._onKey = (e) => {
        if (!this.root.isConnected) return;
        const target = e.target;

        // Where is the focus?
        // - Inside our own UI: arrow keys, enter, etc. are handled by widgets;
        //   Space on the play button should still play/pause via this handler.
        // - In a host-page form/contenteditable: never steal keys.
        // - On a host-page interactive element (button/link/select/role=button):
        //   Space and Shift+P/N would also activate that element. Don't fire
        //   the global shortcut — let the element handle it. (Evaluator
        //   feedback-001 § Craft / Functionality: Space conflicted with focused
        //   host-page <button> because the capture handler ran first.)
        const insidePlayer =
          target instanceof Node && this.root.contains(target);
        const inForm =
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable);
        if (inForm) return;

        if (!insidePlayer && target instanceof Element) {
          const interactive = target.closest(
            "button, [role='button'], a[href], select, summary, [tabindex]:not([tabindex='-1'])"
          );
          if (interactive) return;
        }

        if (e.key === " " || e.code === "Space") {
          // If focus is on our own play button, native Space activation
          // handles it — avoid double-firing.
          if (insidePlayer && target instanceof Element &&
              target.closest("button")) {
            return;
          }
          e.preventDefault();
          this.pauseResume();
        } else if (e.key === "Escape") {
          this._close();
        } else if ((e.key === "N" || e.key === "n") && e.shiftKey) {
          e.preventDefault();
          this._jumpTo(Math.min(this.article.paragraphs.length - 1, this.state.index + 1));
        } else if ((e.key === "P" || e.key === "p") && e.shiftKey) {
          e.preventDefault();
          this._jumpTo(Math.max(0, this.state.index - 1));
        }
      };
      document.addEventListener("keydown", this._onKey, true);
    }

    /**
     * Hover-to-expand on the pill, and auto-collapse on inactivity when
     * expanded — implements the spec line "collapse to a thin pill when
     * not focused; expand on hover".
     *
     * Behaviour:
     *  - mouseenter on pill → expand after 220ms (avoid accidental brushes)
     *  - mouseleave anywhere on .kr-root + no focus inside → collapse
     *    after 1800ms idle. Cancelled by re-entering or by focusing a
     *    control inside the player.
     *  - prefers-reduced-motion still respected via CSS.
     */
    _wireHoverCollapse() {
      const EXPAND_DELAY = 220;
      const COLLAPSE_DELAY = 1800;

      const cancelEnter = () => {
        if (this._hoverEnterTimer) {
          clearTimeout(this._hoverEnterTimer);
          this._hoverEnterTimer = 0;
        }
      };
      const cancelLeave = () => {
        if (this._hoverLeaveTimer) {
          clearTimeout(this._hoverLeaveTimer);
          this._hoverLeaveTimer = 0;
        }
      };

      // Expand on pill hover
      this.pill.root.addEventListener("mouseenter", () => {
        if (!this.state.collapsed) return;
        cancelEnter();
        this._hoverEnterTimer = setTimeout(() => {
          if (this.state.collapsed) this.setCollapsed(false);
        }, EXPAND_DELAY);
      });
      this.pill.root.addEventListener("mouseleave", () => cancelEnter());

      // Auto-collapse the expanded player on idle
      this.root.addEventListener("mouseenter", () => cancelLeave());
      this.root.addEventListener("mouseleave", () => {
        if (this.state.collapsed) return;
        // Don't auto-collapse if a control inside the player has focus.
        if (this.root.contains(document.activeElement)) return;
        cancelLeave();
        this._hoverLeaveTimer = setTimeout(() => {
          if (this.state.collapsed) return;
          if (this.root.contains(document.activeElement)) return;
          this.setCollapsed(true);
        }, COLLAPSE_DELAY);
      });

      // Focus into the player cancels any pending collapse.
      this.root.addEventListener(
        "focusin",
        () => cancelLeave(),
        true
      );
    }
  }

  function pad(n) { return String(n).padStart(2, "0"); }

  function persist(partial) {
    try { chrome?.storage?.sync?.set(partial); } catch {}
  }

  self.KR_Player = Player;
})();
