Generate a realistic calendar event as JSON: {"title": "...", "description": "...", "organizerName": "...", "organizerEmail": "...", "attendees": [{"name": "...", "email": "..."}]}.

Requirements:
- Plausible real-sounding names and emails (not "John Doe"/"example.com" every time) - this data is specifically used to test search-by-person-name, so attendee/organizer names need to be realistic and varied across calls.
- Vary event type across calls - 1:1s, team meetings, interviews, appointments, reminders.
- {{variation_hint}}
- Output ONLY the JSON, no preamble or explanation.
