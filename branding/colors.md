# Yew Search Colors

The one list of Yew Search's colors. The app (`frontend/src/app.css`) is the source these values come from. The website and the docs use the same values, so a color here looks the same everywhere.

Every surface has a white background by default. Dark mode is optional, and the visitor turns it on with a toggle.

## Brand Green

| Name | Hex | Use |
|---|---|---|
| Primary | `#16a34a` | Buttons, links, focus rings and brand text in light mode |
| Primary (dark mode) | `#22c55e` | The same, in dark mode |
| Primary hover | `#15803d` | Hover and pressed states in light mode. Also the dark mode focus ring. |
| Primary tint | `#f0fdf4` | Light green backgrounds, such as hover on a card |
| On primary (dark mode) | `#052e16` | Text on a primary button in dark mode |

The full green scale is Tailwind's `green` scale. The website calls it `brand`:

| Shade | Hex |
|---|---|
| 50 | `#f0fdf4` |
| 100 | `#dcfce7` |
| 200 | `#bbf7d0` |
| 300 | `#86efac` |
| 400 | `#4ade80` |
| 500 | `#22c55e` |
| 600 | `#16a34a` |
| 700 | `#15803d` |
| 800 | `#166534` |
| 900 | `#14532d` |
| 950 | `#052e16` |

## Light Mode

| Name | Hex | Use |
|---|---|---|
| Background | `#ffffff` | Page background, cards, popovers |
| Foreground | `#09090b` | Body text and headings |
| Secondary | `#f4f4f5` | Secondary buttons, muted panels, the docs navbar and footer, code backgrounds |
| Secondary foreground | `#18181b` | Text on secondary surfaces |
| Muted foreground | `#71717a` | Help text, captions, timestamps |
| Border | `#e4e4e7` | Borders, dividers and inputs |
| Destructive | `#ef4444` | Delete buttons and errors |

## Dark Mode

| Name | Hex | Use |
|---|---|---|
| Background | `#0c0a09` | Page background |
| Card | `#1c1917` | Cards, the app sidebar, the docs navbar and footer |
| Popover | `#171717` | Menus and dropdowns |
| Foreground | `#f2f2f2` | Body text and headings |
| Secondary | `#27272a` | Secondary buttons and code backgrounds |
| Muted | `#262626` | Muted panels |
| Accent | `#292524` | Hovered menu items |
| Muted foreground | `#a1a1aa` | Help text, captions, timestamps |
| Border | `#27272a` | Borders, dividers and inputs |
| Destructive | `#7f1d1d` | Delete buttons and errors |

## Where Each Surface Defines Them

- **App:** `frontend/src/app.css`, as `hsl()` CSS variables. Change a color here first.
- **Docs:** `docs/src/css/custom.css`, as Infima variables with the same `hsl()` values.
- **Website:** `website/tailwind.config.cjs` (the `brand` scale) and `website/src/css/custom.css` (page background and text). Grays use Tailwind's built-in `zinc` scale and dark surfaces use `stone`, which match the app's values above.

When a color changes, update this file and all three surfaces together.
