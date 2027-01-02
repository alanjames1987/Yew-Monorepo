---
title: OAuth Tokens
sidebar_label: OAuth Tokens
---

# OAuth Tokens

**OAuth Tokens** lists the apps you've allowed to access your Canknowpy data by signing in through Canknowpy, instead of using an [API key](/homelab/account/api-keys). An app that connects this way asks you to approve it on an **Allow access?** page first.

Each entry shows the app's name, the access it was granted and when. Click **Revoke**, then **Revoke Access**, to cut off an app's access immediately.

AI tools find the sign-in pages from `OAUTH_REDIRECT_BASE_URL` (or `BACKEND_URL` if that's empty), so it must be an address the AI tool can reach. A tool running in the cloud, such as Claude's connectors, needs your backend behind HTTPS on a public address; see [Reaching Canknowpy From Another Machine](/homelab/installation/docker#reaching-canknowpy-from-another-machine). If your backend isn't reachable that way, connect with an [API key](/homelab/account/api-keys) instead.
