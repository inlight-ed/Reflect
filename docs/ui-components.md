# Базовые UI-компоненты

Код: `artifacts/shift-market/src/components/ui/`, стили: `src/styles/ui.css` (классы `rf-*`, значения только из `styles/tokens.css`).

```tsx
import { Button, IconButton, TextField, Select, Badge, Card, InlineNotice, Dialog, SkeletonText, SkeletonCard, SkeletonMetric } from '@/components/ui';
```

Компоненты зависят только от React, lucide-react и `cn` из `@/lib/utils`. Импортировать `@/components/common` или страницы из них нельзя, иначе появятся циклы.

| Компонент | Когда использовать | Главное |
|---|---|---|
| `Button` | любое действие | `variant`: `primary` (одно главное действие на экране), `secondary`, `tertiary` (тихое), `danger`. `size`: `md` (40 px) или `sm` (32 px). `pending` блокирует кнопку, показывает спиннер и `aria-busy`. По умолчанию `type="button"`. |
| `IconButton` | кнопка только с иконкой | `label` обязателен: это имя для скринридера и подсказка. Без него код не компилируется. |
| `TextField` | однострочный ввод | `label`, `description`, `error`. Связи `label`↔поле и `aria-describedby` на описание и ошибку проставляются сами, ошибка ставит `aria-invalid`. Остальные свойства — как у `<input>`. |
| `Select` | выбор из списка | Нативный `<select>` (на телефоне системный выбор). `options`, необязательный `placeholder` с пустым значением. `size="sm"` — компактный 32 px для панелей и оболочки (как `Button size="sm"`). `hideLabel` — подпись только для экранного диктора, когда назначение видно из контекста; подпись при этом обязательна. |
| `Badge` | короткий статус | `tone`: `neutral`, `success`, `warning`, `danger`, `info`. Текст обязателен, цвет и точка декоративные. `description` — пояснение для скринридера и подсказки. |
| `Card` | поверхность для группы | `padding` обязателен: `"default"` для содержимого, `"none"` для таблицы или списка во всю ширину. Без него код не компилируется. `as="section"`, если внутри свой заголовок. |
| `InlineNotice` | сообщение внутри страницы | `tone` со своей иконкой, `title`, одно `action`. Объявление: `danger` — `alert`, остальные — `status`. `announce="none"` для сообщений, которые есть с первой отрисовки. |
| `Dialog` | короткая задача, которая прерывает экран (форма) | Управляемый: `open` и `onClose` (Escape, клик по подложке, ×). `title` обязателен (`aria-labelledby`), `description` — `aria-describedby`. `closeLabel` — переведённое имя кнопки ×; без него кнопки нет. `children` — содержимое, прокручивается внутри; `actions` — кнопки внизу справа: вторичная первой, главная последней. `pending` — Escape и подложка не закрывают, `aria-busy`. `initialFocus` — что получает фокус первым (по умолчанию первый контрол содержимого). Фокус, возврат фокуса и блокировка прокрутки — из `useFocusTrap`, правила — в `interaction-patterns.md`, раздел 5. Кнопка отправки формы в `actions` связывается с формой через `form={id}`. Опасные действия подтверждаются `HoldButton`, а не диалогом (D-I1). |
| `SkeletonText` / `SkeletonCard` / `SkeletonMetric` | пока данные грузятся | Скрыты от скринридера. Сам загружающийся блок помечается `aria-busy="true"`. |

Политика использования компонентов и порядок миграции экранов — в [`visual-direction.md`](visual-direction.md), раздел 6.

## Соответствие старым классам

Старые классы остаются, пока экраны не переведены:

| Сейчас | Станет |
|---|---|
| `.btn`, `.btn.secondary`, `.btn.danger`, `.btn-small` | `Button` |
| `.top-action` | `IconButton` |
| `.field` + `<small>` | `TextField` / `Select` |
| `.status-tag.tag-*` | `Badge` (подписи решений и источников — в PR со статусами; `.source-pill` удалён в C01 PR5) |
| `.card` (без внутренних отступов) | `Card padding="none"` |
| `.card.card-pad` (отступ 20 px) | `Card padding="default"` (отступ 24 px, на мобильном 16 px) |
| `.report-notice`, `.assumption-note`, `.advertising-note`, `.form-error` | `InlineNotice` |
| `.skeleton` в `LoadingState` | `Skeleton*` |

**Карточки при переносе.** `padding` у `Card` обязателен, поэтому плотность всегда выбирается явно: `.card` без `.card-pad` — это `padding="none"`, с ним — `padding="default"`. Даже при правильном варианте вид немного меняется: отступ 20 → 24 px, радиус 6 → 12 px, рамка `#252b35` → `border-strong`. Это плановое изменение, его сверяют скриншотами экрана.

`useFocusTrap` (`components/ui/use-focus-trap.ts`) — общий модальный фокус для `Dialog` и мобильного меню: фокус внутрь, Tab по кругу, Escape, возврат фокуса к открывшему элементу, блокировка прокрутки страницы со счётчиком открытых слоёв. Новые слои с фокусом используют его, а не свой код.

Уже есть и не дублируются: `ProgressBar` и `HoldButton` в `components/motion.tsx`, подсказка `Hint` в `components/common.tsx`.
