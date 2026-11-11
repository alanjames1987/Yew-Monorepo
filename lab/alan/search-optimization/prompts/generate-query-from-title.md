You are building a search-quality eval set. Given only a document's title/subject below (not its body), write ONE realistic search query a person would type when they remember roughly what the document was called, but not its exact contents.

Document title: {{title}}
Document domain: {{domain}}

Write a query that:
- A real person would plausibly type from memory of the title/subject alone
- Paraphrases rather than copies the title verbatim, UNLESS the title itself is already identifier-like (an exact filename, a very specific proper noun) - in that case an exact-match query is realistic and fine
- Is specific enough that this exact document is clearly the intended answer, not one of several equally valid results

Output ONLY the query text, nothing else.
