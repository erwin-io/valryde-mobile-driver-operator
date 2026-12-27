import { signal } from '@angular/core';

type Compliance = 'ON_ROUTE' | 'OFF_ROUTE' | 'UNKNOWN';
const REPEAT_MS = 2000;

/** Opt-in repeating alarm for a confirmed deviation of the currently authorized vehicle. */
export class DriverAudioAlert {
  readonly enabled = signal(false);
  readonly warningActive = signal(false);
  private context?: AudioContext;
  private scope: string | null = null;
  private ready = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly tones = new Set<OscillatorNode>();
  private destroyed = false;

  setEnabled(enabled: boolean): void {
    if (this.destroyed) return;
    this.enabled.set(enabled);
    if (!enabled) {
      this.stop();
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    try {
      this.context ??= new AudioContext();
      void this.context.resume().then(() => this.sync()).catch(() => undefined);
    } catch { this.enabled.set(false); }
  }

  /** undefined = temporarily revalidating; null = no authorized active route. */
  observe(compliance: Compliance, scope: string | null | undefined): void {
    if (this.destroyed) return;
    if (scope === undefined) {
      this.pause();
      return;
    }
    if (scope !== this.scope || scope === null) {
      this.warningActive.set(false);
      this.stop();
      this.scope = scope;
    }
    this.ready = scope !== null;
    if (this.ready) {
      if (compliance === 'OFF_ROUTE') this.warningActive.set(true);
      // Only validated re-entry clears a confirmed deviation. A missed fix is not re-entry.
      if (compliance === 'ON_ROUTE') this.warningActive.set(false);
    }
    this.sync();
  }

  pause(): void {
    this.ready = false;
    this.stop();
  }

  destroy(): void {
    this.destroyed = true;
    this.enabled.set(false);
    this.warningActive.set(false);
    this.stop();
    void this.context?.close().catch(() => undefined);
  }

  private canPlay(): boolean {
    return !this.destroyed && this.ready && this.enabled() && this.warningActive() &&
      this.context?.state === 'running' && !document.hidden;
  }

  private sync(): void {
    if (!this.canPlay()) {
      this.stop();
      return;
    }
    if (this.timer !== undefined) return;
    this.play();
    this.timer = setInterval(() => {
      if (this.canPlay()) this.play();
      else this.stop();
    }, REPEAT_MS);
  }

  private stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    for (const tone of this.tones) {
      try { tone.stop(); } catch { /* Already stopped. */ }
    }
    this.tones.clear();
  }

  private play(): void {
    const context = this.context;
    if (!context || !this.canPlay()) return;
    const now = context.currentTime;
    // Short double-tone bursts leave quiet intervals for traffic and other sounds.
    for (const [frequency, offset] of [[660, 0], [880, 0.28]]) {
      const tone = context.createOscillator(), gain = context.createGain();
      tone.frequency.value = frequency;
      gain.gain.value = 0.06;
      tone.connect(gain);
      gain.connect(context.destination);
      this.tones.add(tone);
      tone.onended = () => {
        this.tones.delete(tone);
        tone.disconnect();
        gain.disconnect();
      };
      tone.start(now + offset);
      tone.stop(now + offset + 0.2);
    }
  }
}
