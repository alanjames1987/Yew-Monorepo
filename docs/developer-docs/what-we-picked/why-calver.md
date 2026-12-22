# Why CalVer

Yew Search uses **Calendar Versioning (CalVer)** instead of Semantic Versioning (SemVer) for its release versioning strategy.

## What Is CalVer?

Calendar Versioning is a versioning convention based on your project's release calendar instead of arbitrary version numbers. Our format is:

```
YYYY.MM.DD.patch
```

**Examples:**
- `2026.11.05.0` - First release on November 5, 2026
- `2026.11.05.1` - Hotfix released same day
- `2026.12.15.0` - Release on December 15, 2026

## Why Not SemVer?

Semantic Versioning (`MAJOR.MINOR.PATCH`) is excellent for **libraries and APIs** where backward compatibility matters to consumers. It communicates:
- **MAJOR** - Breaking changes
- **MINOR** - New features, backward compatible
- **PATCH** - Bug fixes only

However, for **full-stack, self-hosted applications** like Yew Search, SemVer's semantic signaling creates unnecessary overhead:

### SemVer Limitations for Self-Hosted Apps

1. **Meaningless for Coordinated Deployments**
   - You deploy frontend and backend together
   - No external consumers need compatibility guarantees
   - "Is this a minor or major change?" becomes bikeshedding

2. **Artificial Version Inflation**
   - Breaking UI changes → MAJOR bump → v7.0.0
   - Adds feature → MINOR bump → v7.1.0
   - Fixes bug → PATCH bump → v7.1.1
   - Numbers grow arbitrarily with no real meaning

3. **No Time Context**
   - Looking at `v3.2.7` tells you nothing about when it was released
   - Was this last week or 2 years ago?
   - Which version should I use in production?

## CalVer Benefits for Yew Search

### 1. **Deployment Age Is Immediately Visible**

```yaml
# Which is newer?
backend:2026.11.05.0  vs  backend:2026.11.04.0  ← Obviously the 5th

# SemVer equivalent:
backend:v2.3.1  vs  backend:v2.2.9  ← Need to look up release notes
```

### 2. **"Which Version is Newer?" Is Always Obvious**

With CalVer, date comparison is intuitive:
- `2026.12.15.0` > `2026.11.05.0` (December > November)
- `2026.11.05.1` > `2026.11.05.0` (same day, higher patch)

No need to remember if `v2.9.0` came before or after `v2.10.0`.

### 3. **Aligns With Docker Image Lifecycles**

Container images are tagged with build dates by default:
- You already track "when was this built"
- CalVer makes the version tag match that mental model
- Easy to correlate deployment date with release version

### 4. **No Semantic Overhead**

You don't waste time debating:
- "Is changing the search UI a major or minor version bump?"
- "Does fixing this edge case count as a patch?"
- "Should we bump to v2.0.0 for this refactor?"

Just release it. The date is the version.

### 5. **Matches User Mental Model**

Users think in terms of:
- "I'm running the November 5th release"
- "We need to upgrade to last week's version"
- "Roll back to the January 20th deployment"

Not:
- "What features are in v2.3.0 vs v2.2.0?"
- "Is v3.0.0 stable yet?"

### 6. **Simplifies Production Rollback**

When you need to roll back:

```bash
# CalVer: Know exactly what you're rolling back to
docker pull backend:2026.11.04.0  # Last week's stable version

# SemVer: Need to remember which version was stable
docker pull backend:v2.7.3  # Was this the good one or v2.7.2?
```

## Real-World Examples

Many successful projects use CalVer for similar reasons:

| Project | CalVer Format | Type |
|---------|---------------|------|
| **Ubuntu** | `YY.MM` (e.g., 24.04) | Operating System |
| **Bolt** | `YYYY.0M.MICRO` | JavaScript toolchain |
| **pip** | `YY.MINOR` | Python package installer |
| **Unity** | `YYYY.MINOR.MICRO` | Game engine |
| **Twisted** | `YY.MM.MICRO` | Python networking framework |

These are all **full applications or platforms**, not libraries.

