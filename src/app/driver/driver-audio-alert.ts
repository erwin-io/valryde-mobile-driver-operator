import { signal } from '@angular/core';

/** Opt-in, short tone only on a measured transition. Never loops or speaks directions. */
export class DriverAudioAlert {
  readonly enabled = signal(false);
  private context?: AudioContext;
  private offRoute = false;
  setEnabled(enabled: boolean): void {
    this.enabled.set(enabled);
    if (enabled && typeof AudioContext !== 'undefined') {
      try {
        this.context ??= new AudioContext();
        void this.context.resume().then(() => { if (this.enabled() && this.offRoute) this.play(); }).catch(() => undefined);
      } catch { this.enabled.set(false); }
    }
  }
  observe(offRoute: boolean): void {
    const entered = offRoute && !this.offRoute;
    this.offRoute = offRoute;
    if (entered && this.enabled()) this.play();
  }
  destroy(): void { this.enabled.set(false); void this.context?.close().catch(() => undefined); }
  private play(): void {
    if (this.context?.state !== 'running' || document.hidden) return;
    const tone = this.context.createOscillator(), gain = this.context.createGain(), now = this.context.currentTime;
    tone.frequency.value = 560; gain.gain.value = 0.05;
    tone.connect(gain); gain.connect(this.context.destination);
    tone.start(now); tone.stop(now + 0.25);
    tone.onended = () => { tone.disconnect(); gain.disconnect(); };
  }
}
