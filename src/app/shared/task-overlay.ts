/** Ionic serializes present/dismiss transitions. Queue a targeted dismissal
 * on navigation and guard against a late presentation on cached task pages. */
export function dismissTaskModal(modal: HTMLIonModalElement | null | undefined): void {
  if (modal?.tagName === 'ION-MODAL' && typeof modal.dismiss === 'function') void modal.dismiss(undefined, 'navigation').catch(() => undefined);
}

export function dismissLateTaskPresentation(event: Event, active: boolean): void {
  if (!active) dismissTaskModal(event.target as HTMLIonModalElement | null);
}
