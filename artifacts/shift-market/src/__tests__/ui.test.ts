import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// The test runner compiles JSX with the classic transform (Vite does the app build), which expects a global React.
(globalThis as { React?: typeof React }).React = React;
const { Badge, Button, Card, Dialog, IconButton, InlineStatus, Select, SkeletonMetric, SkeletonText, TextField, fieldIds } = await import('../components/ui');
const h = React.createElement;

const html = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node);
const attr = (markup: string, tag: string, name: string) => markup.match(new RegExp(`<${tag}[^>]*\\s${name}="([^"]*)"`))?.[1];

describe('Button', () => {
  it('is a plain button by default, so it never submits a form by accident', () => {
    const markup = html(h(Button, null, 'Сохранить'));
    assert.equal(attr(markup, 'button', 'type'), 'button');
    assert.match(markup, /rf-button--primary/);
  });

  it('while pending is disabled, busy and keeps its text', () => {
    const markup = html(h(Button, { pending: true, variant: 'secondary' }, 'Загрузить'));
    assert.match(markup, /<button[^>]*disabled=""/);
    assert.equal(attr(markup, 'button', 'aria-busy'), 'true');
    assert.match(markup, />Загрузить</);
  });
});

describe('IconButton', () => {
  it('has an accessible name and a tooltip from its label; the icon is hidden', () => {
    const markup = html(h(IconButton, { label: 'Обновить данные', icon: h('svg') }));
    assert.equal(attr(markup, 'button', 'aria-label'), 'Обновить данные');
    assert.equal(attr(markup, 'button', 'title'), 'Обновить данные');
    assert.match(markup, /<span aria-hidden="true" class="rf-button__icon"><svg>/);
  });
});

describe('TextField and Select', () => {
  it('ties label, description and error to the control', () => {
    const markup = html(h(TextField, { id: 'email', label: 'Почта', description: 'Рабочая почта', error: 'Неверный адрес', type: 'email' }));
    assert.equal(attr(markup, 'label', 'for'), 'email');
    assert.equal(attr(markup, 'input', 'id'), 'email');
    assert.equal(attr(markup, 'input', 'aria-describedby'), 'email-description email-error');
    assert.equal(attr(markup, 'input', 'aria-invalid'), 'true');
    assert.equal(attr(markup, 'p', 'id'), 'email-description');
    assert.match(markup, /id="email-error"[^>]*>.*Неверный адрес/);
  });

  it('is valid and points nowhere when there is no description or error', () => {
    const markup = html(h(TextField, { id: 'name', label: 'Имя' }));
    assert.equal(attr(markup, 'input', 'aria-describedby'), undefined);
    assert.equal(attr(markup, 'input', 'aria-invalid'), undefined);
  });

  it('keeps aria-invalid set by the form when the error is shown outside the field', () => {
    const markup = html(h(TextField, { id: 'secret', label: 'Ключ', 'aria-invalid': true, 'aria-describedby': 'form-error' }));
    assert.equal(attr(markup, 'input', 'aria-invalid'), 'true');
    assert.equal(attr(markup, 'input', 'aria-describedby'), 'form-error');
    const select = html(h(Select, { id: 'role', label: 'Роль', options: [{ value: 'a', label: 'A' }], 'aria-invalid': true }));
    assert.equal(attr(select, 'select', 'aria-invalid'), 'true');
  });

  it('generates an id when none is given, so the label still points at the control', () => {
    const markup = html(h(TextField, { label: 'Имя' }));
    const id = attr(markup, 'input', 'id');
    assert.ok(id);
    assert.equal(attr(markup, 'label', 'for'), id);
  });

  it('keeps a caller describedby first', () => {
    assert.equal(fieldIds('x', true, false, 'hint').describedBy, 'hint x-description');
  });

  it('Select renders a labelled native select with an optional empty first option', () => {
    const markup = html(h(Select, { id: 'period', label: 'Период', placeholder: 'Не выбран', options: [{ value: '7', label: '7 дней' }, { value: '30', label: '30 дней' }] }));
    assert.equal(attr(markup, 'label', 'for'), 'period');
    assert.match(markup, /<select[^>]*id="period"/);
    assert.match(markup, /<option value="">Не выбран<\/option><option value="7">7 дней<\/option>/);
  });

  it('Select is regular size by default; size="sm" is the compact toolbar control', () => {
    const options = [{ value: 'ru', label: 'Русский' }];
    assert.doesNotMatch(html(h(Select, { label: 'Язык', options })), /rf-select--sm/);
    assert.match(html(h(Select, { label: 'Язык', options, size: 'sm' })), /class="rf-select rf-select--sm"/);
  });

  it('Select with hideLabel keeps a real label for screen readers, hidden only visually', () => {
    const markup = html(h(Select, { id: 'compare', label: 'Сравнение', hideLabel: true, options: [{ value: 'year', label: 'к прошлому году' }] }));
    assert.equal(attr(markup, 'label', 'for'), 'compare');
    assert.match(markup, /<label class="rf-field__label visually-hidden" for="compare">Сравнение<\/label>/);
    assert.doesNotMatch(markup, /aria-label/);
  });
});

