# User Integration

The user-integration is a join table between the user and an integration. This field should hold more than just the foreign keys, it should also hold the auth data. Each user-integration record is different from each other because the means of auth can be different. For example, an sFTP/FTP server will have different credintials than a Gmail auth, but the user-integration record needs to be flexible enough to hold all types we throw at it and it should get it's structure from the integration.

We also need to consider that we might need to migrate this data as auth changes. As with all of this we should consider what Home Assistant and N8N have done. Here is also a plan so far, but this plan does not have to be final.

```
| Field                  | Type            | Description                                                                              |
| ---------------------- | --------------- | ---------------------------------------------------------------------------------------- |
| **id**                 | UUID / ObjectId | Unique record identifier                                                                 |
| **user_id**            | UUID / string   | References the user who owns this integration                                            |
| **integration_id**     | string          | Identifier for which integration this is (e.g. `"ftp"`, `"gmail"`)                       |
| **integration_domain** | string          | File path or registry key for the integration implementation                             |
| **credentials**        | JSON / Object   | Auth details like access tokens, refresh tokens, API keys, passwords (encrypted at rest) |
| **config**             | JSON / Object   | User-provided configuration options (URLs, intervals, filters, etc.)                     |
| **meta**               | JSON / Object   | Metadata such as creation/update times, token expiry, or system info                     |
| **status**             | enum            | Current connection state — e.g. `active`, `error`, `revoked`                             |
| **created_at**         | timestamp       | When this integration was created                                                        |
| **updated_at**         | timestamp       | When it was last updated                                                                 |

{
  "userId": "user_123",
  "integrationId": "ftp",
  "integrationDomain": "integrations/ftp",
  "credentials": {
    "accessToken": "xoxb-abc...",
    "refreshToken": "xyz..."
  },
  "config": {
    "channel": "#engineering",
    "pollInterval": 300
  },
  "meta": {
    "createdAt": "2025-10-10T10:00:00Z",
    "expiresAt": "2025-10-11T10:00:00Z"
  },
  "status": "active"
}
```
