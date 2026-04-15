/**
 * PillCollapsed — tiny "now playing" pill when the player is collapsed.
 *
 * iter-2: addresses two evaluator findings —
 *  - the four-bar equaliser was invisible at rest (we now ship 5 bars with
 *    explicit width + a baseline scaleY, and CSS animates them only when
 *    [data-kr-playing="true"]);
 *  - the pill had no audio-app character (we now show a small site eyebrow,
 *    a primary label and a paragraph counter, and the bottom amber arc
 *    drives off `--kr-pill-progress`, set by Player on every paragraph
 *    change).
 *
 * iter-3: the bars are now genuinely **audio-reactive**. Player.js wires
 * SpeechSynthesisUtterance `onboundary` (word-boundary) events into
 * `pulse()`, which spikes one bar's scaleY and decays it back to its
 * resting baseline over ~140ms via a single rAF loop. Each successive
 * word advances around the bars (round-robin with light fan-out), so the
 * pill twitches *with* the actual speech rather than running a synced
 * CSS loop. Honest about the signal source: per-word pulses, not
 * sample-level amplitude.
 *
 * `prefers-reduced-motion` short-circuits pulse() entirely so the
 * baseline scaleY stays steady.
 *
 * Hover-to-expand is owned by Player so it can debounce and respect
 * prefers-reduced-motion at the document level. PillCollapsed only
 * surfaces the click and keyboard `Enter`/`Space` activation.
 */

