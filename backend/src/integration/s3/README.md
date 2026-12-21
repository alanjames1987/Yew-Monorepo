# Amazon S3 Integration

Indexes the documents and text files in an S3 bucket, on AWS or any
S3-compatible service. Marked `"edition": "enterprise"`.

Walking folders, downloading, reading text and removing deleted files are
`FileServerIntegration`'s job (`_base/file-server.ts`), shared with FTP and
SMB. `src/s3-client.ts` lists and downloads.

## S3

- Requests are signed with SigV4 by `aws4fetch`, and listings
  (`ListObjectsV2`, with `delimiter=/`) parsed with `fast-xml-parser`.
- A slash in a key is a folder. The empty object some tools make for a folder
  (`reports/`) is skipped.
- On AWS without a region, `HEAD https://s3.amazonaws.com/<bucket>` returns
  `x-amz-bucket-region`, even when refused. Buckets are addressed as
  `<bucket>.s3.<region>.amazonaws.com`, or path-style when the name has a dot.
- With an endpoint, the bucket goes in the path, which every compatible service
  supports.
- A refused key, a missing bucket or an unreachable server throws
  `FileServerUnavailableError`, which fails the sync.

## Tests

`test/test.spec.ts` covers signing, region discovery, paging and addressing.
The integration was also run against SeaweedFS: nested folders, Unicode and
spaces in keys, a PDF, a file over the size limit, edits, deletions, a
starting folder, a key limited to one bucket, a wrong key and a server that's
down.
