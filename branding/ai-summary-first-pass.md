# Branding: AI Summary, First Pass

This is Claude's understanding of the Yew Search branding direction, written
down after a styling review of the live website. It's a first pass to be
corrected, not a finished brand guide - if something here is wrong, that's
useful signal, not a problem.

## The core concept

The company *is* the tree, not just a logo of one. The product's actual
architecture is meant to map onto a real yew tree, not just borrow its name:

- **Roots = integrations.** Gmail, your own websites, FTP, and whatever
  comes later (Slack, Drive, etc.). Roots are underground, unglamorous, and
  numerous, and they reach out into territory that isn't the tree itself -
  exactly what an integration does: it reaches into someone else's system
  and pulls data back toward the plant. Nobody sees the roots directly; they
  just see that the tree is alive because of them.
- **Trunk = the search/data engine.** The single structural channel
  everything passes through - hybrid search, the index, OpenSearch, vector
  search. A trunk doesn't do much visually, but nothing above it works
  without it.
- **Branches/bloom = your data as it surfaces.** Search results, summaries,
  what MCP hands to an AI tool. The visible, reachable payoff - where roots
  are hidden and the trunk is structural, the branches are the part a
  person actually interacts with.

Picking a *yew* specifically isn't incidental: yews are known for extreme
longevity and for regenerating from old growth rather than dying off - an
apt, quiet metaphor for "small, sustainable, built to last, not chasing a
hypergrowth exit." That lines up directly with the real Principles document
(`website/src/pages/principles.astro`): staying small on purpose, fair-code
with no bait-and-switch, no surprise relicensing.

## The aesthetic direction

Forest, magical creatures - a mythic, woodland register, not generic SaaS
minimalism. The existing acorn-elf mascot (`website/src/assets/yew-icon-black.svg`,
also in `branding/`) already fits this - pointed ears, a leafy sprout, an
acorn-cap head - but today it's stranded alone on the homepage hero instead
of being part of a consistent visual system across the site.

## Where the current site falls short of this

From a live review of the deployed site (screenshots, not just source):

- The inner pages (Product, MCP, About, Principles, etc.) are visually
  identical to each other - centered H1, green H2, grey paragraph, repeat.
  The mascot's personality doesn't survive past the homepage.
- The homepage feature-grid icons are generic Boxicons (a lock, a
  magnifying glass, a globe) in flat green circles - stock icons from the
  Astro starter template this site was built on, not anything considered
  for this product.
- The color system is one flat SaaS green plus black plus slate grey -
  `hsl(142.1,76.2%,36.3%)`, hardcoded as a raw string 72 times across 15
  files, with no theme tokens defined in `tailwind.config.cjs` at all
  beyond font family.
- Primary CTA buttons are solid black, while the brand green only shows up
  in nav links and small text accents - the loudest visual element on the
  page isn't the brand color.
- Long, dense pages (Principles especially, a 7-section policy document)
  have no in-page navigation.

## Proposed direction (code-only, since illustration isn't something I do well)

In priority order:

1. **Real forest palette as Tailwind theme tokens** - deep forest green
   (primary), bark brown (replacing black as the neutral/secondary),
   warm gold/amber (bloom/highlight, already informally used on the Draft
   badge), parchment-tinted background instead of pure white. Single
   highest-leverage change: fixes the generic-SaaS feel and the
   button-vs-brand-color mismatch with no new art required.
2. **Swap the headline typeface** (Bricolage Grotesque -> something with
   more storybook character, e.g. Fraunces) while keeping Inter for body
   copy. One Fontsource package swap.
3. **Reuse the existing acorn-elf SVG as a recurring motif** - it's a
   single-path, single-color vector, safe to recolor and resize via code
   and reuse as a bullet mark, corner flourish, or section divider,
   without touching the linework itself.
4. **Restructure the Product page around Roots -> Trunk -> Branches** -
   rename the existing three sections to the metaphor and connect them
   with simple geometric/CSS connector lines (not illustration).
5. **Per-page geometric motifs** - growth rings for the Principles
   exception-review table (a yearly-reviewed exception is, literally, one
   ring per year), branching line patterns for Integrations. Deliberately
   limited to geometric/generative shapes, not character or scene
   illustration, which I can't do well and shouldn't attempt.
6. **Dark-mode tokens matching the theme** - a "night forest" palette
   instead of Tailwind's default slate grey fallback.
7. **A reusable "seal" badge component** - formalizing the accidental
   wax-seal look of the current Draft badge into a shared component.

## Open questions for Alan

- Is the roots/trunk/branches mapping exactly right, or would he frame any
  piece differently (e.g. does summarization belong to "branches" or is it
  its own thing - sap, maybe)?
- Exact palette values (this doc proposes direction, not hex codes) -
  worth deciding alongside real hand-drawn art rather than Claude guessing
  colors in isolation.
- Whether new illustration (a person, not Claude) is planned, and whether
  code changes should leave deliberate room for it (e.g. placeholder
  illustration slots) rather than filling every gap with geometric
  substitutes.
