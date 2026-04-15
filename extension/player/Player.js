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

      this.progress.render(this.article.paragraphs.map(p => ({
        wordCount: (p.text.match(/\S+/g) || []).length
      })));
      this.progress.setCurrent(0);
      this._renderPreview(this.article.paragraphs[0]?.text || "");
      this._updateCounter();
    }

    mount(host) {
      host.appendChild(this.root);
      requestAnimationFrame(() => {
        this.root.dataset.krHidden = "false";
      });
    }

    destroy() {
      this.tts.stop();
      this.highlighter.clear();
      if (this._onKey) document.removeEventListener("keydown", this._onKey, true);
      this.root.dataset.krHidden = "true";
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
        this.playerEl.dataset.krPlaying = "false";
      } else if (this.state.paused) {
        this.tts.resume();
        this.state.playing = true;
        this.state.paused = false;
        this.controls.setPlaying(true);
        this.playerEl.dataset.krPlaying = "true";
      } else {
        this._startFromIndex(this.state.index);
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
      });
      this.tts.on("paragraph-end", ({ paragraphIndex }) => {
        // optional: pulse the tick
      });
      this.tts.on("end", () => {
        this.state.playing = false;
        this.state.paused = false;
        this.controls.setPlaying(false);
        this.playerEl.dataset.krPlaying = "false";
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
      this.playerEl.dataset.krPlaying = "true";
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
      // Walk the spans we created, find the one whose range covers charIndex.
      const spans = this.previewEl.querySelectorAll(".kr-preview-word");
      let pos = 0;
      let active = null;
      for (const s of spans) {
        const start = text.indexOf(s.textContent, pos);
        if (start === -1) continue;
        const end = start + s.textContent.length;
        if (charIndex >= start && charIndex < end) { active = s; break; }
        pos = end;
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
        const inForm = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
        if (inForm) return;
        if (e.key === " " || e.code === "Space") {
          e.preventDefault();
          this.pauseResume();
        } else if (e.key === "Escape") {
          this._close();
        } else if (e.key === "N" && e.shiftKey) {
          e.preventDefault();
          this._jumpTo(Math.min(this.article.paragraphs.length - 1, this.state.index + 1));
        } else if (e.key === "P" && e.shiftKey) {
          e.preventDefault();
          this._jumpTo(Math.max(0, this.state.index - 1));
        }
      };
      document.addEventListener("keydown", this._onKey, true);
    }
  }

  function pad(n) { return String(n).padStart(2, "0"); }

  function persist(partial) {
    try { chrome?.storage?.sync?.set(partial); } catch {}
  }

  self.KR_Player = Player;
})();
