/**
 * Runs a page update inside a view transition when the browser has one (ADR-0022 §2). The transition only animates
 * the update: without View Transitions the update runs at once, and a skipped transition still runs it.
 */

export interface TransitionDoc {
  startViewTransition?: (update: () => void) => { ready?: Promise<unknown> } | undefined;
}

export function swapWithTransition(doc: TransitionDoc | undefined, update: () => void): void {
  if (!doc || typeof doc.startViewTransition !== 'function') {
    update();
    return;
  }
  const transition = doc.startViewTransition(update);
  // A skipped transition (a hidden tab, a newer transition) rejects `ready` although the update still runs.
  // An error thrown by the update itself still surfaces through the transition's other promises.
  transition?.ready?.catch(() => undefined);
}
