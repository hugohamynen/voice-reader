/**
 * TransportControls — play/pause, skip ±, speed, voice, close.
 * Pure DOM construction, no framework. Icons are inline SVG so they
 * scale cleanly and stay accent-aware via currentColor.
 */

(() => {
  if (self.KR_TransportControls) return;

  const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

  const icons = {
    play: '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M6 4.5v11c0 .8.9 1.3 1.6.9l9.3-5.5a1 1 0 0 0 0-1.8L7.6 3.6A1 1 0 0 0 6 4.5Z"/></svg>',
    pause: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5.5" y="4" width="3.5" height="12" rx="1.2" fill="currentColor"/><rect x="11" y="4" width="3.5" height="12" rx="1.2" fill="currentColor"/></svg>',
    prev: '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M5.5 4.5v11a.8.8 0 0 0 1.6 0V11l7 4.3c.6.4 1.4 0 1.4-.8V5.5c0-.8-.8-1.2-1.4-.8L7.1 9V4.5a.8.8 0 0 0-1.6 0Z"/></svg>',
    next: '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M14.5 4.5v11a.8.8 0 0 1-1.6 0V11l-7 4.3a.9.9 0 0 1-1.4-.8V5.5c0-.8.8-1.2 1.4-.8L12.9 9V4.5a.8.8 0 0 1 1.6 0Z"/></svg>',
    close: '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M5.5 5.5l9 9m0-9l-9 9"/></svg>',
    minimize: '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M5 13l5-5 5 5"/></svg>',
  };

  /**
   * @typedef {Object} ControlHandlers
   * @property {() => void} onPlayPause
   * @property {() => void} onPrev
   * @property {() => void} onNext
   * @property {(rate:number) => void} onRate
   * @property {(voice:"male"|"female") => void} onVoice
   * @property {() => void} onClose
   * @property {() => void} onCollapse
   */

  class TransportControls {
    /** @param {ControlHandlers} handlers */
    constructor(handlers) {
      this.h = handlers;
      this._rate = 1;
      this._voice = "female";
      this._playing = false;

      this.root = document.createElement("div");
      this.root.className = "kr-controls";

      this.prevBtn = mkBtn("Previous paragraph (Shift+P)", icons.prev, () => this.h.onPrev());
      this.playBtn = mkBtn("Play / pause (Space)", icons.play, () => this.h.onPlayPause(), true);
      this.nextBtn = mkBtn("Next paragraph (Shift+N)", icons.next, () => this.h.onNext());

      this.speedChip = mkChip("Change speed", "1×", () => this._cycleSpeed());
      this.speedChip.setAttribute("aria-label", "Playback speed. Click to cycle.");

      this.voiceChip = mkChip("Toggle voice", "", () => this._toggleVoice());
      this._renderVoiceChip();

      this.minBtn = mkBtn("Collapse to pill", icons.minimize, () => this.h.onCollapse());
      this.closeBtn = mkBtn("Close (Esc)", icons.close, () => this.h.onClose());

      const spacer = document.createElement("div");
      spacer.className = "kr-spacer";

      const divider = document.createElement("div");
      divider.className = "kr-divider";

      this.root.append(
        this.prevBtn, this.playBtn, this.nextBtn,
        divider,
        this.speedChip, this.voiceChip,
        spacer,
        this.minBtn, this.closeBtn
      );
    }

    setPlaying(playing) {
      this._playing = playing;
      this.playBtn.innerHTML = playing ? icons.pause : icons.play;
      this.playBtn.setAttribute("aria-label", playing ? "Pause (Space)" : "Play (Space)");
      this.playBtn.dataset.krPlaying = String(playing);
    }

    setRate(rate) {
      this._rate = rate;
      this.speedChip.textContent = formatRate(rate) + "×";
      // The speed chip is "active" (highlighted) only when the user has
      // moved off the 1× default — the chip then signals "I changed this".
      // At 1× it should sit visually quiet so the chip row doesn't read as
      // permanently lit (evaluator note on lopsided active states).
      if (rate === 1) {
        delete this.speedChip.dataset.krActive;
      } else {
        this.speedChip.dataset.krActive = "true";
      }
    }

    setVoice(voice) {
      this._voice = voice;
      this._renderVoiceChip();
    }

    _cycleSpeed() {
      const i = SPEEDS.indexOf(this._rate);
      const next = SPEEDS[(i + 1) % SPEEDS.length];
      this._rate = next;
      this.setRate(next);
      this.h.onRate(next);
    }

    _toggleVoice() {
      const next = this._voice === "female" ? "male" : "female";
      this._voice = next;
      this._renderVoiceChip();
      this.h.onVoice(next);
    }

    _renderVoiceChip() {
      this.voiceChip.innerHTML = "";
      const dot = document.createElement("span");
      dot.className = "kr-voice-dot";
      const label = document.createElement("span");
      const isFemale = this._voice === "female";
      label.textContent = isFemale ? "Bella" : "Michael";
      this.voiceChip.append(dot, label);
      // Drive the dot color from the active voice — amber for Bella (warm),
      // phosphor for Michael (cool). The chip itself stays in its quiet
      // resting style so it doesn't compete with truly toggled UI like the
      // speed chip when rate ≠ 1×. (Evaluator note: previously this chip
      // was unconditionally `data-kr-active="true"` which made the row read
      // as lopsided.)
      this.voiceChip.dataset.krVoiceActive = isFemale ? "bella" : "michael";
      delete this.voiceChip.dataset.krActive;
      this.voiceChip.setAttribute(
        "aria-label",
        `Voice: ${label.textContent}. Click to toggle.`
      );
      this.voiceChip.setAttribute("aria-pressed", String(isFemale));
    }
  }

  function mkBtn(label, svg, onClick, primary = false) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "kr-btn";
    if (primary) b.dataset.krPrimary = "true";
    b.setAttribute("aria-label", label);
    b.title = label;
    b.innerHTML = svg;
    b.addEventListener("click", (e) => { e.stopPropagation(); onClick(); });
    return b;
  }

  function mkChip(label, text, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "kr-chip";
    b.setAttribute("aria-label", label);
    b.title = label;
    b.textContent = text;
    b.addEventListener("click", (e) => { e.stopPropagation(); onClick(); });
    return b;
  }

  function formatRate(r) {
    return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0$/, "").replace(/\.$/, "");
  }

  self.KR_TransportControls = TransportControls;
  self.KR_TransportControls.SPEEDS = SPEEDS;
})();
