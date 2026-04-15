/**
 * offscreen.js — MV3 offscreen document that hosts the Piper TTS pipeline.
 *
 * Why an offscreen document:
 *   Content scripts can't cleanly use OPFS / ES modules / long-lived WASM
 *   workers inside the host page's isolated world. The MV3 offscreen API
 *   gives us a hidden chrome-extension://... page where we can load
 *   onnxruntime-web + the piper_phonemize WASM as classic scripts, cache
 *   the 63 MB voice model in IndexedDB, and run inference off the page.
 *
 * Pipeline per synthesize():
 *   1. phonemize text via piper_phonemize.wasm (espeak-ng bundled in .data)
 *   2. run the Piper ONNX VITS model via onnxruntime-web WASM backend
 *   3. pcm2wav the Float32 output
 *   4. return the WAV ArrayBuffer to the caller (service worker → content script)
 *
 * Messaging:
 *   { target: "kr-offscreen", action: "ping" }            → { ok, pong: true }
 *   { target: "kr-offscreen", action: "ensure", voiceId } → { ok }
 *   { target: "kr-offscreen", action: "synthesize", text, voiceId }
 *                                                        → { ok, wav, sampleRate }
 *
 * Progress events are broadcast (no reply expected):
 *   { type: "kr:tts:progress", voiceId, loaded, total }
 */

