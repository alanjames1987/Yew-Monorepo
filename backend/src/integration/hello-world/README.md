# Hello World Integration

For testing only: it indexes no real data. Adding it checks that the
scheduler, the task worker and result ingest are running end to end. The
manifest's `notice` says so in the UI, and `display: "internal"` opens its
results in Canknowpy's own panel.

## Task Flow

```
start -> goodbye
```

- **start** emits a `Hello World greeting` output whose body comes from the
  `hello-world-npm` package, and queues `goodbye` with that sentence.
- **goodbye** emits a `Goodbye message` output with the sentence.
- **helloworld** does the same as `start`. Nothing queues it.

## Identity

The external ids are `hello-<timestamp>` and `goodbye-<timestamp>`
(`Date.now()`), so every sync adds two new rows; nothing is ever updated or
deleted. The timestamp is the time the task ran.

## Credentials

The form asks for a username, email, website and API key. Any values work:
the integration doesn't read them, and `validateAuthentication()` always
returns true.

## Notes

The constructor's parameters are named `(credentials, contentExists,
credentialService, logger, contentStateReader, manifest)`, but the loader
passes `userIntegrationId` fourth. They're forwarded to `super()` in the same
positions, so `BaseIntegration` still gets the right id, logger and content
reader, but the manifest and `knownExternalIdsReader` are dropped. Don't copy
this signature into a new integration; use the one in `_base/README.md`.

`test/test.ts` is a placeholder and isn't a `*.spec.ts`, so the backend suite
doesn't run it.
