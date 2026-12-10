---
name: Reflect
description: Аналитика бренда на Kaspi в монохроме — тихий почти чёрный экран, где цвет означает только события и риски.
colors:
  ground: "#09090b"
  ground-sunken: "#060607"
  surface: "#111215"
  surface-raised: "#17191d"
  surface-selected: "#1a1c21"
  surface-control: "#1d1f24"
  line: "#1d1f24"
  line-strong: "#2c2f36"
  line-control: "#666c78"
  ink-strong: "#f2f4f7"
  ink: "#e3e6eb"
  ink-secondary: "#a7adb8"
  ink-muted: "#868d99"
  ink-on-accent: "#09090b"
  accent: "#f2f4f7"
  accent-hover: "#ffffff"
  risk: "#fb9a5a"
  estimate: "#f3d48c"
  loss: "#f87171"
  done: "#9bd88a"
  event-media: "#f0a6ca"
  event-ads: "#6cc4ff"
  event-price: "#f3d48c"
  event-competitor: "#fb9a5a"
  event-content: "#a8e06c"
typography:
  page-title:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.03em"
  section-title:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 800
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  metric:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  reading:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  body:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
  caption:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
  technical:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0em"
rounded:
  sm: "7px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
  3xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.ink-on-accent}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-secondary:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink-strong}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
    height: "40px"
  segment:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
  segment-pressed:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.ink-on-accent}"
  nav-item:
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  nav-item-current:
    backgroundColor: "{colors.surface-selected}"
    textColor: "{colors.ink-strong}"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
    padding: "24px"
  list-row-selected:
    backgroundColor: "{colors.surface-selected}"
    textColor: "{colors.ink-strong}"
---

# Design System: Reflect

## Overview

**Тихий экран, громкие события.** Reflect — рабочий инструмент бренд-менеджера: им пользуются днём в офисе за ноутбуком и между делами с телефона. Экран почти чёрный и монохромный, чтобы цифры и решения читались первыми. Цвет не украшает: он означает событие на хронологии, риск, падение или оценку. Если элемент цветной, у этого цвета есть смысл, и он назван в легенде или подписи.

Источник облика — утверждённый макет C3 (холст «Reflect — новый облик Обзора»). Приёмы, взятые в работу: монохромный акцент, список действий и панель подробностей рядом, статус точкой, объяснения крупным текстом для чтения, переключатели-сегменты. Отказались от костюма терминала: капса, моноширинных подписей, декоративных скобок, логов.

Ключевые характеристики:
- почти чёрная нейтральная земля и две ступени поверхностей, разделённые тонкой линией, а не тенью;
- один шрифт Manrope на всё, кроме технических значений (SKU, источник, время синхронизации);
- белый акцент для действия, выбора и фокуса; рост показывается знаком и стрелкой, а не зелёным;
- фирменный ход — **хронология сигналов**: события на одной шкале времени рядом с тем, что они сдвинули.

## Colors

### Primary
- **Белый акцент** (`#f2f4f7`): главная кнопка, нажатый сегмент, текущий пункт меню, линия основного ряда на графике, полосы уверенности, кольцо фокуса. Текст на нём — `ink-on-accent` (`#09090b`, контраст 18:1).

### Neutral
- **Земля** (`#09090b`) — фон страницы и шапки; **поверхность** (`#111215`) — панели; **приподнятая** (`#17191d`) — блоки внутри панели («Следующий шаг»); **выбранная** (`#1a1c21`) — выбранная строка и текущий пункт меню.
- **Линии**: `line` (`#1d1f24`) делит строки и панели, `line-strong` (`#2c2f36`) — рамки кнопок и сегментов, `line-control` (`#666c78`) — рамки полей ввода (≥ 3:1 на любой поверхности).
- **Текст**: `ink-strong` для заголовков и чисел, `ink` для текста, `ink-secondary` для подписей, `ink-muted` для мета-информации. Все ≥ 4,5:1 на всех поверхностях (проверено: muted 5,1:1 на приподнятой).

### Semantic
- **Риск и падение** (`#fb9a5a`): падающий показатель, точка «риск» у действия.
- **Оценка и демо** (`#f3d48c`): точка свежести демо-данных, пометка оценки.
- **Потеря** (`#f87171`): критическая потеря денег, ошибка.
- **Сделано** (`#9bd88a`): завершённое действие, успешная синхронизация. Не для роста показателей.

### Event series
Пять цветов только для событий на хронологии, всегда с подписью типа: внешние медиа `#f0a6ca`, реклама Kaspi `#6cc4ff`, цена и промо `#f3d48c`, конкуренты `#fb9a5a`, контент `#a8e06c`.

