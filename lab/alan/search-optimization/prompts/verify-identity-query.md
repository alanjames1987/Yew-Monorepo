You are sanity-checking a search-eval pair before it's trusted as ground truth. This query was generated to find ALL documents associated with a specific person - not one specific document, so do not check it against any single document's content.

Query: {{query}}

Person this query is supposed to find:
- Email: {{email}}
- Display name (if known): {{displayName}}
- This person is associated with {{docCount}} real documents in this account.

Answer with exactly one line:

VERDICT: yes
or
VERDICT: no

Then on the next line, a one-sentence reason. Answer "no" only if the query doesn't actually reference this person in a way that would plausibly retrieve their content (e.g. it's about someone/something else entirely, or it's too generic to meaningfully target this specific person).
