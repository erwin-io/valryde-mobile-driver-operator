import { DriverAudioAlert } from './driver-audio-alert';

describe('DriverAudioAlert', () => {
  let alert: DriverAudioAlert;
  let starts: ReturnType<typeof vi.fn>;
  let stops: ReturnType<typeof vi.fn>;
  let close: ReturnType<typeof vi.fn>;
  let resume: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    starts = vi.fn();
    stops = vi.fn();
    close = vi.fn(async () => undefined);
    resume = vi.fn(async () => undefined);
    const context = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume,
      close,
      createOscillator: () => ({ frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(),
        start: starts, stop: stops, onended: null }),
      createGain: () => ({ gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() }),
    };
    vi.stubGlobal('AudioContext', class { constructor() { return context; } });
    alert = new DriverAudioAlert();
  });

  afterEach(() => {
    alert.destroy();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('repeats a double-tone every two seconds without stacking timers, and stops at verified re-entry', async () => {
    alert.observe('OFF_ROUTE', 'vehicle-1:route-1');
    expect(starts).not.toHaveBeenCalled();
    alert.setEnabled(true);
    await Promise.resolve();
    expect(starts).toHaveBeenCalledTimes(2);
    alert.observe('OFF_ROUTE', 'vehicle-1:route-1');
    vi.advanceTimersByTime(6000);
    expect(starts).toHaveBeenCalledTimes(8);
    alert.observe('ON_ROUTE', 'vehicle-1:route-1');
    expect(alert.warningActive()).toBe(false);
    vi.advanceTimersByTime(10000);
    expect(starts).toHaveBeenCalledTimes(8);
    alert.observe('OFF_ROUTE', 'vehicle-1:route-1');
    expect(starts).toHaveBeenCalledTimes(10);
  });

  it('does not alarm on unknown alone; a missing fix cannot clear an established deviation', async () => {
    alert.setEnabled(true);
    await Promise.resolve();
    alert.observe('UNKNOWN', 'vehicle-1:route-1');
    vi.advanceTimersByTime(4000);
    expect(starts).not.toHaveBeenCalled();
    alert.observe('OFF_ROUTE', 'vehicle-1:route-1');
    alert.observe('UNKNOWN', 'vehicle-1:route-1');
    vi.advanceTimersByTime(4000);
    expect(starts).toHaveBeenCalledTimes(6);
    expect(alert.warningActive()).toBe(true);
    alert.observe('ON_ROUTE', 'vehicle-1:route-1');
    expect(alert.warningActive()).toBe(false);
  });

  it('mutes immediately and resumes only if still deviating', async () => {
    alert.setEnabled(true);
    await Promise.resolve();
    alert.observe('OFF_ROUTE', 'vehicle-1:route-1');
    alert.setEnabled(false);
    expect(stops).toHaveBeenCalledTimes(4);
    vi.advanceTimersByTime(4000);
    expect(starts).toHaveBeenCalledTimes(2);
    alert.setEnabled(true);
    await Promise.resolve();
    expect(starts).toHaveBeenCalledTimes(4);
    alert.setEnabled(false);
    alert.observe('ON_ROUTE', 'vehicle-1:route-1');
    alert.setEnabled(true);
    await Promise.resolve();
    expect(starts).toHaveBeenCalledTimes(4);
  });

  it('pauses when route authorization is revalidated, resumes for the same active route, and resets on scope loss or change', async () => {
    alert.setEnabled(true);
    await Promise.resolve();
    alert.observe('OFF_ROUTE', 'vehicle-1:route-1');
    alert.observe('UNKNOWN', undefined);
    vi.advanceTimersByTime(4000);
    expect(starts).toHaveBeenCalledTimes(2);
    alert.observe('UNKNOWN', 'vehicle-1:route-1');
    expect(starts).toHaveBeenCalledTimes(4);
    alert.observe('UNKNOWN', 'vehicle-2:route-1');
    expect(alert.warningActive()).toBe(false);
    vi.advanceTimersByTime(4000);
    expect(starts).toHaveBeenCalledTimes(4);
    alert.observe('OFF_ROUTE', 'vehicle-2:route-1');
    alert.observe('UNKNOWN', null);
    vi.advanceTimersByTime(4000);
    expect(starts).toHaveBeenCalledTimes(6);
    expect(alert.warningActive()).toBe(false);
  });

  it('cannot start a late alarm when audio resume resolves after mute or release', async () => {
    let resolve!: () => void;
    resume.mockImplementationOnce(() => new Promise<void>(done => { resolve = done; }));
    alert.observe('OFF_ROUTE', 'vehicle-1:route-1');
    alert.setEnabled(true);
    alert.setEnabled(false);
    resolve();
    await Promise.resolve();
    vi.advanceTimersByTime(4000);
    expect(starts).not.toHaveBeenCalled();
  });

  it('stops on background or destroy', async () => {
    alert.setEnabled(true);
    await Promise.resolve();
    alert.observe('OFF_ROUTE', 'vehicle-1:route-1');
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    alert.pause();
    vi.advanceTimersByTime(10000);
    expect(starts).toHaveBeenCalledTimes(2);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    alert.observe('OFF_ROUTE', 'vehicle-1:route-1');
    expect(starts).toHaveBeenCalledTimes(4);
    alert.destroy();
    vi.advanceTimersByTime(10000);
    expect(starts).toHaveBeenCalledTimes(4);
    expect(close).toHaveBeenCalled();
  });
});
