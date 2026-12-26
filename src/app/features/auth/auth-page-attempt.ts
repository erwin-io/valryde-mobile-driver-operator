import { DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import type { SessionService } from '../../core/session.service';

interface Attempt { readonly isCurrent: () => boolean; readonly session?: SessionService }

/** Ionic may cache a page after it leaves; cancel on navigation start as well as view leave/destroy. */
export function createAuthPageAttempt(onCancel: () => void) {
  let current: Attempt | null = null;
  const cancel = () => {
    const attempt = current;
    current = null;
    if (!attempt) return;
    attempt.session?.cancelInteractiveAuthentication(attempt.isCurrent);
    onCancel();
  };
  inject(Router).events.pipe(takeUntilDestroyed()).subscribe(event => {
    if (event instanceof NavigationStart) cancel();
  });
  inject(DestroyRef).onDestroy(cancel);
  return {
    begin(session?: SessionService): Attempt | null {
      if (current) return null;
      const attempt: Attempt = { session, isCurrent: () => current === attempt };
      current = attempt;
      return attempt;
    },
    finish(attempt: Attempt): boolean {
      if (current !== attempt) return false;
      current = null;
      attempt.session?.finishInteractiveAuthentication(attempt.isCurrent);
      return true;
    },
    cancel,
  };
}
