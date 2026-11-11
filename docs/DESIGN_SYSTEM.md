# Design system: what the screens are built from

The rules the mobile screens already follow, written down so a new screen
looks like the others. Mobile first (390px wide); a wider layout comes later.
Colours are Tailwind tokens defined ONCE in `frontend/src/index.css` (`@theme`).

## 1. Colour tokens

| Token | Value | Use |
|-------|-------|-----|
| `ground` | #f7f5f0 | page background |
| `card` | #ffffff | cards, inputs, tab bar |
| `ink` | #1f2a24 | main text |
| `muted` | #5e6b63 | secondary text (4.5:1 on `ground`) |
| `line` | #e6e1d6 | thin borders, skeleton bars |
| `field` | #cfc9bb | input borders |
| `brand` | #2f6b4f | primary button, links, active tab |
| `brand-dark` | #1f4a36 | text on `brand-soft` |
| `brand-soft` | #e8f0ea | calm information boxes |
| `danger` | #8f2d18 | errors, "late" |
| `danger-soft` | #fbe6e0 | error boxes, "late" pill |

Colours still written as literals in the code (to become tokens next):
amber `#fbefd5` / `#7a4e00` / `#5c3b00` (due soon, stale banner), neutral
pill `#ecEae3` / `#455249`, household tag `#dde8e0`, info text `#33453b`.

**Rule:** colour never carries meaning alone. "2 days late" is a word;
the red only helps. Text must pass 4.5:1.

## 2. Type (font: Inter, then system-ui)

| Role | Size / weight |
|------|----------------|
| Screen title (h1) | 26px bold, tight tracking |
| Section label | 13px semibold, UPPERCASE, wide tracking, `muted` |
| Card title | 16px semibold (15px in compact rows) |
| Secondary line | 13px, `muted` |
| Caption | 12px, `muted` |
| Status pill | 12px semibold |
| Scope tag | 11px semibold |

## 3. Space and shape

- Page: 20px side padding, 28px top, 20px between sections.
- Section label to its card: 8px.
- Card: `rounded-2xl` (16px), 1px `line` border, `card` background,
  rows separated by a 1px `line` divider; row padding 16px x 12px.
- Inputs and buttons: 48px tall, `rounded-xl` (12px). Pills: fully round.
- Touch targets: at least 44px tall, always.

## 4. Components

- **Primary button:** `brand` background, white text, 48px (card action: 44px).
- **Secondary action:** text in `brand`, semibold, no background.
- **Danger action:** text or fill in `danger`; destructive actions ask for the password.
- **Status pill:** word + colour: late = `danger-soft`, due soon = amber, later/none = neutral.
- **Scope tag:** "You" (neutral) or "Household" (green) on EVERY suggestion and list.
- **Notice box:** `brand-soft` for information, `danger-soft` + `role="alert"` for
  errors, amber + `role="status"` for "may be out of date".
- **Tab bar:** five tabs (Home, Suggestions, Lists, Household, Settings), 76px high,
  icon above label, active tab in `brand`.

## 5. States every data screen must have

1. data  2. empty (say why and what to do)  3. loading (skeleton, `role="status"`)
4. cannot reach the server (say nothing was lost, offer "Try again")
5. not enough history (no date, no urgency colour)  6. stale data (amber banner with the age)

## 6. Wording (see UI_CONTRACT.md)

Estimates read "Likely needed around...", never "will run out". History strength is
words ("Based on a long history"), never a percentage or "confidence". A wrong
password is "not correct", never a sign-out.

## 7. Accessibility checklist

Real `<button>` / `<a>` / `<label>`; icon-only buttons have `aria-label`; decorative
icons are `aria-hidden`; every input has a visible label; errors use `role="alert"`.