import { HttpErrorResponse } from '@angular/common/http';
import { signal, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationStart, provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';

import { GOOGLE_SIGN_IN } from "../../core/google-sign-in";
import { AuthApiService } from "../../core/auth-api.service";
import type { MobileRole } from "../../core/auth.models";
import { NoMobileRoleError, SessionService } from "../../core/session.service";
import { RegisterPage } from "./register/register.page";
import { RoleChooserPage } from "./role-chooser/role-chooser.page";
import { SignInPage } from "./sign-in/sign-in.page";

const rejected = (status: number, code: string, message: string) =>
  new HttpErrorResponse({ status, error: { error: { code, message, requestId: 'req-1' } } });

describe('Authentication entry pages', () => {
  type Mock = ReturnType<typeof vi.fn>;

  const render = <T,>(page: Type<T>, providers: object[], navigation?: Subject<NavigationStart>) => {
    TestBed.configureTestingModule({ imports: [page], providers: [provideRouter([]), ...providers] });
    const router = TestBed.inject(Router);
    if (navigation) vi.spyOn(router, 'events', 'get').mockReturnValue(navigation.asObservable());
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(page);
    fixture.detectChanges();
    return { fixture, navigate, text: () => (fixture.nativeElement as HTMLElement).textContent ?? '' };
  };

  describe('SignInPage', () => {
    let activeRole: ReturnType<typeof signal<MobileRole | null>>;
    let session: {
      login: Mock; signInWithGoogle: Mock; cancelInteractiveAuthentication: Mock; finishInteractiveAuthentication: Mock;
      restore: Mock;
      status: ReturnType<typeof signal<'anonymous' | 'authenticated'>>;
      activeRole: ReturnType<typeof signal<MobileRole | null>>;
      resumable: ReturnType<typeof signal<boolean>>;
      expired: ReturnType<typeof signal<boolean>>;
    };

    beforeEach(() => {
      activeRole = signal<MobileRole | null>('DRIVER');
      session = {
        login: vi.fn(async () => undefined), signInWithGoogle: vi.fn(async () => true),
        cancelInteractiveAuthentication: vi.fn(), finishInteractiveAuthentication: vi.fn(),
        restore: vi.fn(async () => undefined),
        status: signal<'anonymous' | 'authenticated'>('authenticated'),
        activeRole,
        resumable: signal(false),
        expired: signal(false),
      };
    });

    const submit = async (role: MobileRole | null = 'DRIVER') => {
      activeRole.set(role);
      const rendered = render(SignInPage, [{ provide: SessionService, useValue: session }]);
      const page = rendered.fixture.componentInstance as unknown as {
        form: { setValue(value: { email: string; password: string }): void };
        submit(): Promise<void>;
      };
      page.form.setValue({ email: 'mobile@example.test', password: 'valid-password-123' });
      await page.submit();
      rendered.fixture.detectChanges();
      return rendered;
    };

    it.each([
      ['DRIVER' as const, '/driver/home'],
      ['OPERATOR' as const, '/operator/dashboard'],
      [null, '/role'],
    ])('routes the authenticated %s context to the correct workspace', async (role, destination) => {
      const { navigate } = await submit(role);
      expect(session.login).toHaveBeenCalledWith({ email: 'mobile@example.test', password: 'valid-password-123' }, expect.any(Function));
      expect(navigate).toHaveBeenCalledWith([destination], { replaceUrl: true });
    });

    it.each([
      [403, 'FORBIDDEN', 'Driver access is disabled', 'Driver access is disabled'],
      [503, 'SERVICE_UNAVAILABLE', 'Internal outage', 'VALRYDE is unavailable right now'],
    ])('renders the safe error state for status %s', async (status, code, message, expected) => {
      session.login.mockRejectedValue(rejected(status, code, message));
      expect((await submit()).text()).toContain(expected);
    });

    it('uses native floating labels and shows errors only after touch or submit', async () => {
      const { fixture } = render(SignInPage, [{ provide: SessionService, useValue: session }]);
      const fields = Array.from(fixture.nativeElement.querySelectorAll('ion-input')) as HTMLElement[];
      expect(fields).toHaveLength(2);
      expect(fields.every(field => field.getAttribute('labelplacement') === 'floating')).toBe(true);
      expect(fields.every(field => !field.classList.contains('ion-touched'))).toBe(true);
      const page = fixture.componentInstance as unknown as { submit(): Promise<void> };
      await page.submit();
      fixture.detectChanges();
      expect(fields.every(field => field.classList.contains('ion-touched'))).toBe(true);
      expect(session.login).not.toHaveBeenCalled();
    });

    it('hides native Google until configured',()=>{
      const {fixture}=render(SignInPage,[{provide:SessionService,useValue:session}]);
      expect(fixture.nativeElement.querySelector('app-google-sign-in-button')).toBeNull();
    });

    it('supports explicit configured Google role choice',async()=>{
      const {fixture,navigate}=render(SignInPage,[{provide: SessionService,useValue:session},{provide:GOOGLE_SIGN_IN,useValue:{available:true,requestIdToken:vi.fn(async()=> 'fixture-token')}}]);
      expect(fixture.nativeElement.querySelector('app-google-sign-in-button')).not.toBeNull();
      const page=fixture.componentInstance as unknown as {chooseGoogleRole(role:MobileRole):void;continueWithGoogle():Promise<void>};
      await page.continueWithGoogle();
      expect(session.signInWithGoogle).not.toHaveBeenCalled();
      page.chooseGoogleRole('OPERATOR'); activeRole.set(null);
      await page.continueWithGoogle();
      expect(session.signInWithGoogle).toHaveBeenCalledWith('OPERATOR',expect.any(Function),expect.any(Function));
      expect(navigate).toHaveBeenCalledWith(['/role'],{replaceUrl:true});
    });
    it('offers verification after EMAIL_NOT_VERIFIED', async () => {
      session.login.mockRejectedValue(rejected(403, 'EMAIL_NOT_VERIFIED', 'Verify your email first'));
      const { text } = await submit();
      expect(text()).toContain('Verify your email first');
      expect(text()).toContain('Verify email');
    });

    it('rejects an account without a mobile role', async () => {
      session.login.mockRejectedValue(new NoMobileRoleError());
      expect((await submit()).text()).toContain('does not have Driver or Operator access');
    });

    it.each([
      { email: 'driver', password: 'x' },
      { email: 'not-an-email', password: 'p'.repeat(129) },
    ])('forward nonempty sign-in values to the API without format or length checks', async (credentials) => {
      const { fixture } = render(SignInPage, [{ provide: SessionService, useValue: session }]);
      const page = fixture.componentInstance as unknown as {
        form: { setValue(value: { email: string; password: string }): void };
        submit(): Promise<void>;
      };
      page.form.setValue(credentials);
      await page.submit();
      expect(session.login).toHaveBeenCalledWith(credentials, expect.any(Function));
    });

    it('browser navigation during delayed sign-in invalidates its lease and never navigates', async () => {
      let resolve!: () => void;
      session.login.mockReturnValue(new Promise<void>(r => resolve = r));
      const navigation = new Subject<NavigationStart>();
      const { fixture, navigate } = render(SignInPage, [{ provide: SessionService, useValue: session }], navigation);
      const page = fixture.componentInstance as unknown as { form: { setValue(value: object): void }; submit(): Promise<void> };
      page.form.setValue({ email: 'driver', password: 'secret' });
      const pending = page.submit();
      const lease = session.login.mock.calls[0][1] as () => boolean;
      expect(lease()).toBe(true);
      navigation.next(new NavigationStart(1, '/auth/register', 'popstate'));
      expect(lease()).toBe(false);
      expect(session.cancelInteractiveAuthentication).toHaveBeenCalledWith(lease);
      resolve();
      await pending;
      expect(navigate).not.toHaveBeenCalled();
    });

    it('abandoning a pending Google sign-in invalidates the lease and never navigates', async () => {
      let resolve!: (success: boolean) => void;
      session.signInWithGoogle.mockReturnValue(new Promise<boolean>(r => resolve = r));
      const { fixture, navigate } = render(SignInPage, [
        { provide: SessionService, useValue: session },
        { provide: GOOGLE_SIGN_IN, useValue: { available: true, requestIdToken: vi.fn(async () => 'fixture-token') } },
      ]);
      const page = fixture.componentInstance as unknown as { chooseGoogleRole(role: MobileRole): void; continueWithGoogle(): Promise<void>; ionViewWillLeave(): void };
      page.chooseGoogleRole('DRIVER');
      const pending = page.continueWithGoogle();
      const lease = session.signInWithGoogle.mock.calls[0][2] as () => boolean;
      page.ionViewWillLeave();
      expect(lease()).toBe(false);
      expect(session.cancelInteractiveAuthentication).toHaveBeenCalledWith(lease);
      resolve(true);
      await pending;
      expect(navigate).not.toHaveBeenCalled();
    });

    it('blocks an invalid form and serializes a valid sign-in', async () => {
      let complete!: () => void;
      session.login.mockReturnValue(new Promise<void>((resolve) => (complete = resolve)));
      const { fixture } = render(SignInPage, [{ provide: SessionService, useValue: session }]);
      const page = fixture.componentInstance as unknown as {
        form: { setValue(value: { email: string; password: string }): void };
        submit(): Promise<void>;
      };
      page.form.setValue({ email: '', password: 'short' });
      await page.submit();
      expect(session.login).not.toHaveBeenCalled();
      page.form.setValue({ email: 'driver', password: '' });
      await page.submit();
      expect(session.login).not.toHaveBeenCalled();
      page.form.setValue({ email: 'driver@example.test', password: 'valid-password-123' });
      const first = page.submit();
      const second = page.submit();
      expect(session.login).toHaveBeenCalledTimes(1);
      complete();
      await Promise.all([first, second]);
    });
  });

  describe('RegisterPage', () => {
    let api: { register: Mock };

    beforeEach(() => {
      api = { register: vi.fn(() => of({ message: 'Check your email' })) };
    });

    const submit = async (role: MobileRole, password = '12345678') => {
      const rendered = render(RegisterPage, [{ provide: AuthApiService, useValue: api }]);
      const page = rendered.fixture.componentInstance as unknown as {
        form: { setValue(value: { role: MobileRole; displayName: string; email: string; password: string; confirm: string }): void };
        submit(): Promise<void>;
      };
      page.form.setValue({ role, displayName: '  Mobile User  ', email: 'user@example.test', password, confirm:password });
      await page.submit();
      rendered.fixture.detectChanges();
      return rendered;
    };

    it('defaults registration to Driver and presents Operator as a radio option, not a tab', () => {
      const { fixture } = render(RegisterPage, [{ provide: AuthApiService, useValue: api }]);
      const page = fixture.componentInstance as unknown as {form: {controls: {role: {value: MobileRole}}}};
      expect(page.form.controls.role.value).toBe('DRIVER');
      const group = fixture.nativeElement.querySelector('ion-radio-group');
      expect(group).not.toBeNull();
      expect(group.querySelectorAll('ion-radio')).toHaveLength(2);
      expect(fixture.nativeElement.querySelector('ion-segment')).toBeNull();
    });

    it('does not register mismatched password confirmation',async()=>{
      const {fixture}=render(RegisterPage,[{provide:AuthApiService,useValue:api}]);
      const page=fixture.componentInstance as unknown as {form:{setValue(value:object):void};submit():Promise<void>};
      page.form.setValue({role:'DRIVER',displayName:'Test Driver',email:'driver@example.test',password:'valid-password-123',confirm:'different-password-123'});
      await page.submit(); expect(api.register).not.toHaveBeenCalled();
    });

    it.each(['1234567', 'x'.repeat(129), '😀'.repeat(7), '😀'.repeat(129)])('blocks invalid new password length', async (password) => {
      await submit('DRIVER', password);
      expect(api.register).not.toHaveBeenCalled();
    });

    it.each(['DRIVER', 'OPERATOR'] as const)('registers the selected %s role without inventing association state', async (role) => {
      const { text } = await submit(role);
      expect(api.register).toHaveBeenCalledWith({ role, displayName: 'Mobile User', email: 'user@example.test', password: '12345678' });
      expect(text()).toContain('Check your email');
      expect(text()).toContain("Didn't get the email?");
    });

    it.each(['😀'.repeat(8), '😀'.repeat(128)])('accepts Unicode code point length without altering the password', async (password) => {
      await submit('DRIVER', password);
      expect(api.register).toHaveBeenCalledWith(expect.objectContaining({ password }));
    });

    it.each([
      [409, 'CONFLICT', 'Email address is already registered', 'Email address is already registered'],
      [503, 'SERVICE_UNAVAILABLE', 'Internal outage', 'VALRYDE is unavailable right now'],
    ])('renders registration failure status %s', async (status, code, message, expected) => {
      api.register.mockReturnValue(throwError(() => rejected(status, code, message)));
      expect((await submit('DRIVER')).text()).toContain(expected);
    });
  });

  describe('RoleChooserPage', () => {
    it('shows only granted roles and navigates only after an authorized selection', async () => {
      const session = { availableRoles: signal<MobileRole[]>(['DRIVER', 'OPERATOR']), selectRole: vi.fn((role) => role === 'OPERATOR') };
      const { fixture, navigate, text } = render(RoleChooserPage, [{ provide: SessionService, useValue: session }]);
      expect(text()).toContain('Driver');
      expect(text()).toContain('Operator');
      const page = fixture.componentInstance as unknown as { choose(role: MobileRole): Promise<void> };
      await page.choose('DRIVER');
      expect(navigate).not.toHaveBeenCalled();
      await page.choose('OPERATOR');
      expect(navigate).toHaveBeenCalledWith(['/operator/dashboard'], { replaceUrl: true });
    });
  });
});
