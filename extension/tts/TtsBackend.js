/**
 * TtsBackend — the swappable TTS interface.
 *
 * Iteration 1 ships with WebSpeechBackend as the active implementation.
 * Iteration 2 will swap in NeuralBackend (onnxruntime-web + a neural TTS ONNX
 * model in a Web Worker). Both must implement this shape so the Player code does
 * not need to change.
 *
 * Events emitted (via `.on(event, cb)`):
 *   - "start"          — overall playback started for the current queue
 *   - "sentence-start" — { paragraphIndex, sentenceIndex, text }
 *   - "word"           — { paragraphIndex, wordIndex, text, charIndex }
 *   - "paragraph-end"  — { paragraphIndex }
 *   - "end"            — all queued paragraphs finished
 *   - "error"          — { message }
 *   - "ready"          — backend ready for playback (e.g. voices loaded)
 *
 * @typedef {Object} TtsSpeakOptions
 * @property {string} voice         // "male" | "female"
 * @property {number} rate          // 0.75 .. 2
 */

(() => {
  if (self.KR_TtsBackend) return;

  /** @interface */
  class TtsBackend {
    constructor() {
      /** @type {Map<string, Set<Function>>} */
      this._listeners = new Map();
    }

    /** @returns {string} */
    get name() { return "abstract"; }

    /** Prefetch voices / warm up WASM / etc. Returns when ready. */
    async init() { throw new Error("not implemented"); }

    /**
     * Queue an array of paragraph strings for playback.
     * @param {string[]} _paragraphs
     * @param {TtsSpeakOptions} _opts
     * @param {number} [_startAt]
     */
    async speak(_paragraphs, _opts, _startAt) { throw new Error("not implemented"); }

    pause()  { throw new Error("not implemented"); }
    resume() { throw new Error("not implemented"); }
    stop()   { throw new Error("not implemented"); }

    /** @param {number} _rate */
    setRate(_rate) { throw new Error("not implemented"); }

    /** @param {"male"|"female"} _voice */
    setVoice(_voice) { throw new Error("not implemented"); }

    /** Jump to a paragraph index (0-based). Backend must continue from there. */
    jumpTo(_paragraphIndex) { throw new Error("not implemented"); }

    on(event, cb) {
      if (!this._listeners.has(event)) this._listeners.set(event, new Set());
      this._listeners.get(event).add(cb);
      return () => this._listeners.get(event)?.delete(cb);
    }

    _emit(event, payload) {
      const set = this._listeners.get(event);
      if (!set) return;
      for (const cb of set) {
        try { cb(payload); } catch (err) { console.warn("[VoiceReader] listener error", err); }
      }
    }
  }

  self.KR_TtsBackend = TtsBackend;
})();