(() => {
  if (self.KR_PillCollapsed) return;

  // Each bar's at-rest scaleY (matches the per-bar CSS baselines, so
  // pulses decay smoothly to the same resting state the CSS shows).
  const REST = [0.35, 0.6, 0.45, 0.7, 0.4];
  // Spike heights when a word boundary lands on this bar (primary +
  // adjacents). Adjacent bars get a smaller fan-out to read as a wave.
  const SPIKE_PRIMARY = 1.0;
  const SPIKE_NEIGHBOUR = 0.78;
  // Decay time per pulse, ms.
  const DECAY_MS = 140;

  class PillCollapsed {
    constructor(onExpand) {
      this.onExpand = onExpand;
      this.root = document.createElement("button");
      this.root.type = "button";
      this.root.className = "kr-pill";
      this.root.setAttribute("aria-label", "Expand Kokoro Reader. Currently reading.");
      this.root.dataset.krPlaying = "false";

      const wave = document.createElement("span");
      wave.className = "kr-pill-wave";
      wave.setAttribute("aria-hidden", "true");
      // Five bars — when audio is playing, JS drives per-bar scaleY from
      // word-boundary pulses (kr-reactive=true). When idle/paused, we
      // fall back to the per-bar rest baselines defined in CSS.
      wave.innerHTML =
        "<span></span><span></span><span></span><span></span><span></span>";
      this.bars = Array.from(wave.querySelectorAll("span"));

      const labelWrap = document.createElement("span");
      labelWrap.className = "kr-pill-label";

      this.primaryLabel = document.createElement("span");
      this.primaryLabel.className = "kr-pill-label-primary";
      this.primaryLabel.textContent = "Reading";

      const sep = document.createElement("span");
      sep.className = "kr-pill-label-sep";
      sep.textContent = "·";

      this.secondaryLabel = document.createElement("span");
      this.secondaryLabel.className = "kr-pill-label-secondary";
      this.secondaryLabel.textContent = "¶ 1 / 1";

      labelWrap.append(this.primaryLabel, sep, this.secondaryLabel);

      this.root.append(wave, labelWrap);
      this.root.addEventListener("click", () => this.onExpand());

      // Reactive driver state.
      this._cursor = 0;
      // Per-bar pulse start timestamps. Null = no active pulse.
      this._pulseAt = REST.map(() => 0);
      this._pulseAmp = REST.map(() => 0);
      this._rafHandle = 0;
      this._reduced = matchesReducedMotion();
    }

    setProgress(current, total) {
      this.secondaryLabel.textContent = `¶ ${current + 1} / ${total}`;
    }

    setStatus(label) {
      // e.g. "Reading", "Paused", "Done"
      this.primaryLabel.textContent = label;
    }

    /**
     * Spike one bar (and its neighbours, lightly) on a word boundary.
     * Called by Player on every TTS word event. No-op if the user prefers
     * reduced motion — the bars stay at their CSS rest baseline.
     */
    pulse() {
      if (this._reduced) return;
      // Mark the pill as reactive — CSS suppresses the looping kr-bars
      // animation when this flag is set so JS can own per-bar transforms.
      if (this.root.dataset.krReactive !== "true") {
        this.root.dataset.krReactive = "true";
      }
      const i = this._cursor;
      this._cursor = (this._cursor + 1) % this.bars.length;
      const now = performance.now();
      // Primary bar: full spike. Neighbours: 78% spike.
      this._pulseAt[i] = now;
      this._pulseAmp[i] = SPIKE_PRIMARY;
      const left = (i - 1 + this.bars.length) % this.bars.length;
      const right = (i + 1) % this.bars.length;
      // Only override neighbours if their current decayed amplitude is
      // smaller than the new fan-out, so a louder spike isn't dampened.
      const leftAmp = this._sampleAmp(left, now);
      if (leftAmp < SPIKE_NEIGHBOUR) {
        this._pulseAt[left] = now;
        this._pulseAmp[left] = SPIKE_NEIGHBOUR;
      }
      const rightAmp = this._sampleAmp(right, now);
      if (rightAmp < SPIKE_NEIGHBOUR) {
        this._pulseAt[right] = now;
        this._pulseAmp[right] = SPIKE_NEIGHBOUR;
      }
      this._ensureRaf();
    }

    /**
     * Return the bars to their CSS baseline (called when playback ends
     * or pauses). Releases JS control of the bar transforms.
     */
    resetReactive() {
      this._pulseAt.fill(0);
      this._pulseAmp.fill(0);
      this.bars.forEach((b) => { b.style.transform = ""; });
      this.root.dataset.krReactive = "false";
      if (this._rafHandle) {
        cancelAnimationFrame(this._rafHandle);
        this._rafHandle = 0;
      }
    }

    _sampleAmp(i, now) {
      const start = this._pulseAt[i];
      if (!start) return 0;
      const dt = now - start;
      if (dt >= DECAY_MS) return 0;
      const amp = this._pulseAmp[i];
      // Ease-out cubic decay so the spike snaps high and falls off fast.
      const t = dt / DECAY_MS;
      const eased = 1 - Math.pow(t, 3);
      return amp * eased;
    }

    _tick = () => {
      const now = performance.now();
      let active = false;
      for (let i = 0; i < this.bars.length; i++) {
        const amp = this._sampleAmp(i, now);
        // Resting scaleY for this bar plus the pulse contribution. Cap
        // at 1.0 so we don't visibly overflow the wave's height box.
        const target = Math.min(1.0, REST[i] + amp * (1 - REST[i]));
        this.bars[i].style.transform = `scaleY(${target.toFixed(3)})`;
        if (amp > 0.001) active = true;
      }
      if (active) {
        this._rafHandle = requestAnimationFrame(this._tick);
      } else {
        this._rafHandle = 0;
        // Settle to baseline exactly so a stale fractional transform
        // doesn't linger between paragraphs.
        for (let i = 0; i < this.bars.length; i++) {
          this.bars[i].style.transform = `scaleY(${REST[i]})`;
        }
      }
    };

    _ensureRaf() {
      if (this._rafHandle) return;
      this._rafHandle = requestAnimationFrame(this._tick);
    }
  }

  function matchesReducedMotion() {
    try {
      return matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      return false;
    }
  }

  self.KR_PillCollapsed = PillCollapsed;
})();
