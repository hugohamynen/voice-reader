/**
 * PiperBackend — neural TTS via the bundled Piper ONNX pipeline.
 *
 * Talks to the offscreen document (through the service worker) using the
 * { target: "kr-sw-tts", action, ... } message shape. The offscreen side
 * does the phonemize + ONNX inference and returns a WAV ArrayBuffer,
 * which we decode with AudioContext and play through a gapless queue.
 *
 * The shape of events mirrors WebSpeechBackend so the Player doesn't
 * need to care which backend is active:
 *   "ready"          — backend pipeline verified
 *   "start"          — first sentence started playing
 *   "sentence-start" — { paragraphIndex, sentenceIndex, text }
 *   "paragraph-end"  — { paragraphIndex }
 *   "end"            — queue drained
 *   "error"          — { message }
 *   "progress"       — { loaded, total }  (first-time voice download)
 *
 * Design notes
 *   - Generation counter (_gen) discards stale synthesize replies after
 *     stop()/jumpTo(), so out-of-order audio never sneaks back in.
 *   - We synthesize one sentence ahead of the playhead. That hides most
 *     of Piper's ~200-600ms per-sentence inference behind playback.
 *   - playbackRate lives on the AudioBufferSourceNode; changing _rate
 *     affects the next source (and re-assigns on active one too).
 */