(() => {
  const HF_BASE = "https://huggingface.co/diffusionstudio/piper-voices/resolve/main";

  // Keep the voice table small. Low-quality (16 kHz) models are ~63 MB and
  // sound natural enough for narrated reading. Users can extend this later.
  const VOICE_PATH = {
    "en_US-amy-low":  "en/en_US/amy/low/en_US-amy-low.onnx",
    "en_US-ryan-low": "en/en_US/ryan/low/en_US-ryan-low.onnx",
  };

  // ORT configuration. All WASM lives under vendor/ort/ — we must point
  // the loader there, otherwise ort.min.js will try to fetch from its
  // own script URL which works but is worth being explicit about.
  // numThreads=1 avoids SharedArrayBuffer (needs COOP/COEP we don't have).
  ort.env.wasm.wasmPaths = chrome.runtime.getURL("vendor/ort/");
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.simd = true;
  ort.env.wasm.proxy = false;

  /** @type {Map<string, { session: any, config: any }>} */
  const sessions = new Map();

  /** @type {Map<string, Promise<{ session: any, config: any }>>} */
  const sessionPromises = new Map();

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.target !== "kr-offscreen") return undefined;

    (async () => {
      try {
        if (msg.action === "ping") {
          sendResponse({ ok: true, pong: true });
        } else if (msg.action === "ensure") {
          await ensureSession(msg.voiceId);
          sendResponse({ ok: true });
        } else if (msg.action === "synthesize") {
          const result = await synthesize(msg.text, msg.voiceId);
          sendResponse({ ok: true, ...result });
        } else {
          sendResponse({ ok: false, error: `unknown action: ${msg.action}` });
        }
      } catch (err) {
        console.warn("[VoiceReader offscreen] action failed", msg.action, err);
        sendResponse({ ok: false, error: String(err?.message || err) });
      }
    })();
    return true; // async sendResponse
  });

  async function ensureSession(voiceId) {
    if (sessions.has(voiceId)) return sessions.get(voiceId);
    if (sessionPromises.has(voiceId)) return sessionPromises.get(voiceId);

    const p = (async () => {
      const path = VOICE_PATH[voiceId];
      if (!path) throw new Error(`unknown voice: ${voiceId}`);

      const modelUrl = `${HF_BASE}/${path}`;
      const configUrl = `${modelUrl}.json`;

      const [modelBlob, configBlob] = await Promise.all([
        getCachedOrFetch(modelUrl, voiceId),
        getCachedOrFetch(configUrl, voiceId),
      ]);

      const config = JSON.parse(await configBlob.text());
      const session = await ort.InferenceSession.create(
        await modelBlob.arrayBuffer(),
        { executionProviders: ["wasm"] }
      );
      const entry = { session, config };
      sessions.set(voiceId, entry);
      return entry;
    })();

    sessionPromises.set(voiceId, p);
    try {
      return await p;
    } finally {
      sessionPromises.delete(voiceId);
    }
  }

  async function synthesize(text, voiceId) {
    const { session, config } = await ensureSession(voiceId);
    const phonemeIds = await phonemize(text, config.espeak.voice);
    if (!phonemeIds.length) {
      throw new Error("phonemizer returned zero phonemes");
    }

    const inputIds = BigInt64Array.from(phonemeIds, (n) => BigInt(n));
    const feeds = {
      input: new ort.Tensor("int64", inputIds, [1, inputIds.length]),
      input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(inputIds.length)])),
      scales: new ort.Tensor("float32", new Float32Array([
        config.inference.noise_scale,
        config.inference.length_scale,
        config.inference.noise_w,
      ])),
    };
    if (config.speaker_id_map && Object.keys(config.speaker_id_map).length) {
      feeds.sid = new ort.Tensor("int64", BigInt64Array.from([0n]));
    }

    const outputs = await session.run(feeds);
    const pcm = outputs.output.data;
    const wav = pcm2wav(pcm, 1, config.audio.sample_rate);
    // Base64-encode before crossing the SW↔content-script boundary —
    // ArrayBuffer doesn't survive that serializer reliably.
    return {
      wavBase64: arrayBufferToBase64(wav),
      sampleRate: config.audio.sample_rate,
    };
  }

  function arrayBufferToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  /**
   * Runs the piper_phonemize Emscripten module with the given text and
   * espeak voice code. Resolves to an array of phoneme integer IDs.
   */
  function phonemize(text, espeakVoice) {
    return new Promise((resolve, reject) => {
      const input = JSON.stringify([{ text: text.trim() }]);
      let resolved = false;

      // eslint-disable-next-line no-undef
      createPiperPhonemize({
        print: (line) => {
          if (resolved) return;
          try {
            const parsed = JSON.parse(line);
            resolved = true;
            resolve(parsed.phoneme_ids || []);
          } catch (e) {
            reject(new Error(`phonemize parse: ${e}`));
          }
        },
        printErr: (m) => {
          if (!resolved) reject(new Error(`phonemize err: ${m}`));
        },
        locateFile: (url) => {
          if (url.endsWith(".wasm")) return chrome.runtime.getURL("vendor/piper/piper_phonemize.wasm");
          if (url.endsWith(".data")) return chrome.runtime.getURL("vendor/piper/piper_phonemize.data");
          return url;
        },
      }).then((module) => {
        try {
          module.callMain([
            "-l", espeakVoice,
            "--input", input,
            "--espeak_data", "/espeak-ng-data",
          ]);
        } catch (e) {
          reject(e);
        }
      }).catch(reject);
    });
  }

  // ---------- IndexedDB cache (blobs keyed by URL) -----------------------

  let dbPromise = null;
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open("kr-piper-cache", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("blobs");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function idbGet(key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("blobs", "readonly");
      const req = tx.objectStore("blobs").get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(key, blob) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("blobs", "readwrite");
      tx.objectStore("blobs").put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getCachedOrFetch(url, voiceId) {
    const cached = await idbGet(url);
    if (cached) return cached;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`fetch ${url}: ${res.status}`);
    const total = Number(res.headers.get("Content-Length") || 0);
    const reader = res.body?.getReader();
    const chunks = [];
    let loaded = 0;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        broadcastProgress(voiceId, loaded, total);
      }
    } else {
      chunks.push(new Uint8Array(await res.arrayBuffer()));
    }
    const blob = new Blob(chunks, { type: res.headers.get("Content-Type") || "application/octet-stream" });
    try {
      await idbPut(url, blob);
    } catch (e) {
      console.warn("[VoiceReader offscreen] cache write failed", e);
    }
    return blob;
  }

  function broadcastProgress(voiceId, loaded, total) {
    try {
      chrome.runtime.sendMessage({ type: "kr:tts:progress", voiceId, loaded, total });
    } catch {
      // No receivers is fine — SW will re-broadcast to the content script.
    }
  }

  // ---------- PCM (Float32) → WAV (Int16 LE) -----------------------------

  function pcm2wav(pcm, numChannels, sampleRate) {
    const frames = pcm.length;
    const byteRate = sampleRate * numChannels * 2;
    const dataSize = frames * numChannels * 2;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    // RIFF header
    writeStr(view, 0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeStr(view, 8, "WAVE");
    // fmt chunk
    writeStr(view, 12, "fmt ");
    view.setUint32(16, 16, true);          // PCM chunk size
    view.setUint16(20, 1, true);           // format = PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, numChannels * 2, true);
    view.setUint16(34, 16, true);          // bits per sample
    // data chunk
    writeStr(view, 36, "data");
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < frames; i++) {
      const v = Math.max(-1, Math.min(1, pcm[i]));
      view.setInt16(offset, (v * 0x7fff) | 0, true);
      offset += 2;
    }
    return buffer;
  }

  function writeStr(view, offset, s) {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  }

  // Let the service worker know we're alive.
  chrome.runtime.sendMessage({ type: "kr:tts:offscreen-ready" }).catch(() => {});
})();
