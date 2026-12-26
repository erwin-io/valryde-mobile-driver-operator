import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { SystemBarsStyle } from '@capacitor/core';
import { ActionSheetController } from '@ionic/angular/action-sheet-controller';
import { Platform } from '@ionic/angular/platform';
import { NativeShellService, NATIVE_SHELL } from './native-shell.service';
import { SessionService } from './session.service';

describe('Native shell', () => {
  interface Result { data?: string; role?: string }
  const tick = () => new Promise(resolve => setTimeout(resolve));
  let path: string;
  let epoch: number;
  let role: 'DRIVER' | 'OPERATOR';
  let status: 'anonymous' | 'authenticated';
  let platformName: string;
  let nativeDevice: boolean;
  let isDark: boolean;
  let mediaChange: () => void;
  let resume: () => void;
  let dispatchBack: (next: () => void) => void;
  let resolveDismiss: (result: Result) => void;
  let navigation: ReturnType<typeof vi.spyOn>;
  const backSubscription = { unsubscribe: vi.fn() };
  const resumeListener = { remove: vi.fn(async () => undefined) };
  const fakeSheet = {
    present: vi.fn(async () => undefined),
    remove: vi.fn(),
    onDidDismiss: vi.fn(() => new Promise<Result>(r => resolveDismiss = r)),
  };
  const sheets = { create: vi.fn(async () => fakeSheet) };
  const native = {
    isNative: () => nativeDevice,
    platform: () => platformName,
    setStyle: vi.fn(async () => undefined),
    onResume: vi.fn(async (callback: () => void) => { resume = callback; return resumeListener; }),
    exit: vi.fn(async () => undefined),
  };
  const session = {
    status: () => status,
    activeRole: () => role,
    sessionGeneration: () => epoch,
    logout: vi.fn(async () => { status = 'anonymous'; ++epoch; }),
  };
  const platform = { backButton: { subscribeWithPriority: vi.fn((_priority: number, handler: typeof dispatchBack) => {
    dispatchBack = handler;
    return backSubscription;
  }) } };
  const media = {
    get matches() { return isDark; },
    addEventListener: vi.fn((_name: string, callback: () => void) => { mediaChange = callback; }),
    removeEventListener: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    path = '/driver/home';
    role = 'DRIVER';
    epoch = 1;
    status = 'authenticated';
    platformName = 'android';
    nativeDevice = true;
    isDark = false;
    vi.stubGlobal('matchMedia', vi.fn(() => media));
    TestBed.configureTestingModule({ providers: [
      provideRouter([]),
      { provide: NATIVE_SHELL, useValue: native },
      { provide: SessionService, useValue: session },
      { provide: Platform, useValue: platform },
      { provide: ActionSheetController, useValue: sheets },
    ] });
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockImplementation(() => path);
    navigation = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });
  afterEach(() => vi.unstubAllGlobals());

  const start = () => { const service = TestBed.inject(NativeShellService); service.start(); return service; };
  const press = async () => {
    const next = vi.fn();
    dispatchBack(next);
    await tick();
    return next;
  };
  const dismiss = async (result: Result) => { resolveDismiss(result); await tick(); };

  it('uses dark icons on the light palette, switches on dark mode, and re-applies on resume', async () => {
    start();
    await tick();
    expect(native.setStyle).toHaveBeenLastCalledWith(SystemBarsStyle.Light);
    isDark = true; mediaChange(); await tick();
    expect(native.setStyle).toHaveBeenLastCalledWith(SystemBarsStyle.Dark);
    isDark = false; resume(); await tick();
    expect(native.setStyle).toHaveBeenLastCalledWith(SystemBarsStyle.Light);
    expect(platform.backButton.subscribeWithPriority).toHaveBeenCalledWith(10, expect.any(Function));
  });

  it('uses light icons when the app launches in dark mode and cleans listeners', async () => {
    isDark = true;
    const service = start();
    service.start();
    await tick();
    expect(native.setStyle).toHaveBeenLastCalledWith(SystemBarsStyle.Dark);
    expect(platform.backButton.subscribeWithPriority).toHaveBeenCalledTimes(1);
    TestBed.resetTestingModule();
    expect(backSubscription.unsubscribe).toHaveBeenCalledOnce();
    expect(resumeListener.remove).toHaveBeenCalledOnce();
    expect(media.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('does not install native hooks for ordinary browser history; iOS gets status styling only', async () => {
    nativeDevice = false;
    start();
    await tick();
    expect(native.setStyle).not.toHaveBeenCalled();
    expect(platform.backButton.subscribeWithPriority).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
  });

  it('does not install Android Back handling on iOS', async () => {
    platformName = 'ios';
    start(); await tick();
    expect(native.setStyle).toHaveBeenCalledWith(SystemBarsStyle.Light);
    expect(platform.backButton.subscribeWithPriority).not.toHaveBeenCalled();
  });

  it.each([
    '/driver/home', '/driver/map', '/driver/group', '/driver/events', '/driver/account?fixture=1',
    '/operator/dashboard', '/operator/fleet', '/operator/transits', '/operator/requests', '/operator/account',
  ])('offers exactly Logout / Close app / Cancel on root %s', async current => {
    path = current;
    role = current.startsWith('/driver') ? 'DRIVER' : 'OPERATOR';
    start();
    expect(await press()).not.toHaveBeenCalled();
    expect(sheets.create).toHaveBeenCalledWith(expect.objectContaining({
      buttons: [
        { text: 'Logout', role: 'destructive', data: 'logout' },
        { text: 'Close app', data: 'close' },
        { text: 'Cancel', role: 'cancel' },
      ],
    }));
    await dismiss({ role: 'cancel' });
    expect(session.logout).not.toHaveBeenCalled();
    expect(native.exit).not.toHaveBeenCalled();
  });

  it.each(['/auth/sign-in', '/auth/register', '/driver/account/profile', '/operator/fleet/groups/new', '/operator/transits/fixture', '/role'])(
    'delegates Back normally on %s', async current => {
      path = current;
      start();
      expect(await press()).toHaveBeenCalledOnce();
      expect(sheets.create).not.toHaveBeenCalled();
    },
  );

  it('does not present a leave sheet over an already-open task modal, even if non-dismissible', async () => {
    const task = Object.assign(document.createElement('ion-modal'), { isOpen: true });
    document.body.append(task);
    try {
      start();
      expect(await press()).not.toHaveBeenCalled();
      expect(sheets.create).not.toHaveBeenCalled();
    } finally { task.remove(); }
  });

  it('prevents duplicate sheets, dismisses without logout, then allows close app on a later Back', async () => {
    start();
    await press();
    await press();
    expect(sheets.create).toHaveBeenCalledOnce();
    await dismiss({ role: 'backdrop' });
    await press();
    await dismiss({ data: 'close' });
    expect(native.exit).toHaveBeenCalledOnce();
    expect(session.logout).not.toHaveBeenCalled();
    expect(navigation).not.toHaveBeenCalled();
  });

  it('logs out only on the explicit choice, then replaces navigation with sign-in', async () => {
    start();
    await press();
    await dismiss({ data: 'logout', role: 'destructive' });
    expect(session.logout).toHaveBeenCalledOnce();
    expect(native.exit).not.toHaveBeenCalled();
    expect(navigation).toHaveBeenCalledWith(['/auth/sign-in'], { replaceUrl: true });
  });

  it('ignores stale leave-sheet choices after a different session replaces the current one', async () => {
    start();
    await press();
    ++epoch;
    await dismiss({ data: 'logout' });
    expect(session.logout).not.toHaveBeenCalled();
    expect(native.exit).not.toHaveBeenCalled();
  });
});