(() => {
  if (self.KR_PiperBackend) return;
  const TtsBackend = self.KR_TtsBackend;

  // Voice ID aliases — the Player asks for "male"/"female" abstractly;
  // we map onto the specific Piper voice IDs we ship with.
  const VOICE_ALIAS = {
    female: "en_US-amy-low",
    male: "en_US-ryan-low",
  };

  const ABBREV = new Set([
    "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "fr",
    "vs", "etc", "eg", "ie", "cf", "approx", "no",
    "inc", "ltd", "co", "corp",
    "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
    "mon", "tue", "wed", "thu", "fri", "sat", "sun",
  ]);

  function splitSentences(t) {
    if (!t) return [];
    const raw = t.match(/[^.!?…]+(?:[.!?…]+|$)/g);
    if (!raw) return [t];
    const out = [];
    for (const piece of raw) {
      if (out.length === 0) { out.push(piece); continue; }
      const prev = out[out.length - 1];
      if (endsWithAbbreviation(prev)) {
        out[out.length - 1] = prev.trimEnd() + " " + piece.trimStart();
      } else {
        out.push(piece);
      }
    }
    return out.map(s => s.trim()).filter(Boolean);
  }

  function endsWithAbbreviation(s) {
    if (!s) return false;
    const trimmed = s.replace(/\s+$/, "");
    if (!/\.$/.test(trimmed)) return false;
    if (/[!?…]$/.test(trimmed)) return false;
    const m = trimmed.match(/([A-Za-z]+)\.$/);
    if (!m) return false;
    const word = m[1].toLowerCase();
    if (word.length === 1) return true;
    if (ABBREV.has(word)) return true;
    if (/[A-Za-z]\.[A-Za-z]\.$/.test(trimmed)) return true;
    return false;
  }

  class PiperBackend extends TtsBackend {
    constructor() {
      super();
      this._ready = false;
      this._voiceKey = "female";
      /** Voice keys ("male"/"female") that have been successfully ensured
       *  at least once this session. Used to distinguish instant switches
       *  from first-time switches (which require a model download). */
      this._loadedVoices = new Set();
      this._rate = 1.0;
      this._audioCtx = null;
      this._paragraphs = [];
      this._queue = []; // [{ paraIdx, sentIdx, text }]
      this._cursor = 0;
      this._stopped = true;
      this._paused = false;
      this._gen = 0;

      // Playback pipeline state
      this._currentSource = null;   // AudioBufferSourceNode currently playing
      this._currentSentence = null; // { paraIdx, sentIdx, text } currently playing
      this._nextBufferPromise = null; // promise resolving to next AudioBuffer

      this._messageListener = (msg) => this._onRuntimeMessage(msg);
      try {
        chrome.runtime.onMessage.addListener(this._messageListener);
      } catch {
        // Non-extension context (tests) — ignore
      }
    }

    get name() { return "piper"; }

    async init() {
      // Verify pipeline reachable. Don't download the model yet —
      // that happens lazily on first speak() so the Player can show a
      // "Loading voice…" state while download streams.
      const resp = await this._call({ action: "ping" });
      if (!resp?.ok) {
        throw new Error(resp?.error || "piper ping failed");
      }
      this._ready = true;
      this._emit("ready");
    }

    async speak(paragraphs, opts, startAt = 0, startSentenceAt = 0) {
      if (!Array.isArray(paragraphs) || paragraphs.length === 0) return;
      this.stop();
      this._stopped = false;
      this._paused = false;
      this._paragraphs = paragraphs.slice();
      this._voiceKey = opts?.voice === "male" ? "male" : "female";
      this._rate = clampRate(opts?.rate);
      this._cursor = 0;
      const gen = ++this._gen;

      // Flatten to a queue of sentences, skipping anything before
      // startAt (paragraph) / startSentenceAt (sentence-within-paragraph).
      this._queue = [];
      for (let p = 0; p < this._paragraphs.length; p++) {
        if (p < startAt) continue;
        const sents = splitSentences(this._paragraphs[p]);
        for (let s = 0; s < sents.length; s++) {
          if (p === startAt && s < startSentenceAt) continue;
          this._queue.push({ paraIdx: p, sentIdx: s, text: sents[s] });
        }
      }
      if (this._queue.length === 0) {
        this._emit("end");
        return;
      }

      // Ensure the model is loaded before synthesizing the first sentence.
      // This call blocks on a ~63 MB download on first use per voice.
      // Emit voice-loading/voice-loaded around it so the UI can lock
      // controls while the new model streams in.
      const loadVoice = this._voiceKey;
      const needsLoad = !this._loadedVoices.has(loadVoice);
      if (needsLoad) this._emit("voice-loading", { voice: loadVoice });
      try {
        await this._call({ action: "ensure", voiceId: this._currentVoiceId() });
      } catch (err) {
        if (needsLoad) this._emit("voice-loaded", { voice: loadVoice });
        if (gen !== this._gen) return;
        this._emit("error", { message: String(err?.message || err) });
        return;
      }
      if (needsLoad) {
        this._loadedVoices.add(loadVoice);
        this._emit("voice-loaded", { voice: loadVoice });
      }
      if (gen !== this._gen) return; // superseded by another speak()/stop()

      this._ensureAudioContext();
      this._emit("start");
      // Kick off synthesis + playback pump.
      this._nextBufferPromise = this._synthesizeAt(0);
      await this._playLoop(gen);
    }

    pause() {
      if (this._stopped || this._paused) return;
      this._paused = true;
      this._audioCtx?.suspend().catch(() => {});
    }

    resume() {
      if (this._stopped || !this._paused) return;
      this._paused = false;
      this._audioCtx?.resume().catch(() => {});
    }

    stop() {
      this._gen++;
      this._stopped = true;
      this._paused = false;
      this._queue = [];
      this._cursor = 0;
      try {
        this._currentSource?.stop();
      } catch {}
      this._currentSource = null;
      this._currentSentence = null;
      this._nextBufferPromise = null;
    }

    setRate(rate) {
      this._rate = clampRate(rate);
      if (this._currentSource) {
        try { this._currentSource.playbackRate.value = this._rate; } catch {}
      }
    }

    setVoice(voice) {
      const next = voice === "male" ? "male" : "female";
      if (next === this._voiceKey) return;
      this._voiceKey = next;

      // If we're not actively playing, just warm the new voice for next time.
      if (this._stopped || !this._paragraphs.length) {
        const warmKey = this._voiceKey;
        this._call({ action: "ensure", voiceId: this._currentVoiceId() })
          .then((resp) => { if (resp?.ok) this._loadedVoices.add(warmKey); })
          .catch(() => {});
        return;
      }

      // Mid-playback: stop the current audio and the prefetched buffer
      // (both were synthesized with the old voice) and restart from the
      // exact sentence we were on with the new voice. speak() will call
      // stop() for us, which cancels the current source and bumps _gen
      // so the running _playLoop exits cleanly.
      const paraIdx = this._currentSentence?.paraIdx ?? 0;
      const sentIdx = this._currentSentence?.sentIdx ?? 0;
      const wasPaused = this._paused;
      this.speak(
        this._paragraphs.slice(),
        { voice: this._voiceKey, rate: this._rate },
        paraIdx,
        sentIdx,
      ).catch((err) => this._emit("error", { message: String(err?.message || err) }));
      if (wasPaused) {
        // speak() clears _paused; re-suspend so switching voices while
        // paused doesn't silently start playback.
        queueMicrotask(() => this.pause());
      }
    }

    jumpTo(paragraphIndex) {
      if (!this._paragraphs.length) return;
      const clamped = Math.max(0, Math.min(paragraphIndex, this._paragraphs.length - 1));
      const wasPaused = this._paused;
      this.speak(this._paragraphs, { voice: this._voiceKey, rate: this._rate }, clamped)
        .then(() => { if (wasPaused) this.pause(); })
        .catch((err) => this._emit("error", { message: String(err?.message || err) }));
    }

    destroy() {
      this.stop();
      try { chrome.runtime.onMessage.removeListener(this._messageListener); } catch {}
      try { this._audioCtx?.close(); } catch {}
      this._audioCtx = null;
    }

    // ---------- internals ------------------------------------------------

    _currentVoiceId() {
      return VOICE_ALIAS[this._voiceKey] || VOICE_ALIAS.female;
    }

    _ensureAudioContext() {
      if (!this._audioCtx) {
        this._audioCtx = new (self.AudioContext || self.webkitAudioContext)();
      }
    }

    async _synthesizeAt(index) {
      if (index >= this._queue.length) return null;
      const gen = this._gen;
      const { text } = this._queue[index];
      const resp = await this._call({
        action: "synthesize",
        voiceId: this._currentVoiceId(),
        text,
      });
      if (gen !== this._gen) return null; // stale
      if (!resp?.ok) {
        throw new Error(resp?.error || "synthesize failed");
      }
      // The offscreen doc base64-encodes the WAV because Chrome's
      // extension messaging loses raw ArrayBuffers when crossing the
      // SW↔content-script boundary.
      if (!resp.wavBase64) {
        throw new Error("synthesize: missing wavBase64 payload");
      }
      const arrayBuffer = base64ToArrayBuffer(resp.wavBase64);
      const buffer = await this._audioCtx.decodeAudioData(arrayBuffer);
      return buffer;
    }

    async _playLoop(gen) {
      while (!this._stopped && gen === this._gen && this._cursor < this._queue.length) {
        const current = this._queue[this._cursor];
        let buffer;
        try {
          buffer = await this._nextBufferPromise;
        } catch (err) {
          if (gen !== this._gen) return;
          this._emit("error", { message: String(err?.message || err) });
          this._stopped = true;
          return;
        }
        if (this._stopped || gen !== this._gen) return;
        if (!buffer) {
          this._cursor++;
          continue;
        }

        // Start pre-fetching the sentence after this one.
        const prefetchIdx = this._cursor + 1;
        this._nextBufferPromise = prefetchIdx < this._queue.length
          ? this._synthesizeAt(prefetchIdx).catch((err) => {
              if (gen !== this._gen) return null;
              this._emit("error", { message: String(err?.message || err) });
              return null;
            })
          : Promise.resolve(null);

        this._currentSentence = current;
        this._emit("sentence-start", {
          paragraphIndex: current.paraIdx,
          sentenceIndex: current.sentIdx,
          text: current.text,
        });

        await this._playBuffer(buffer, gen);
        if (gen !== this._gen) return;

        // Check paragraph boundary.
        const next = this._queue[this._cursor + 1];
        if (!next || next.paraIdx !== current.paraIdx) {
          this._emit("paragraph-end", { paragraphIndex: current.paraIdx });
        }
        this._cursor++;
      }
      if (!this._stopped && gen === this._gen) {
        this._emit("end");
      }
      if (gen === this._gen) this._stopped = true;
    }

    _playBuffer(audioBuffer, gen) {
      return new Promise((resolve) => {
        if (this._stopped || gen !== this._gen) { resolve(); return; }
        const src = this._audioCtx.createBufferSource();
        src.buffer = audioBuffer;
        src.playbackRate.value = this._rate;
        src.connect(this._audioCtx.destination);
        this._currentSource = src;
        src.onended = () => {
          if (this._currentSource === src) this._currentSource = null;
          resolve();
        };
        try { src.start(); } catch (e) { resolve(); }
      });
    }

    _call(payload) {
      return new Promise((resolve) => {
        try {
          chrome.runtime.sendMessage(
            { target: "kr-sw-tts", ...payload },
            (resp) => {
              if (chrome.runtime.lastError) {
                resolve({ ok: false, error: chrome.runtime.lastError.message });
              } else {
                resolve(resp);
              }
            }
          );
        } catch (err) {
          resolve({ ok: false, error: String(err?.message || err) });
        }
      });
    }

    _onRuntimeMessage(msg) {
      if (msg?.type === "kr:tts:progress") {
        this._emit("progress", { loaded: msg.loaded, total: msg.total });
      }
    }
  }

  function clampRate(n) {
    const x = Number(n);
    if (!Number.isFinite(x)) return 1;
    return Math.max(0.5, Math.min(2, x));
  }

  function base64ToArrayBuffer(b64) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }

  self.KR_PiperBackend = PiperBackend;
})();
