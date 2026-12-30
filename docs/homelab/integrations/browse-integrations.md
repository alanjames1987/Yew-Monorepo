---
title: Browse Integrations
sidebar_label: Browse Integrations
---

# Browse Integrations

An integration connects Canknowpy to one place where you keep data. Canknowpy syncs from it on a schedule and copies what it finds into your search index. **Browse Integrations** (the page is titled **Integrations**) lists every integration this install supports.

{/* Screenshot: the Browse Integrations page. */}

## Adding an Integration

1. Open **Browse Integrations** in the sidebar.
2. Click **Add Integration** next to the one you want.
3. Optionally, give it a **Name**, such as "Work email" or "Family photos FTP". Leave it blank to use the integration's own name.
4. Fill in the integration's fields, then click **Add Integration**. For integrations that sign in with your account, such as Gmail, Google Calendar, Google Drive, Dropbox, Microsoft Outlook, Microsoft Outlook Calendar and Microsoft Teams, click the **Connect** button instead, such as **Connect to Gmail**. Each integration's page lists its fields.

The new integration appears in [My Integrations](/homelab/integrations/my-integrations), and its first sync starts in the background. You can add the same integration more than once, for example two Gmail accounts or several websites.

Any [embedding config](/homelab/configs/embedding-configs) with [Always Apply](/homelab/configs/embedding-configs#always-apply) turned on is attached to the new integration automatically, so its content is embedded for meaning-based search as it syncs.

Some integrations need setup before you can add them, such as a Google OAuth client for Gmail, Google Calendar and Google Drive, or an API key for Trello. Each integration's page below walks you through it.

## Available Integrations

| Integration | What it indexes | Setup |
|---|---|---|
| [Amazon S3](/homelab/integrations/s3) | Documents and text files in a bucket, on AWS or S3-compatible storage | An access key |
| [Asana](/homelab/integrations/asana) | Tasks and comments in your projects | An Asana personal access token |
| [CalDAV Calendar](/homelab/integrations/caldav) | The events in your calendars, such as iCloud, Fastmail or your own server | Your CalDAV address and an app password |
| [Confluence](/homelab/integrations/confluence) | Pages and blog posts in your spaces | An Atlassian API token |
| [Crawler](/homelab/integrations/crawler) | The pages of a website | Needs the [web crawler add-on](/homelab/add-ons/web-crawler) |
| [Dropbox](/homelab/integrations/dropbox) | Documents and text files in your Dropbox | A Dropbox app you create |
| [FTP Server](/homelab/integrations/ftp) | Documents and text files on an FTP server | The server's address and a login |
| [Forgejo Issues](/homelab/integrations/forgejo-issues) | Issues and comments in your repositories, including on Codeberg | An access token |
| [Gitea Issues](/homelab/integrations/gitea-issues) | Issues and comments in your repositories | An access token |
| [GitHub Issues](/homelab/integrations/github-issues) | Issues and comments in your repositories | A personal access token |
| [GitLab Issues](/homelab/integrations/gitlab-issues) | Issues and comments in your projects | A personal access token |
| [Gmail](/homelab/integrations/gmail) | Your email | A Google Cloud project and OAuth client |
| [Google Calendar](/homelab/integrations/google-calendar) | The events on your primary calendar | A Google Cloud project and OAuth client |
| [Google Drive](/homelab/integrations/google-drive) | Google Docs, Sheets and Slides, documents and text files | A Google Cloud project and OAuth client |
| [IMAP Email](/homelab/integrations/imap) | Your email, such as Fastmail, iCloud Mail or your own mail server | Your IMAP server and an app password |
| [Jellyfin](/homelab/integrations/jellyfin) | The descriptions, cast and subtitles of your movies and shows | A Jellyfin API key |
| [Jira](/homelab/integrations/jira) | Issues and comments in your projects | An Atlassian API token |
| [Mattermost](/homelab/integrations/mattermost) | Messages in your channels, with their replies | A personal access token |
| [Microsoft Outlook](/homelab/integrations/outlook) | Your email in Outlook and Microsoft 365 | An app you register in Microsoft Entra |
| [Microsoft Outlook Calendar](/homelab/integrations/outlook-calendar) | The events on your Outlook and Microsoft 365 calendar | An app you register in Microsoft Entra |
| [Microsoft Teams](/homelab/integrations/microsoft-teams) | Channel conversations and chats | A Microsoft 365 work or school account, and an app you register in Microsoft Entra |
| [Network Share (SMB)](/homelab/integrations/smb) | Documents and text files on a NAS or a Windows share | The server's address, and a login unless guests are allowed |
| [Nextcloud Calendar](/homelab/integrations/nextcloud-calendar) | The events in your calendars | A Nextcloud app password |
| [Nextcloud Notes](/homelab/integrations/nextcloud-notes) | Your notes | A Nextcloud app password |
| [Nextcloud Talk](/homelab/integrations/nextcloud-talk) | Your Talk chat messages | A Nextcloud app password |
| [Notion](/homelab/integrations/notion) | Pages and database entries you share with it | A Notion internal integration |
| [Paperless-ngx](/homelab/integrations/paperless-ngx) | Your documents, including the text of scans | A Paperless-ngx API token |
| [RSS](/homelab/integrations/rss) | Articles in RSS, Atom and JSON feeds | The feeds' addresses |
| [Slack](/homelab/integrations/slack) | Messages in your channels, with their replies | A Slack app you create in your workspace |
| [Trello](/homelab/integrations/trello) | The cards on your boards | A Trello Power-Up, API key and token |
| [Zendesk](/homelab/integrations/zendesk) | Tickets and comments | A Zendesk admin's OAuth client |

The list also shows **Hello World**, a test integration for developers. Don't add it. It doesn't read any real data, and every sync adds new placeholder results, such as "Hello World greeting", to your search.
