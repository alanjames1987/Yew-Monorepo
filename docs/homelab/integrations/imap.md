---
title: IMAP Email
sidebar_label: IMAP Email
---

# IMAP Email

Indexes the email in any mailbox you can reach over IMAP, such as Fastmail, iCloud Mail, Yahoo Mail, Zoho Mail, Gmail, or your own mail server (Dovecot, Mailcow, Stalwart). You sign in with an app password.

**Objective:** make the email in an IMAP mailbox searchable in Canknowpy.

**Done when:** the integration shows **✓ Active** in [My Integrations](/homelab/integrations/my-integrations) and your email shows up in search.

Canknowpy only reads your mail. It opens folders read-only, so it never sends, moves, flags or deletes anything, and it doesn't even mark messages as read.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.canknowpy.com](https://answers.canknowpy.com).
:::

## Before You Start

Find your provider's IMAP server. Some common ones:

| Provider | IMAP server |
| --- | --- |
| Fastmail | `imap.fastmail.com` |
| iCloud Mail | `imap.mail.me.com` |
| Yahoo Mail | `imap.mail.yahoo.com` |
| Zoho Mail | `imap.zoho.com` |
| Gmail | `imap.gmail.com` |

For Gmail and Microsoft Outlook, the [Gmail](/homelab/integrations/gmail) and [Microsoft Outlook](/homelab/integrations/outlook) integrations are usually a better fit. Outlook.com and Microsoft 365 don't accept app passwords over IMAP. Proton Mail isn't supported yet: it only offers IMAP through Proton Bridge.

## 1. Create an App Password

Most providers don't let mail apps sign in with your normal password, especially with two-factor sign-in. Create an app password in your provider's security settings instead, such as **Settings > Privacy & Security > Integrations** in Fastmail, or **Sign-In and Security > App-Specific Passwords** in your Apple Account. Gmail only offers app passwords once 2-Step Verification is on.

Copy the password. It's usually shown only once.

## 2. Add the Integration

1. In Canknowpy, open **Browse Integrations** and click **Add Integration** next to **IMAP Email**.
2. Optionally, enter a **Name**.
3. Enter the **IMAP Server**, such as `imap.fastmail.com`.
4. Leave **Port** empty for 993, which uses TLS. Any other port, such as 143, uses STARTTLS. The server's certificate must be valid.
5. Enter your **Username**, usually your full email address, and paste the **App Password**.
6. Optionally, list **Folders** by name, separated by commas, such as `INBOX, Archive`.
7. Optionally, enter a **Webmail Address**, such as `https://app.fastmail.com`, for results to open.
8. Click **Add Integration**.

## What It Indexes

- Every message in every folder, with its subject, text, sender and recipients. Trash, Junk and Drafts are skipped, found by the flags the server gives them rather than by name.
- On Gmail, only **All Mail**, because Gmail's other folders are labels on the same messages.
- The names of attachments. Their contents aren't read.
- For very large messages, the first 2 MB, which holds the text.

Clicking a result opens your **Webmail Address**. Without one, the result is an `imap://` address, which some mail apps can open.

Each sync reads only new messages. Messages you delete are removed on the next sync, and a message you move is found in its new folder. A renamed folder is read again under its new name.

Everyone you share this integration with can find every message it indexed.

## Troubleshooting

**The sync fails to sign in.** Check the server, the username and the app password. Many providers reject your normal password over IMAP, and some ask you to turn IMAP on first in their settings.

**The sync fails with "The mailbox has no folder".** A name in **Folders** doesn't match one of your folders. Subfolders are written with your server's separator, such as `Work/Projects` or `INBOX.Work`.

**A self-hosted server's certificate isn't accepted.** Canknowpy needs a valid certificate. Use one from Let's Encrypt, or reach the server through a reverse proxy that has one.

**Still stuck?** Ask at [answers.canknowpy.com](https://answers.canknowpy.com). It searches these docs with Canknowpy and writes an answer with links to the pages it used.
