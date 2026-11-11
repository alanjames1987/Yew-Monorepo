You are sanity-checking a search-eval pair before it's trusted as ground truth. A query was generated from a specific document - check whether the query genuinely, unambiguously points to that document, not just something topically similar.

Query: {{query}}

Document the query was generated from:
- Title: {{title}}
- Body excerpt: {{bodyExcerpt}}

Answer with exactly one line:

VERDICT: yes
or
VERDICT: no

Then on the next line, a one-sentence reason - specifically call out if the query is too generic (would plausibly match many other documents) or too specific/copied verbatim from the title in a way that makes it a trivial test.
