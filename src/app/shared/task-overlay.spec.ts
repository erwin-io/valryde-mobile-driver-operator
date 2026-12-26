import { dismissLateTaskPresentation } from './task-overlay';

describe('Late task overlay presentation', () => {
  it('dismisses a modal if its task became inactive before presentation finished', () => {
    const modal = { tagName: 'ION-MODAL', dismiss: vi.fn(() => Promise.resolve(true)) };
    dismissLateTaskPresentation({ target: modal } as unknown as Event, false);
    expect(modal.dismiss).toHaveBeenCalledWith(undefined, 'navigation');
  });

  it('retains the intended active task', () => {
    const modal = { tagName: 'ION-MODAL', dismiss: vi.fn(() => Promise.resolve(true)) };
    dismissLateTaskPresentation({ target: modal } as unknown as Event, true);
    expect(modal.dismiss).not.toHaveBeenCalled();
  });
});
