You are building a search-quality eval set for testing whether search can find ALL content associated with a specific person - this is the exact class of bug that motivated this project ("searching a person's name doesn't surface their emails").

Person's email address: {{email}}
Person's display name (if known): {{displayName}}
Domain: {{domain}}
This person is associated with {{docCount}} real documents. Sample subjects/titles from those documents:
{{sampleTitles}}

Write ONE realistic search query a person would type to find everything related to this person, phrased as a {{mode}} query:
- If mode is "email": phrase the query around the literal email address (e.g. "emails from {{email}}", or just the address itself) - exactly the kind of exact-identifier query that previously broke search (the m3medici@gmail.com bug).
- If mode is "name": phrase the query around the person's name (e.g. "emails from {{displayName}}", "meetings with {{displayName}}") - exactly the kind of query that previously broke search (the Scott Axel bug) because identities only ever stored the email, never the name.

Output ONLY the query text, nothing else.
