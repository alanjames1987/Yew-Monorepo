---
title: Users
sidebar_label: Users
---

# Users

**Users** lists everyone in the organization you're in. People join by accepting an invitation: there's no way to create an account for someone else.

{/* Screenshot: the Users page. */}

## Inviting Someone

An invitation is a link. Whoever opens it signs up if they're new, or logs in if they already have an account, and then chooses to join. Nobody is added to an organization without saying yes.

1. Click **Invite Someone**.
2. Enter their **Email**, and pick the **Team**. They join the organization you're in.
3. Click **Create Invitation** and copy the link.

Canknowpy doesn't send email yet, so send the link yourself. Holding the link is what proves it's them, so send it somewhere only they will see it. Each link works once and stops working after 7 days.

Opening the link shows who invited them, the organization and team, when the link expires, and what the organization's owner and admins will be able to see: the searches and answers they make there, and the integrations they connect there. Nothing from their other organizations.

- **New to this server:** they choose a name and password, and name an organization of their own (it starts as **Personal**). Their email is the one you invited. Then they click **Accept Invitation**.
- **Already have an account:** they click **Log In to Accept**, log in with the invited email, and click **Accept Invitation**. Logged in with a different email, the page says so and offers to log in as the invited one.

Accepting puts them in the organization, its Main team and the team you picked. They can also click **Decline**, which uses the link up.

You can't invite someone who's already in the organization. Put them on the team from the team's **Members** tab instead.

**Pending Invitations** lists the links nobody has used yet. You can copy a link again, or revoke it so it stops working.

See [Inviting People](./permissions.md#inviting-people) for the permissions inviting needs.

## Editing a User

The **Edit** button only appears on your own row, and changes your name. The name can't be empty.

There's no way to edit other people's accounts in the web app yet. The **Manage other people's accounts** [permission](./permissions.md) only works through the API for now.

Nobody can delete someone else's account, since every account owns an organization of its own. To take someone out of yours, remove them on the organization's **Members** tab. Their account and their own organization stay.

You can't delete your own account while you own an organization, and every account owns at least one. Deleting accounts comes with deleting organizations, which isn't built yet.
