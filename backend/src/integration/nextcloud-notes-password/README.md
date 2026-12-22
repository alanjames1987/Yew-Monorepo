# Nextcloud Notes - Password Integration

Indexes the notes in the Nextcloud Notes app through its API v1, signing in
with a login name and an app password. A Login Flow v2 version would be a
separate integration.

```
start -> readNotes (25 ids per task)
```

- **start** lists every note with `?exclude=content`, queues those whose
  `etag` changed, and removes saved notes that are no longer listed. A 404
  means the Notes app isn't installed.
- **readNotes** reads each note. One that answers 404 was deleted since.

The id is `nextcloud-notes:<noteId>`, and results open
`/index.php/apps/notes/note/<id>`.

## Tests

`test/test.spec.ts` runs syncs against a fake Notes API. The sync was also run
against a real Nextcloud 35.0.4 with Notes 6.1.2: new, edited and deleted
notes, and a wrong app password (401).