### Named Rules
- **Правило смысла цвета.** Цвет появляется, только если означает событие, риск, потерю, оценку или готовность. Декоративного цвета нет.
- **Рост без зелёного.** Рост — знак «+» и стрелка вверх цветом текста; ноль — серый без знака; падение — оранжевым со стрелкой вниз и настоящим минусом «−».

## Typography

Один шрифт — **Manrope Variable** — на заголовки, текст, подписи и числа (числа с `font-variant-numeric: tabular-nums`). **JetBrains Mono** — только для технических значений: SKU, источник, время синхронизации.

### Hierarchy
- `page-title` 34/800 — название раздела (H1 = имя страницы, слоган уходит в подзаголовок).
- `section-title` 20/800 — заголовок панели.
- `metric` 28/800 — значение KPI.
- `reading` 17/400, длина строки до 62 символов — объяснения и выводы ИИ, текст для чтения.
- `body` 14, `label` 13, `caption` 12 — интерфейс.

### Named Rules
- **Без капса.** Никакого `text-transform: uppercase` и разрядки, даже в мелких подписях.
- **Без подписи над заголовком.** Мета-информация (источник, период, уверенность) идёт строкой под текстом, а не над заголовком.

## Layout

- Шапка во всю ширину: логотип, разделы в строку, свежесть данных, «Спросить Reflect». На узком экране разделы переносятся; на телефоне шапка сворачивается в меню.
- Контент до 1360 px, поля 40 px (16 px на телефоне), отступ между панелями 20–24 px.
- Сетка 12 колонок. Пары панелей делятся 7/5 или 5/6; на ширине меньше 900 px панели встают в одну колонку.
- Внутри панели — 24 px поля, строки списка разделены линией, а не карточками.

## Elevation & Depth

Глубина — ступенями поверхности и тонкой линией, без теней. Тень (`0 8px 24px rgba(0,0,0,.4)`) только у всплывающих элементов: меню, подсказки, диалоги. Свечения, стекла и градиентов нет.

## Shapes

Панели скруглены на 14 px, поля и кнопки на 8 px, сегменты на 7 px, точки статуса и номера событий — круги. Рамка одна на весь блок; полоса по одной стороне запрещена.

## Components

### Buttons
Главная — белая с тёмным текстом, высота 40 px (44 px на телефоне). Вторичная — прозрачная с рамкой `line-strong`. Опасное действие — удержанием, с подсказкой «Удерживайте».

### Segments
Группа кнопок с `aria-pressed` в общей рамке: период, тип действия («Все / Риски / Возможности»). Нажатая — белая.

### Panels
Поверхность `surface`, рамка `line`, скругление 14 px. Вложенных карточек нет: внутри панели — строки и блоки `surface-raised`.

### Inputs / Fields
Общие компоненты `Select`, `Dialog`, `InlineStatus`, `Toast` из `docs/ui-components.md`; рамка `line-control`, фокус — белое кольцо 2 px со смещением 2 px.

### Navigation
Разделы в шапке; текущий — фон `surface-selected` и `aria-current="page"`. Счётчик «Требует внимания» — белая плашка.

### Список и подробности (signature)
Слева список: точка статуса (оранжевая — риск, светлая — возможность), тип, название, эффект и уверенность. Справа панель выбранного: объяснение шрифтом `reading`, следующий шаг, ожидаемый эффект, сигналы с отметкой «подтверждает / не подтверждает». Строка — `<button aria-pressed>`, выбранная подсвечена фоном.

### Хронология сигналов (signature)
Шкала времени периода; события — пронумерованные круги цвета своего типа, ниже расшифровка номер → событие → тип, дата, объект. Рядом вывод ИИ с источником и уверенностью. Когда есть дневные продажи, события ставятся отметками прямо на график.

## Do's and Don'ts

### Do:
- **Do** подписывать у каждой цифры период, источник и сравнение («к прошлым 30 дням»).
- **Do** показывать отсутствие значения «—» с причиной (`MissingValue`), а не нулём.
- **Do** использовать один шрифт и табличные цифры; технические значения — моноширинным.
- **Do** держать контраст текста ≥ 4,5:1 и видимый фокус у всего интерактивного.

### Don't:
- **Don't** красить рост зелёным и ноль как рост.
- **Don't** ставить капс, моноширинные подписи-«терминал», подписи над заголовками.
- **Don't** делать полосу по одному краю блока, вложенные карточки, градиенты, свечения и стекло.
- **Don't** использовать символы «↗ ✓ ✗» вместо иконок: только SVG одной толщины.
- **Don't** рисовать данные, которых нет: мини-графики, тренды и кейсы только из реальных данных.
