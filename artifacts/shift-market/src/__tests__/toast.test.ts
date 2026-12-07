import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// The test runner compiles JSX with the classic transform (Vite does the app build), which expects a global React.
(globalThis as { React?: typeof React }).React = React;
const { TOAST_DURATION, TOAST_LIMIT, ToastProvider, ToastViewport, startDismissTimer, toastReducer, useToast } = await import('../components/ui/toast');
type ToastItem = import('../components/ui/toast').ToastItem;
const h = React.createElement;

const item = (id: string, message = id, extra: Partial<ToastItem> = {}): ToastItem => ({ id, tone: 'success', message, duration: TOAST_DURATION, version: 0, ...extra });
const show = (state: ToastItem[], toast: ToastItem) => toastReducer(state, { type: 'show', toast });

describe('Toast state', () => {
  it('shows a toast, and several in sequence in the order they came', () => {
    const state = show(show([], item('a')), item('b'));
    assert.deepEqual(state.map((toast) => toast.id), ['a', 'b']);
  });

  it('one operation, one toast: the same key replaces the toast on screen and restarts its time', () => {
    const first = show([], item('campaign-created', 'Кампания добавлена'));
    const again = show(first, item('campaign-created', 'Кампания добавлена'));
    assert.equal(again.length, 1);
    assert.equal(again[0].version, 1);
  });

  it('closes by id, and closing one that is already gone changes nothing', () => {
    const state = show(show([], item('a')), item('b'));
    const closed = toastReducer(state, { type: 'dismiss', id: 'a' });
    assert.deepEqual(closed.map((toast) => toast.id), ['b']);
    assert.equal(toastReducer(closed, { type: 'dismiss', id: 'a' }), closed);
  });

  it(`keeps at most ${TOAST_LIMIT} on screen, dropping the oldest; no queue`, () => {
    let state: ToastItem[] = [];
    for (const id of ['1', '2', '3', '4', '5']) state = show(state, item(id));
    assert.deepEqual(state.map((toast) => toast.id), ['3', '4', '5']);
  });

  it('has no error tone in its API', () => {
    const tones: import('../components/ui/toast').ToastTone[] = ['success', 'info', 'warning'];
    // @ts-expect-error errors are always inline, never a toast
    const error: import('../components/ui/toast').ToastTone = 'error';
    assert.equal(tones.length, 3);
    assert.equal(error, 'error');
  });
});

describe('Toast timing', () => {
  it('hides itself after about 4 s, not before', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      let dismissed = 0;
      startDismissTimer(TOAST_DURATION, () => { dismissed += 1; });
      assert.equal(TOAST_DURATION, 4000);
      mock.timers.tick(3999);
      assert.equal(dismissed, 0);
      mock.timers.tick(1);
      assert.equal(dismissed, 1);
    } finally {
      mock.timers.reset();
    }
  });

  it('with auto-dismiss off, stays until closed by hand', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      let dismissed = 0;
      startDismissTimer(null, () => { dismissed += 1; });
      mock.timers.tick(60_000);
      assert.equal(dismissed, 0);
    } finally {
      mock.timers.reset();
    }
  });

  it('the cleanup (closed by hand, paused or unmounted) clears the timer', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      let dismissed = 0;
      const stop = startDismissTimer(TOAST_DURATION, () => { dismissed += 1; });
      stop();
      mock.timers.tick(10_000);
      assert.equal(dismissed, 0);
    } finally {
      mock.timers.reset();
    }
  });
});

describe('Toast markup', () => {
  it('the live region is in the DOM before any message, empty and polite', () => {
    const markup = renderToStaticMarkup(h(ToastProvider, { closeLabel: 'Закрыть уведомление' }, h('main', null, 'Страница')));
    assert.match(markup, /<main>Страница<\/main><div class="rf-toasts" role="status" aria-live="polite" aria-atomic="false"[^>]*data-testid="toast-region"><\/div>/);
  });

  it('each toast has its tone, its text and a close button with a translated name; it never takes focus', () => {
    const markup = renderToStaticMarkup(h(ToastViewport, { toasts: [item('t1', 'Кампания добавлена в ленту медиа.', { testId: 'status-campaign-created' }), item('t2', 'Ссылка обновлена', { tone: 'info' })], closeLabel: 'Закрыть уведомление', onDismiss: () => undefined }));
    assert.match(markup, /class="rf-toast rf-toast--success" data-testid="status-campaign-created"/);
    assert.match(markup, /class="rf-toast rf-toast--info"/);
    assert.match(markup, /<p class="rf-toast__text">Кампания добавлена в ленту медиа.<\/p>/);
    assert.match(markup, /<button[^>]*type="button"[^>]*aria-label="Закрыть уведомление"/);
    assert.doesNotMatch(markup, /autofocus|tabindex/i);
    assert.doesNotMatch(markup, /role="alert"/);
  });

  it('useToast outside the provider fails loudly instead of dropping messages', () => {
    const Lonely = () => { useToast(); return null; };
    assert.throws(() => renderToStaticMarkup(h(Lonely)), /ToastProvider/);
  });
});
