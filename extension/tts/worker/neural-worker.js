/**
 * neural-worker.js — iteration-2 scaffold.
 *
 * Not active in iteration 1. Left here so the worker URL and message
 * shape are pinned. When wired, this worker will:
 *   1. importScripts() onnxruntime-web SIMD build
 *   2. Fetch the neural TTS ONNX model from an extension-local cache
 *   3. Receive { type: "speak", sentences, voice } messages
 *   4. postMessage({ type: "pcm", paragraphIndex, sentenceIndex, chunk })
 *   5. postMessage({ type: "boundary", ... }) for word timings
 *
 * Message protocol kept small and immutable — no mutation of inbound data.
 */

self.onmessage = (ev) => {
  const msg = ev.data || {};
  if (msg.type === "ping") {
    self.postMessage({ type: "pong", ready: false, reason: "neural-not-wired-iter1" });
    return;
  }
  self.postMessage({ type: "error", message: "neural worker not wired in iteration 1" });
};
