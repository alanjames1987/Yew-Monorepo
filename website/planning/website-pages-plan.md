# Website Pages Plan

This is a page-inventory pass only: what pages the site needs and why. No
design, layout, or page copy here - that's a later pass. Every page below
has to earn its spot; "sites like this usually have one" is not, by itself,
a reason to build it. Grounded in the real roadmap
(`docs/developer-docs/roadmap/README.md`), the real license FAQ
(`docs/homelab/license/faq.md`), the current (overloaded) `about.astro`, and
how the companies we've already named as inspirations
(`docs/developer-docs/other-companies/company-inspiration.md` - GitLab,
n8n, Mattermost, MongoDB, Elastic, HashiCorp, Sentry, TimescaleDB, Nango,
Home Assistant) structure their own fair-code/open-core marketing sites.

## Proposed pages

- **Home** (redesign of existing `index.astro`) - The current copy still
  says "search engine"; the real positioning is "knowledge engine" (search
  + MCP + a grounded assistant). The entry point has to carry the current
  pitch, not a pre-repositioning one.

- **Product / How Canknowpy Works** - A real explanation of what "knowledge
  engine" means in practice: hybrid search, summarization, MCP, the
  assistant. This is a multi-part idea that a hero section can't carry,
  and currently has nowhere to live at all.

- **MCP** - Explicit ask, and genuinely justified independent of that: an
  experimental MCP server already exists and works
  (`backend/src/mcp/`), and the roadmap names it as one of the two things
  (with the assistant) that make this a knowledge engine rather than a
  search box. It's also a real, specific, checkable claim - not vaporware
  - which is exactly the kind of claim worth its own page for a technical
  evaluator deciding whether to self-host this.

- **Integrations** - What can Canknowpy actually index today (Gmail, your own
  websites via the crawler, FTP/SFTP) vs. what's planned (Slack, Drive,
  per the roadmap) - stated honestly as current vs. planned, not blurred
  together. Answers the first question any evaluator asks ("can it search
  X") without duplicating the OAuth/setup detail that belongs in docs.

- **Self-Hosting / Deploy** - A marketing-level case for *why* you'd run
  this yourself (homelab-friendly, Raspberry Pi-capable, Docker), ending
  in a link to the real docs for the how-to. Self-hosting isn't one
  feature among several right now - it's the entire current audience and
  product (V1) - and today it only gets a single "Get Started" button.

- **Privacy** - Explicit ask, and the literal word in the tagline
  ("privacy focused personal search engine") is currently unsubstantiated
  anywhere beyond the tagline itself. Needs to say concretely what stays
  on your own infrastructure, what (if anything) leaves it (e.g. an
  optional hosted embedding provider), and what Canknowpy never does. A claim
  this central to the brand needs backing or it's just a slogan.

- **Fair-Code Licensing** - We already wrote a full FAQ for this
  (`docs/homelab/license/faq.md`) because fair-code is a real point of
  confusion: it is *not* OSI open source, and every inspiration company
  we named (n8n, Elastic, HashiCorp, Sentry) carries dedicated
  licensing-explainer content for exactly this reason. Right now this
  lives buried inside `about.astro`, mixed in with three other topics.

- **Principles & Values** (template, content to follow) - Explicit ask.
  Also independently justified: visitors are being asked to self-host
  something that touches their email and files. For a privacy/fair-code
  product, a stated set of values is doing real trust-building work that
  a feature list can't do on its own.

- **Roadmap** (public-facing, lighter than the internal one) - The
  product is pre-paid-tier and early-stage; publishing direction (without
  committing to ship dates) is standard practice at the fair-code
  companies we're modeling (GitLab and n8n both publish theirs). Lets us
  honestly reference MCP/assistant/business-tier plans as *plans*,
  instead of either hiding them or implying they exist today.

- **Changelog** - Low-effort, concrete trust signal: CalVer versions are
  already real and dated (see `docs/developer-docs/ci_cd/README.md`).
  Surfacing "here's what shipped, and when" tells a homelab evaluator the
  project is actively maintained, with no new content to invent.

- **Community** - GitHub/Discord links, how to get involved. For a
  fair-code product that explicitly isn't trying to monetize individual
  self-hosters (per the license FAQ), community engagement is the actual
  current growth mechanism, not an optional nicety - there's no self-serve
  purchase funnel to point people into instead.

- **Privacy Policy & Terms of Service** - Not currently on the site at
  all. A baseline legal requirement for any public site (even just
  analytics), and especially exposed for a brand whose entire pitch is
  the word "privacy" - the gap itself is a credibility risk.

- **About / Company** (replaces the current overloaded `about.astro`) -
  Once licensing, roadmap/status, and principles move to their own pages,
  what's left is a real, focused need: who's building this and why it
  exists. The current page tries to be four pages at once; none of them
  well.

## Considered and deliberately not included (yet)

- **Pricing (with real numbers)** - There is no paid tier live today
  (Business/Enterprise are V3+/not launched per the roadmap). A page with
  fabricated prices would repeat the mistake already sitting unused in
  `_archive/pricing.astro` (literal template placeholder pricing that was
  never real). The honest version of this content belongs in Roadmap's
  tier description, not a standalone page pretending something is for
  sale.
- **Team** - The existing team content (`src/content/team/*.md`) is
  unedited template filler (fake names, fake bios). A team page is
  legitimate once there's real information to put on it; a fake one is
  worse than none.
- **Customer testimonials / case studies** - No customers yet to quote.
- **Contact (as a full page)** - No sales motion or support team to
  justify a dedicated page yet; a contact method (e.g. security
  disclosure email) can live in the footer instead.
- **Comparison pages ("Canknowpy vs. X")** - Potentially valuable later, but
  requires careful, factual claims about competitors that are worth
  getting right rather than rushing into this pass.
- **Security** (as separate from Privacy) - Folded into the Privacy page
  instead of split out: there's no compliance certification (SOC2 is a
  V4 item) to justify a distinct page yet, and splitting them now would
  just thin out both.
- **Blog** - No content plan exists yet (the only roadmap mention is a
  bare bullet under V3's "Marketing Site" item), and the only existing
  posts (`src/content/blog/*.md`) are generic template filler unrelated
  to Canknowpy. Worth revisiting once there's an actual reason to write
  something, not before.