describe('Badge', () => {
  it('always says its status in text; the dot is decorative', () => {
    const markup = html(h(Badge, { tone: 'danger' }, 'Убыток'));
    assert.match(markup, /rf-badge--danger/);
    assert.match(markup, /<span aria-hidden="true" class="rf-badge__dot"><\/span><span>Убыток<\/span>/);
  });

  it('adds a longer description for screen readers', () => {
    const markup = html(h(Badge, { tone: 'info', description: 'Источник: демо-снимок' }, 'Демо'));
    assert.match(markup, /class="visually-hidden"> — Источник: демо-снимок</);
    assert.equal(attr(markup, 'span', 'title'), 'Источник: демо-снимок');
  });
});

describe('InlineStatus', () => {
  const role = (markup: string) => attr(markup, 'div', 'role');

  it('interrupts only for an error; success, info and warning stay polite', () => {
    assert.equal(role(html(h(InlineStatus, { tone: 'error' }, 'Ошибка'))), 'alert');
    assert.equal(role(html(h(InlineStatus, { tone: 'success' }, 'Сохранено'))), 'status');
    assert.equal(role(html(h(InlineStatus, { tone: 'info' }, 'Пояснение'))), 'status');
    assert.equal(role(html(h(InlineStatus, { tone: 'warning' }, 'Данные устарели'))), 'status');
    assert.equal(role(html(h(InlineStatus, { tone: 'warning', announce: 'alert' }, 'Срочно'))), 'alert');
    assert.equal(role(html(h(InlineStatus, { tone: 'warning', announce: 'none' }, 'Всегда на месте'))), undefined);
  });

  it('defaults to info, and every tone has its own class and a decorative icon', () => {
    assert.match(html(h(InlineStatus, null, 'x')), /rf-status--info/);
    for (const tone of ['success', 'error', 'warning', 'info'] as const) {
      const markup = html(h(InlineStatus, { tone }, 'x'));
      assert.match(markup, new RegExp(`class="rf-status rf-status--${tone}"`));
      assert.match(markup, /<svg[^>]*aria-hidden="true"/);
    }
  });

  it('shows the title, the text and the action', () => {
    const markup = html(h(InlineStatus, { tone: 'warning', title: 'Данные устарели', action: h(Button, { size: 'sm' }, 'Обновить') }, 'Последняя синхронизация вчера'));
    assert.match(markup, /Данные устарели.*Последняя синхронизация вчера.*Обновить/);
  });

  it('renders nothing when there is no message, so it leaves the DOM with its state', () => {
    assert.equal(html(h(InlineStatus, { tone: 'error' }, '')), '');
    assert.equal(html(h(InlineStatus, { tone: 'success' }, null)), '');
    assert.equal(html(h(InlineStatus, { tone: 'success' }, false)), '');
    assert.equal(html(h(InlineStatus, { tone: 'error' })), '');
  });

  it('keeps a long message whole, has no timer of its own and carries id, test id and the compact look', () => {
    const long = 'Очень длинное сообщение об ошибке '.repeat(20).trim();
    const markup = html(h(InlineStatus, { tone: 'error', compact: true, id: 'secret-error', testId: 'error-connection' }, long));
    assert.ok(markup.includes(long));
    assert.equal(attr(markup, 'div', 'id'), 'secret-error');
    assert.equal(attr(markup, 'div', 'data-testid'), 'error-connection');
    assert.match(markup, /rf-status--compact/);
  });

  it('shows the new text when its state changes (a plain function of its props)', () => {
    assert.match(html(h(InlineStatus, { tone: 'success' }, 'Отчёт загружен')), /Отчёт загружен/);
    const next = html(h(InlineStatus, { tone: 'info' }, 'Отчёт удалён'));
    assert.match(next, /Отчёт удалён/);
    assert.doesNotMatch(next, /загружен/);
  });
});