## CalVer vs SemVer Comparison

| Aspect | CalVer | SemVer |
|--------|--------|--------|
| **Best for** | Applications, platforms, releases | Libraries, APIs, packages |
| **Communicates** | When it was released | What changed |
| **Version comparison** | Trivial (date math) | Requires context |
| **Breaking changes** | Don't need special signaling | MAJOR version bump |
| **Coordinated releases** | Natural (same date) | Artificial (same major) |
| **Time context** | Built-in | Requires changelog |
| **Versioning debates** | None | Frequent |

## When We Increment Version Numbers

### Increment Date (YYYY.MM.DD)
- Every new deployment day
- Even if it's just one commit
- Example: `2026.11.05.0` → next day → `2026.11.06.0`
- **The patch number resets to `.0` whenever the date changes** - it is
  never carried over from the previous day.

### Increment Patch (.patch)
- Increments **once per build**, starting from `.0` for the first build of
  the day - regardless of why that build happened
- This includes hotfixes, urgent same-day deployments, and ordinary
  iterative builds (test, fix, rebuild) made while developing - every
  build that gets tagged and shipped consumes the next patch number
- Example: `2026.11.05.0` → another build later that day → `2026.11.05.1`

### Image Tags

Every build pushes three tags for the same image:
- `:<version>` - the CalVer version, for example `:2026.11.05.0`
- `:latest` - the newest build (any date)
- `:<commit sha>` - the git commit the image was built from

The build scripts reject any version that isn't exactly `yyyy.mm.dd.N`.

## Pinning a Version

The homelab compose file in [Install With Docker](/homelab/installation/docker) uses the `latest` tag:

```yaml
backend:
  image: alanjames1987/yewsearch-backend:latest
```

To pin a release (recommended for production), edit the compose file and replace `latest` with the version on both the `backend` and `frontend` images:

```yaml
backend:
  image: alanjames1987/yewsearch-backend:2026.11.05.0
frontend:
  image: alanjames1987/yewsearch-frontend:2026.11.05.0
```

**Why pin to CalVer in production?**
- `:latest` auto-updates on restart (can break unexpectedly)
- CalVer pins to specific, tested release
- You control when to upgrade (test in staging first)

## FAQs

**Q: What if we make multiple breaking changes in one day?**
A: Doesn't matter - they're all in the same release (`2026.11.05.0`). Users upgrade once.

**Q: How do we communicate breaking changes to users?**
A: Changelog, release notes, and migration guides - same as with SemVer, but without artificial version bumps.

**Q: Can we mix CalVer and SemVer?**
A: Not recommended. Pick one versioning strategy and stick with it for consistency.

**Q: What about pre-releases or alpha/beta versions?**
A: Not supported. The build scripts only accept `yyyy.mm.dd.N`, so there are no `-alpha`, `-beta` or `-rc` suffixes. A build that isn't ready for production is a normal patch build that isn't deployed.

**Q: Does the patch number carry over to the next day?**
A: No. It resets to `.0` at the start of every new day, regardless of what
it reached the day before. `2026.11.05.5` is followed by `2026.11.06.0`,
not `2026.11.06.6`.

**Q: I redeployed the same feature five times today while fixing bugs in
it - is that five patch bumps?**
A: Yes. Every build that gets tagged and shipped takes the next patch
number, whether it's a hotfix, a planned release, or a rebuild made while
iterating on something earlier the same day. The number doesn't track
"how many distinct features shipped" - it tracks "how many builds shipped
today."

**Q: Do we need CalVer for every commit?**
A: No - version only builds you release. Every build is also tagged with its commit SHA, which is enough to identify a development build.

## Conclusion

For Yew Search - a self-hosted, full-stack application where frontend and backend are deployed together - CalVer provides:
- **Clarity** over semantic complexity
- **Time context** over version arithmetic
- **Simplicity** over artificial version inflation
- **User-friendly versioning** over developer-centric numbering

The version tells you **when** it was released, and that's what matters most for deployment decisions.

---

**Learn more:** [calver.org](https://calver.org/)
