---
title: Organizations
sidebar_label: Organizations
---

# Organizations

**Organizations** lists the organizations you can see. An organization is the top-level group, like a household or a company. Everyone in it shares its configs, and its teams decide whose integrations people see. [Permissions](./permissions.md) explains how it all fits together.

## Working in One Organization at a Time

Everything you see and do happens in one organization at a time: your integrations, searches and search history, configs, settings, API keys and teams all belong to the organization you're in. Nothing from another organization shows up, even one you're also a member of.

If you're in more than one, the menu at the top of the sidebar shows the one you're in and switches to another. Each browser tab keeps its own, so two tabs can be in two organizations. A link someone shares opens in the organization it was made in, if you're a member.

Connecting an integration puts it in the organization you're in, and you can only share it with that organization's teams. An API key works in the organization it was made in, and an app connected over MCP works in the organization you picked when you allowed it. To use one in another organization, make a key or connect the app again there.

The organization made during [first-time setup](/homelab/installation/first-time-setup) has a **Default** badge. People you [invite](./users.md#inviting-someone) join the organization you're in once they accept.

Every account owns at least one organization. Signing up always makes one, and someone who signs up from an invitation names their own (it starts as **Personal**) before accepting. That way nobody is ever left in no organization.

{/* Screenshot: the Organizations page. */}

## Creating an Organization

1. Click **New Organization**.
2. Enter a **Name** and click **Create**.

Canknowpy creates the organization and its Main team, with you on both. You own it, so you can do everything in it.

## Renaming an Organization

Click the pencil icon next to it, change the name, and save. Renaming changes nothing else.

Organizations can't be deleted yet.

## Inside an Organization

Click an organization to open it. It has two tabs.

**Teams** lists its teams. You can create, rename and delete them here, the same as on [Teams](./teams.md).

**Members** lists the people in it:

- **Invite Someone** makes an [invitation](./users.md#inviting-someone) link. That's the only way in, for new and existing accounts alike: nobody is added without accepting. Accepting puts them on the Main team too.
- The key button sets what they can do. See [What Someone Can Do](./permissions.md#what-someone-can-do).
- The settings button chooses the configs they search with. See [Choosing Someone's Configs](./permissions.md#choosing-someones-configs).
- The remove button takes them out of the organization and all its teams. Their account isn't deleted.

## Transferring an Organization

The owner can always do everything, and their permissions can't be changed. Handing the organization to someone else is only possible through the API for now, with `POST /v1/organization/{id}/transfer`. Only the owner can do it, and the new owner must already be a member. You can't hand over the only organization you own: create another one first.
