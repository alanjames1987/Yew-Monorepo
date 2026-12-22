---
title: Nextcloud Calendar
sidebar_label: Nextcloud Calendar
---

# Nextcloud Calendar

Indexes the events in your Nextcloud calendars. In Yew Search it's called **Nextcloud Calendar - Password**, because you sign in with a Nextcloud app password.

**Objective:** make your Nextcloud events searchable in Yew Search.

**Done when:** your events show up in search results.

## Before You Start

You need a Nextcloud server that Yew Search can reach, and your Nextcloud login name. Yew Search reads calendars the same way phone and desktop calendar apps do (CalDAV), so it works without the Calendar app too.

## 1. Create an App Password

1. In Nextcloud, open **Settings > Security**.
2. Under **Devices & sessions**, enter an app name such as "Yew Search" and click **Create new app password**.
3. Copy the password Nextcloud shows. It isn't shown again.

Use an app password, not your normal one. Your normal password won't work if you use two-factor sign-in, and an app password can be revoked on its own from the same **Devices & sessions** list. If you already made one for another Nextcloud integration, you can reuse it.

## 2. Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Nextcloud Calendar - Password**.
2. Optionally, enter a **Name**.
3. Enter the **Nextcloud Server URL**, the address you open Nextcloud at, such as `https://nextcloud.example.com`.
4. Enter your **Username** and paste the **App Password**.
5. Optionally, list **Calendars** by name, separated by commas. Leave it empty for every calendar you can see, including ones shared with you and the birthdays calendar Nextcloud makes from your contacts.
6. Click **Add Integration**.

## What It Indexes

- Every event's title, time, location and description.
- The organizer and the attendees, by name and email address.
- A repeating event once, at its first occurrence, marked as repeating.
- Task lists and to-dos aren't indexed.

Clicking a result opens that day in Nextcloud Calendar.

Each sync reads only events that changed. Events you delete, and calendars you delete, unsubscribe from or take off the list, are removed on the next sync.

Everyone you share this integration with can find every event it indexed.

## Troubleshooting

**The sync fails with "Nextcloud has no calendar".** A name in **Calendars** doesn't match one of your calendars. Check its spelling in Nextcloud Calendar.

**The integration shows ⚠ Needs re-auth.** The app password was revoked. Create a new one and update the integration's settings.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
