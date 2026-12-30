---
title: Permissions
sidebar_label: Permissions
---

import DocVideo from '@site/src/components/DocVideo';

# Permissions

Permissions decide what people can do in Canknowpy and whose things they can see. There are only three ideas to learn:

1. People belong to **organizations**, and to **teams** inside them.
2. **What someone can do is set per person, in each organization.** Everyone starts with the basics; an admin turns on more.
3. **Teams decide whose integrations you see.** An integration is private until its owner shares it with a team, and then everyone on that team can read and search it.

The examples below use one household throughout.

## The Example Household

Alex installed Canknowpy and signed up first, so Alex owns the organization. Sam is Alex's partner, and Jo and Max are their kids.

| Organization | Teams |
| --- | --- |
| Home (owner: Alex) | Main: Alex, Sam, Jo, Max |
| | Parents: Alex, Sam |
| | Kids: Jo, Max |

## Organizations and Teams

An **organization** is the top-level group, like a household or a company. Configs (embedding, summary, agent, rerank and citation) belong to an organization and are shared by everyone in it. A config goes in the organization you're in when you create it. If you're in more than one, you work in one at a time and switch from the sidebar (see [Working in One Organization at a Time](./organizations.md#working-in-one-organization-at-a-time)).

A **team** is a group of people inside an organization. A person can be on many teams and in many organizations. Every organization starts with a **Main** team, and everyone who joins is put on it.

Teams only decide which integrations people see. They don't decide what people can do.

<DocVideo src="/video/teams.mp4" title="Creating a team, adding a member, and sharing an integration with it" />

## What Someone Can Do

Open the organization, choose **Members**, and select the key button next to a person. The switches are in plain words:

| Switch | Lets them |
| --- | --- |
| **Admin** | Do everything in the organization |
| **Use Canknowpy for themselves** | Connect their own integrations, search them and what's shared with their teams, use summaries and agents, and share their integrations with teams. Everyone has this. |
| **API keys and app connections** | Make API keys and connect apps like Claude with OAuth |
| **See and choose configs** | See the organization's configs and pick which ones a search uses |
| **See other people's search history** | See the searches of everyone in the organization |
| **Manage other people's accounts** | Edit everyone's accounts, and manage their API keys, sessions and app connections. Only through the API for now: the web app has no screens for it yet. Nobody can delete someone else's account. |
| **Manage configs** | Create, change and delete the organization's configs, and choose the configs each person searches with |
| **Manage members and teams** | Remove people, put members on teams, and create, rename and delete teams |
| **Invite people** | Make invitation links that bring someone into the organization and onto a team once they accept, and see or revoke anyone's |
| **Change permissions** | Change what other people in the organization can do, within the limits below |

**Use Canknowpy for themselves** is on for everyone and can't be turned off. Everything else starts off.

The organization's **owner** can always do everything, and their switches can't be changed. To change that, transfer the organization to someone else.

The app only shows what someone can use. Without **Manage configs**, the configs pages are hidden. Without **API keys and app connections**, so are API keys and OAuth tokens. Without the admin switches, so are Users, Organizations and Teams.

**Advanced** lists every single permission, if you need something finer. The [Permission Reference](./permission-reference.md) says what each one does.

Turning a switch off keeps a record of who had it, when, and who changed it.

## Who Can Change Permissions

Anyone with **Change permissions** can change other people's switches, with three limits:

1. **Nobody can change their own permissions,** not even an admin. Ask another admin.
2. **You can only give what you have yourself.** If you don't have **Manage configs**, you can't turn it on for someone else. Switches you can't turn on are greyed out.
3. **Only an admin can take admin away.** Without **Admin** yourself, the Admin switch on someone else is locked, on or off.

Turning anything else off is always allowed. If someone already has a switch you don't, saving their other changes leaves it as it is.

## Choosing Someone's Configs

Each person's **Settings** page sets the configs they search with: vector search, rerank, summary, agent and citations. An admin can set them for someone else: open the organization or a team, choose **Members**, and select the settings button next to the person.

People without **See and choose configs** never see a config. Their searches, summaries and agents simply use the ones in their settings, and their Settings page shows those as chosen by an admin. People with it pick their own on the search page, and their choice stands, including choosing none.

Everyone has exactly one set of settings, so someone in several organizations always gets the same configs. An admin can only choose configs from an organization the person is in.

## Inviting People

An invitation is the only way into an organization. After the first account, nobody can sign up on their own unless the server turns on [`ALLOW_SIGNUP`](/homelab/installation/docker#letting-people-sign-up), and even then they only get an organization of their own. On **Users**, click **Invite Someone**, enter their email, pick the team, and copy the link. Canknowpy doesn't send email yet, so send the link yourself.

Opening the link shows their email, where they're joining, and what the owner and admins will be able to see. Someone new signs up first, which gives them an organization of their own; someone with an account logs in with the invited email. Either way they join only when they click **Accept Invitation**: in the organization, on its Main team and on the team you picked. Each link works once and lasts 7 days. See [Inviting Someone](./users.md#inviting-someone).

**Pending Invitations** on **Users** lists the links nobody has used yet, so you can copy one again or revoke it. Revoking stops the link working.

Inviting needs **Invite people** and **Manage members and teams**, since an invitation can only put someone where you could put them yourself. You can't invite someone who's already in the organization: put them on the team instead.

## Sharing Integrations

A new integration is **private**: only the person who connected it can see it. Not even admins see it.

To share one, open the integration and click **Share With a Team** in **Shared With Teams**. Admins can also open a team, choose **Integrations**, and click **Share an Integration**. Only the integration's owner can share it or stop sharing it.

Everyone on the team can then read and search it, and pick it in the search page's integration list. Only its owner can change, sync or delete it.

<DocVideo src="/video/invite-and-share.mp4" title="Inviting someone to a team, sharing an integration with that team, and the new member searching it" />

## Examples

### The Kids' School Accounts Are Shared With the Parents

Jo and Max each connect their school email and share it with **Parents**.

Alex and Sam can now search the kids' school email. They can't see the kids' personal accounts, because those weren't shared. Jo and Max can't see anything of each other's, because nothing was shared with **Kids**.

### Jo Searches Without Seeing the Configs

Alex sets Jo's summary config from Jo's settings. Jo doesn't have **See and choose configs**, so Jo searches and gets summaries, but the configs pages are hidden for Jo and the search page has no config choices.

### Sam Manages the Configs

Alex turns on **Manage configs** for Sam. Sam can now create and change the organization's configs. That gives Sam no access to anyone's integrations.

### Helping Another Family Without Seeing Their Data

Alex sets up Canknowpy for a friend's family, in their own organization, and their parent turns on **Admin** for Alex. Alex can manage its configs, people and teams.

Alex isn't on any team that the family shares integrations with, so none of their email or files ever show up for Alex.

## What Permissions Can't Do

- **Show an integration nobody shared.** Not even to admins.
- **Take something away with a "deny".** A permission only ever adds access. To remove access, turn off the switch, take the person off the team, or stop sharing the integration.

Someone who can **Manage members and teams** can put themselves on any team, and so see anything shared with it. Only give that to people you'd trust with the shared integrations.
