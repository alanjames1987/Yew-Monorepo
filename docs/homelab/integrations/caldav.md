---
title: CalDAV Calendar
sidebar_label: CalDAV Calendar
---

# CalDAV Calendar

Indexes the events in any calendar you can reach over CalDAV, such as iCloud, Fastmail, Mailbox.org, or your own server (Radicale, Baïkal, SOGo). You sign in with an app password.

**Objective:** make the events in your CalDAV calendars searchable in Canknowpy.

**Done when:** the integration shows **✓ Active** in [My Integrations](/homelab/integrations/my-integrations) and your events show up in search.

Canknowpy only reads your calendars. It never adds, changes or deletes anything.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.canknowpy.com](https://answers.canknowpy.com).
:::

## Before You Start

Find your provider's CalDAV address. Some common ones:

| Provider | CalDAV address |
| --- | --- |
| iCloud | `https://caldav.icloud.com` |
| Fastmail | `https://caldav.fastmail.com` |
| Your own server | The address you open it at, such as `https://radicale.example.home` |

Canknowpy finds your calendars from that address the standard way, the same as phone and desktop calendar apps, so you don't need the full path to each calendar.

For Google Calendar, Microsoft Outlook and Nextcloud, use the [Google Calendar](/homelab/integrations/google-calendar), [Microsoft Outlook Calendar](/homelab/integrations/outlook-calendar) and [Nextcloud Calendar](/homelab/integrations/nextcloud-calendar) integrations. Google's CalDAV needs a Google sign-in rather than a password, and Microsoft 365 has no CalDAV.

## 1. Create an App Password

Most providers don't let calendar apps sign in with your normal password, especially with two-factor sign-in. Create an app password in your provider's security settings, such as **Sign-In and Security > App-Specific Passwords** in your Apple Account. On your own server, use the login you'd give a calendar app.

## 2. Add the Integration

1. In Canknowpy, open **Browse Integrations** and click **Add Integration** next to **CalDAV Calendar**.
2. Optionally, enter a **Name**.
3. Enter the **CalDAV Server URL**, such as `https://caldav.icloud.com`.
4. Enter your **Username**, usually your email address or login name, and paste the **App Password**.
5. Optionally, list **Calendars** by name, separated by commas. Leave it empty for every calendar you can see.
6. Optionally, enter a **Calendar Web Address**, such as `https://www.icloud.com/calendar`, for results to open.
7. Click **Add Integration**.

## What It Indexes

- Every event's title, time, location and description.
- The organizer and the attendees, by name and email address.
- A repeating event once, at its first occurrence, marked as repeating.
- Task lists and to-dos aren't indexed.

Clicking a result opens your **Calendar Web Address**, or the CalDAV server without one: CalDAV has no standard link to a single event.

Each sync reads only events that changed. Events you delete, and calendars you delete or take off the list, are removed on the next sync.

Everyone you share this integration with can find every event it indexed.

## Troubleshooting

**The sync fails with "doesn't say where your calendars are".** The address isn't a CalDAV server, or the server doesn't support finding calendars from it. Check the address in your provider's help, or use the address of your calendars' collection, such as `https://dav.example.com/calendars/you/`.

**The sync fails with "CalDAV has no calendar".** A name in **Calendars** doesn't match one of your calendars. Check its spelling.

**The sync fails to sign in.** Check the username and the app password. Many providers reject your normal password.

**Still stuck?** Ask at [answers.canknowpy.com](https://answers.canknowpy.com). It searches these docs with Canknowpy and writes an answer with links to the pages it used.
