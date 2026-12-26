import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, InjectionToken, Injector, inject } from '@angular/core';
import { PRIMARY_OUTLET, Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Platform } from '@ionic/angular/platform';
import type { PluginListenerHandle } from '@capacitor/core';
import type { Subscription } from 'rxjs';

import { SessionService } from './session.service';

const MAIN_TABS = {
  driver: new Set(['home', 'map', 'group', 'events', 'account']),
  operator: new Set(['dashboard', 'fleet', 'transits', 'requests', 'account']),
};

/** The built-in Capacitor 8 SystemBars API is edge-to-edge aware; no legacy plugin is necessary. */
export const NATIVE_SHELL = new InjectionToken<{
  isNative: () => boolean;
  platform: () => string;
  setStyle: (style: SystemBarsStyle) => Promise<void>;
  onResume: (listener: () => void) => Promise<PluginListenerHandle>;
  exit: () => Promise<void>;
}>('NATIVE_SHELL', {
  providedIn: 'root',
  factory: () => ({
    isNative: () => Capacitor.isNativePlatform(),
    platform: () => Capacitor.getPlatform(),
    setStyle: style => SystemBars.setStyle({ style }),
    onResume: listener => App.addListener('resume', listener),
    exit: () => App.exitApp(),
  }),
});

/** One app-lifetime native integration; browsers retain their normal history navigation. */
@Injectable({ providedIn: 'root' })
export class NativeShellService {
  private readonly native = inject(NATIVE_SHELL);
  private readonly document = inject(DOCUMENT);
  private readonly platform = inject(Platform);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly session = inject(SessionService);
  private readonly destroy = inject(DestroyRef);
  private started = false;
  private destroyed = false;
  private media?: MediaQueryList;
  private resumeListener?: PluginListenerHandle;
  private backSubscription?: Subscription;
  private styleQueue = Promise.resolve();
  private sheetPending = false;

  private readonly syncStyle = () => {
    // The Ionic palette is driven by this exact CSS media query. Capacitor's
    // Light means dark symbols on a light background; Dark means light symbols.
    this.styleQueue = this.styleQueue.then(async () => {
      if (!this.destroyed) await this.native.setStyle(this.media?.matches ? SystemBarsStyle.Dark : SystemBarsStyle.Light);
    }).catch(() => undefined);
  };

  private readonly onVisibility = () => {
    if (!this.document.hidden) this.syncStyle();
  };

  constructor() {
    this.destroy.onDestroy(() => {
      this.destroyed = true;
      this.media?.removeEventListener('change', this.syncStyle);
      this.document.removeEventListener('visibilitychange', this.onVisibility);
      void this.resumeListener?.remove().catch(() => undefined);
      this.backSubscription?.unsubscribe();
    });
  }

  start(): void {
    if (this.started || this.destroyed || !this.native.isNative()) return;
    this.started = true;
    this.media = this.document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)');
    this.media?.addEventListener('change', this.syncStyle);
    this.document.addEventListener('visibilitychange', this.onVisibility);
    this.syncStyle();
    void this.native.onResume(this.syncStyle).then(listener => {
      if (this.destroyed) void listener.remove().catch(() => undefined);
      else this.resumeListener = listener;
    }).catch(() => undefined);
    if (this.native.platform() === 'android') {
      // Ionic handles presented dismissible overlays at priority 100 and menus at 99.
      // Do not register a competing Capacitor backButton listener.
      this.backSubscription = this.platform.backButton.subscribeWithPriority(10, next => this.back(next));
    }
  }

  private mainTab(): string | null {
    const segments = this.router.parseUrl(this.router.url).root.children[PRIMARY_OUTLET]?.segments ?? [];
    if (segments.length !== 2 || this.session.status() !== 'authenticated') return null;
    const [workspace, tab] = segments.map(segment => segment.path);
    if (workspace !== 'driver' && workspace !== 'operator') return null;
    if (this.session.activeRole() !== (workspace === 'driver' ? 'DRIVER' : 'OPERATOR')) return null;
    return MAIN_TABS[workspace].has(tab) ? '/' + workspace + '/' + tab : null;
  }

  /** Non-dismissible or transitioning overlays must not allow navigation underneath. */
  private blockingOverlay(): boolean {
    return Array.from(this.document.querySelectorAll('ion-modal,ion-alert,ion-action-sheet,ion-popover,ion-loading,ion-picker'))
      .some(overlay => {
        const element = overlay as HTMLElement & { overlayIndex?: number; isOpen?: boolean };
        return element.isOpen === true || ((element.overlayIndex ?? 0) > 0 && !element.classList.contains('overlay-hidden'));
      });
  }

  private back(next: () => void): void {
    // If Ionic didn't handle a non-dismissible overlay, don't navigate underneath it.
    if (this.sheetPending || this.blockingOverlay()) return;
    const tab = this.mainTab();
    if (!tab) { next(); return; }
    this.sheetPending = true;
    void this.confirmLeave(tab).catch(() => undefined).finally(() => { this.sheetPending = false; });
  }

  private async confirmLeave(tab: string): Promise<void> {
    const epoch = this.session.sessionGeneration();
    const current = () => !this.destroyed && this.mainTab() === tab && this.session.sessionGeneration() === epoch;
    // The native-only sheet must not enlarge the initial web/Android bundle.
    const { ActionSheetController } = await import('@ionic/angular/action-sheet-controller');
    if (!current()) return;
    const sheet = await this.injector.get(ActionSheetController).create({
      header: 'Leave VALRYDE?',
      buttons: [
        { text: 'Logout', role: 'destructive', data: 'logout' },
        { text: 'Close app', data: 'close' },
        { text: 'Cancel', role: 'cancel' },
      ],
    });
    if (!current()) { sheet.remove(); return; }
    const dismissed = sheet.onDidDismiss<string>();
    try {
      await sheet.present();
    } catch (error) {
      sheet.remove();
      throw error;
    }
    const result = await dismissed;
    // A session or screen changed while the sheet was open: no stale action.
    if (!current() || result.role === 'cancel' || result.role === 'backdrop') return;
    if (result.data === 'logout') {
      await this.session.logout();
      // Logout clears local tokens synchronously. Don't redirect a newer session.
      if (this.session.status() === 'anonymous' && this.session.sessionGeneration() === epoch + 1) await this.router.navigate(['/auth/sign-in'], { replaceUrl: true });
    } else if (result.data === 'close') {
      // Keep the session; closing the Android app is not signing out.
      await this.native.exit();
    }
  }
}
