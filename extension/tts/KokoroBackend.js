/**
 * KokoroBackend — scaffold for iteration 2.
 *
 * Design:
 *   - Spawn a Web Worker at tts/worker/kokoro-worker.js
 *   - Worker loads onnxruntime-web (WASM + SIMD) and the Kokoro-82M ONNX
 *     from `onnx-community/Kokoro-82M-v1.0-ONNX` (Hugging Face).
 *   - Voice packs `am_michael` (male) / `af_bella` (female) are downloaded
 *     alongside the model on first use. User consent is required because
 *     the weights are ~80MB — we surface a "Download voice (82MB)" state
 *     in the player.
 *   - Worker emits PCM buffers as they are generated, sentence by sentence.
 *     The main thread decodes them through an AudioContext so playback
 *     can begin on sentence 1 while sentence 2 is still synthesizing.
 *
 * This file is intentionally stub-complete for iteration 1: construction
 * fails fast so the content script transparently falls back to
 * WebSpeechBackend. The TtsBackend interface shape is stable.
 *
 * TODO(iteration-2):
 *   - Download + cache model in chrome.storage + IndexedDB
 *   - Worker-side tokenizer (phonemizer or misaki)
 *   - Audio queue with gapless splice
 *   - Progress + per-word boundaries from phoneme timings
 */

(() => {
  if (self.KR_KokoroBackend) return;
  const TtsBackend = self.KR_TtsBackend;

  class KokoroBackend extends TtsBackend {
    constructor() {
      super();
      this._ready = false;
    }

    get name() { return "kokoro"; }

    async init() {
      // Intentionally not ready in iteration 1.
      // Check if the model has been pre-downloaded into chrome.storage.local
      // in a future iteration; for now, throw to signal fallback.
      throw new Error("KokoroBackend not yet wired; using Web Speech fallback for iteration 1");
    }

    async speak() { throw new Error("not ready"); }
    pause()       {}
    resume()      {}
    stop()        {}
    setRate()     {}
    setVoice()    {}
    jumpTo()      {}
  }

  self.KR_KokoroBackend = KokoroBackend;
})();
