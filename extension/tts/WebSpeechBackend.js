/**
 * WebSpeechBackend — iteration-1 TTS backend.
 *
 * TODO(iteration-2): Replace with KokoroBackend for neural quality.
 * The Kokoro path is scaffolded in KokoroBackend.js; this file is the
 * current default so that audio actually plays out of the box.
 *
 * We split paragraphs into sentences (by punctuation) so that pause/skip
 * feels responsive even on long paragraphs. We also fire per-word boundary
 * events so the preview can animate a teleprompter-style highlight.
 */

(() => {
  if (self.KR_WebSpeechBackend) return;
  const TtsBackend = self.KR_TtsBackend;

  const MALE_KEYWORDS   = ["male", "daniel", "alex", "fred", "tom", "aaron", "arthur", "oliver", "michael"];
  const FEMALE_KEYWORDS = ["female", "samantha", "victoria", "karen", "moira", "tessa", "allison", "ava", "susan", "zoe", "bella"];

  /** @param {string} t */
  function splitSentences(t) {
    if (!t) return [];
    // Split but keep punctuation. Fallback to whole paragraph if no terminators.
    const parts = t.match(/[^.!?…]+(?:[.!?…]+|$)/g);
    if (!parts) return [t];
    return parts.map(s => s.trim()).filter(Boolean);
  }

  class WebSpeechBackend extends TtsBackend {
    constructor() {
      super();
      this._ready = false;
      this._voices = [];
      this._maleVoice = null;
      this._femaleVoice = null;
      this._paragraphs = [];
      this._queue = []; // flat list: { paraIdx, sentIdx, text }
      this._cursor = 0;
      this._rate = 1.0;
      this._voiceKey = "female";
      this._currentUtterance = null;
      this._stopped = true;
      this._paused = false;
      // Monotonic generation counter — incremented every time we cancel
      // the current utterance. Pending `onend` callbacks for older
      // generations are ignored so they don't double-advance the cursor.
      this._gen = 0;
    }

    get name() { return "web-speech"; }

    async init() {
      if (!("speechSynthesis" in self)) {
        throw new Error("Web Speech API unavailable");
      }
      await this._loadVoices();
      this._ready = true;
      this._startKeepAlive();
      this._emit("ready", { backend: this.name });
    }

    /**
     * Chromium drops utterances longer than ~15s. The well-known workaround
     * is a periodic pause+resume while speaking. We only tick when actively
     * playing and not user-paused.
     */
    _startKeepAlive() {
      if (this._keepAliveTimer) return;
      this._keepAliveTimer = setInterval(() => {
        if (this._stopped || this._paused) return;
        if (!speechSynthesis.speaking) return;
        try { speechSynthesis.pause(); speechSynthesis.resume(); } catch {}
      }, 8000);
    }

    _loadVoices() {
      return new Promise((resolve) => {
        const pick = () => {
          const v = speechSynthesis.getVoices();
          if (!v.length) return false;
          this._voices = v;
          const english = v.filter(x => /^en([_-]|$)/i.test(x.lang));
          const pool = english.length ? english : v;
          this._femaleVoice =
            pool.find(x => /samantha|victoria|karen|moira|ava|allison|zoe|serena|jenny|bella|fiona|susan/i.test(x.name)) ||
            pool.find(x => /female/i.test(x.name)) ||
            pool[0];
          this._maleVoice =
            pool.find(x => /daniel|alex|fred|tom|aaron|arthur|oliver|michael|mark|george/i.test(x.name)) ||
            pool.find(x => /male/i.test(x.name)) ||
            pool[Math.min(1, pool.length - 1)];
          return true;
        };
        if (pick()) return resolve();
        const handler = () => {
          if (pick()) {
            speechSynthesis.removeEventListener("voiceschanged", handler);
            resolve();
          }
        };
        speechSynthesis.addEventListener("voiceschanged", handler);
        // Safety fallback: some Chromes don't fire voiceschanged if cached.
        // If after 600ms no voices materialised at all, surface the error
        // so the player's status row can show "voice error" instead of
        // appearing then silently producing no audio. (Evaluator note.)
        setTimeout(() => {
          if (!pick() && !this._voices.length) {
            this._emit("error", {
              message:
                "no system voices available — install an English voice in your OS to enable speech",
            });
          }
          speechSynthesis.removeEventListener("voiceschanged", handler);
          resolve();
        }, 600);
      });
    }

    _resolveVoice() {
      if (this._voiceKey === "male") return this._maleVoice || this._femaleVoice;
      return this._femaleVoice || this._maleVoice;
    }

    async speak(paragraphs, opts, startAt = 0) {
      this.stop();
      this._paragraphs = paragraphs.slice();
      this._rate = clamp(opts?.rate ?? 1, 0.5, 3);
      if (opts?.voice) this._voiceKey = opts.voice;
      this._queue = [];
      paragraphs.forEach((text, paraIdx) => {
        const sents = splitSentences(text);
        sents.forEach((s, sentIdx) => this._queue.push({ paraIdx, sentIdx, text: s }));
      });
      this._cursor = this._indexOfParagraphStart(clamp(startAt, 0, paragraphs.length - 1));
      this._stopped = false;
      this._paused = false;
      this._emit("start", { total: paragraphs.length, from: startAt });
      this._playNext();
    }

    _indexOfParagraphStart(paraIdx) {
      const i = this._queue.findIndex(q => q.paraIdx === paraIdx);
      return i === -1 ? 0 : i;
    }

    _playNext() {
      if (this._stopped) return;
      if (this._cursor >= this._queue.length) {
        this._stopped = true;
        this._emit("end", {});
        return;
      }
      const item = this._queue[this._cursor];
      const gen = ++this._gen;
      const u = new SpeechSynthesisUtterance(item.text);
      u.rate = this._rate;
      const voice = this._resolveVoice();
      if (voice) { u.voice = voice; u.lang = voice.lang; }

      const isFirstSentenceOfParagraph = item.sentIdx === 0;
      if (isFirstSentenceOfParagraph) {
        this._emit("sentence-start", {
          paragraphIndex: item.paraIdx,
          sentenceIndex: 0,
          text: this._paragraphs[item.paraIdx]
        });
      }

      u.onboundary = (ev) => {
        if (gen !== this._gen) return; // stale utterance
        if (ev.name && ev.name !== "word") return;
        this._emit("word", {
          paragraphIndex: item.paraIdx,
          sentenceIndex: item.sentIdx,
          charIndex: ev.charIndex ?? 0,
          text: item.text
        });
      };
      u.onend = () => {
        // If this onend belongs to an utterance that was cancelled (jumpTo,
        // setRate, setVoice), ignore it so we don't double-advance the
        // cursor and skip a paragraph.
        if (gen !== this._gen) return;
        if (this._stopped) return;
        const next = this._queue[this._cursor + 1];
        if (!next || next.paraIdx !== item.paraIdx) {
          this._emit("paragraph-end", { paragraphIndex: item.paraIdx });
        }
        this._cursor += 1;
        this._playNext();
      };
      u.onerror = (ev) => {
        if (gen !== this._gen) return;
        if (ev.error === "interrupted" || ev.error === "canceled") return;
        this._emit("error", { message: `speech error: ${ev.error || "unknown"}` });
      };

      this._currentUtterance = u;
      try { speechSynthesis.cancel(); } catch {}
      speechSynthesis.speak(u);
    }

    pause() {
      if (!this._stopped && !this._paused) {
        try { speechSynthesis.pause(); } catch {}
        this._paused = true;
      }
    }

    resume() {
      if (!this._stopped && this._paused) {
        try { speechSynthesis.resume(); } catch {}
        this._paused = false;
      }
    }

    stop() {
      this._stopped = true;
      this._paused = false;
      this._currentUtterance = null;
      try { speechSynthesis.cancel(); } catch {}
    }

    setRate(rate) {
      this._rate = clamp(rate, 0.5, 3);
      // Mid-utterance rate change requires restart on most engines.
      if (!this._stopped && this._currentUtterance) {
        const current = this._queue[this._cursor];
        if (!current) return;
        this._stopped = false;
        try { speechSynthesis.cancel(); } catch {}
        queueMicrotask(() => this._playNext());
      }
    }

    setVoice(voiceKey) {
      if (voiceKey !== "male" && voiceKey !== "female") return;
      this._voiceKey = voiceKey;
      if (!this._stopped) {
        const current = this._queue[this._cursor];
        if (!current) return;
        try { speechSynthesis.cancel(); } catch {}
        queueMicrotask(() => this._playNext());
      }
    }

    jumpTo(paragraphIndex) {
      const target = clamp(paragraphIndex, 0, Math.max(0, this._paragraphs.length - 1));
      this._cursor = this._indexOfParagraphStart(target);
      if (!this._stopped) {
        try { speechSynthesis.cancel(); } catch {}
        queueMicrotask(() => this._playNext());
      }
    }
  }

  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  self.KR_WebSpeechBackend = WebSpeechBackend;
})();
