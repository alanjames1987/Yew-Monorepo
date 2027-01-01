# Canknowpy Slogan

The one place the slogan is written down. Use it word for word, in sentence case.

## The Slogan

> Self-hosted search for your scattered knowledge.

This is the slogan everywhere today: the website, the docs, the READMEs, the GitHub organization page and anything else that needs one.

## The Homepage Flip Card

The website's homepage hero is the one place the slogan moves. The last word sits on a single card that slowly turns over to show the kinds of things Canknowpy searches, then comes back to "knowledge", and around again. The words are left-justified, lined up under the rest of the headline.

"Knowledge" is the home position and the primary word: it has no card, just the headline's own color on a transparent background. It's also what screen readers, search engines and visitors without JavaScript get. Every other word has its own card, a nature color with text in the same color family:

| Word | Idea | Color | Light mode: card / text | Dark mode: card / text |
|---|---|---|---|---|
| knowledge | the slogan itself | none (headline color) | transparent / headline color | transparent / headline color |
| email | sky | Blue | sky-100 `#e0f2fe` / sky-700 `#0369a1` | sky-900 `#0c4a6e` / sky-300 `#7dd3fc` |
| calendar | sunlight | Yellow | yellow-100 `#fef9c3` / yellow-500 `#eab308` | yellow-600 `#ca8a04` / yellow-200 `#fef08a` |
| files | bark | Orange | orange-100 `#ffedd5` / orange-800 `#9a3412` | orange-950 `#431407` / amber-700 `#b45309` |
| notes | fern | Green | lime-100 `#ecfccb` / lime-800 `#3f6212` | lime-900 `#365314` / lime-300 `#bef264` |
| messages | berry | Pink | rose-100 `#ffe4e6` / rose-700 `#be123c` | rose-900 `#881337` / rose-300 `#fda4af` |

The names are Tailwind's color scales. The values live in `website/src/pages/index.astro`.

One calm card, not a departure board of clacking tiles: the motion should feel like the rest of the forest and canopy branding.

## One Slogan per Audience

When Canknowpy grows past self-hosting, each audience gets its own version of the slogan. The pattern stays the same: "[kind of] search for [whose] scattered [what]."

| Audience | Slogan | In use |
|---|---|---|
| Self-hosted (homelab) | Self-hosted search for your scattered knowledge. | Yes, today |
| Cloud | Cloud search for your scattered knowledge. | When the cloud launches |
| Enterprise | Enterprise search for your company's scattered knowledge. | When the enterprise tier launches |
| Family and kids | Kid-safe search for their scattered homework. | Maybe, some day |

Until a version is in use, the self-hosted slogan is the only one shown anywhere.

## A Note on the Kids Version

If the family version ever ships, it comes with this disclaimer:

> Disclaimer: Canknowpy cannot find homework that was never done.