describe('Card and skeletons', () => {
  it('Card padding is chosen explicitly: padded content or a table edge to edge', () => {
    assert.match(html(h(Card, { padding: 'default' }, 'x')), /class="rf-card rf-card--pad"/);
    assert.match(html(h(Card, { padding: 'none', as: 'section' }, 'x')), /<section class="rf-card">/);
  });

  it('skeletons are hidden from assistive tech', () => {
    assert.match(html(h(SkeletonText, { lines: 2 })), /^<span class="rf-skeleton-text" aria-hidden="true">(<span class="rf-skeleton rf-skeleton--line"><\/span>){2}<\/span>$/);
    assert.match(html(h(SkeletonMetric)), /aria-hidden="true"/);
  });
});

describe('Dialog', () => {
  const noop = () => {};
  const props = { onClose: noop, title: 'Добавить событие', description: 'Короткое пояснение', closeLabel: 'Закрыть' };

  it('renders nothing while closed', () => {
    assert.equal(html(h(Dialog, { ...props, open: false }, 'Содержимое')), '');
  });

  it('is a modal dialog named by its title and described by its description', () => {
    const markup = html(h(Dialog, { ...props, open: true }, 'Содержимое'));
    assert.doesNotMatch(markup.match(/^<div[^>]*>/)?.[0] ?? '', /role=/, 'the backdrop has no role');
    assert.match(markup, /<div[^>]*role="dialog"[^>]*aria-modal="true"/);
    const labelledBy = markup.match(/role="dialog"[^>]*aria-labelledby="([^"]+)"/)?.[1];
    const describedBy = markup.match(/role="dialog"[^>]*aria-describedby="([^"]+)"/)?.[1];
    assert.ok(labelledBy && describedBy);
    assert.match(markup, new RegExp(`<h2[^>]*id="${labelledBy}"[^>]*>Добавить событие</h2>`));
    assert.match(markup, new RegExp(`<p[^>]*id="${describedBy}"[^>]*>Короткое пояснение</p>`));
    assert.match(markup, /role="dialog"[^>]*tabindex="-1"/, 'the panel can take focus when nothing inside can');
  });

  it('points to no description when there is none', () => {
    const markup = html(h(Dialog, { ...props, description: undefined, open: true }, 'Содержимое'));
    assert.doesNotMatch(markup, /aria-describedby/);
  });

  it('gives two dialogs different ids', () => {
    const markup = html(h('div', null, h(Dialog, { ...props, open: true }, 'A'), h(Dialog, { ...props, open: true }, 'B')));
    const ids = [...markup.matchAll(/aria-labelledby="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(ids.length, 2);
    assert.notEqual(ids[0], ids[1]);
  });

  it('the close button has a translated name; without closeLabel there is none', () => {
    const markup = html(h(Dialog, { ...props, open: true }, 'Содержимое'));
    assert.match(markup, /<button[^>]*aria-label="Закрыть"/);
    assert.doesNotMatch(html(h(Dialog, { ...props, closeLabel: undefined, open: true }, 'Содержимое')), /<button/);
  });

  it('puts the actions after the content, in the order given, and reports work in progress', () => {
    const markup = html(h(Dialog, { ...props, open: true, pending: true, actions: [h(Button, { key: 'c', variant: 'secondary' }, 'Отмена'), h(Button, { key: 's', type: 'submit' }, 'Сохранить')] }, 'Содержимое'));
    assert.match(markup, /rf-dialog__body">Содержимое<\/div><div class="rf-dialog__actions">.*Отмена.*Сохранить/);
    assert.match(markup, /role="dialog"[^>]*aria-busy="true"/);
  });
});
