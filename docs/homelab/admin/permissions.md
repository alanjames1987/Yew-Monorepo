---
title: Permissions
sidebar_label: Permissions
---

# Permissions

Permissions decide what people can do in Yew Search and whose things they can see. They work like teams and repositories on GitHub. There are only three ideas to learn:

1. People belong to **organizations**, and to **teams** inside them.
2. **Teams have permissions.** Everyone on a team can do what the team can do.
3. **Integrations are private until their owner shares them with a team.**

The examples below use one household throughout.

## The Example Household

Alex installed Yew Search and signed up first. Sam is Alex's partner, and Jo and Max are their kids.

| Organization | Teams |
| --- | --- |
| Home | Admins: Alex |
| | Main: Alex, Sam, Jo, Max |
| | Parents: Alex, Sam |
| | Kids: Jo, Max |

## Organizations and Teams

An **organization** is the top-level group, like a household or a company. Configs (embedding, summary, agent, rerank and citation) belong to an organization and are shared by everyone in it.

A **team** is a group of people inside an organization. A person can be on many teams and in many organizations.

Every organization starts with two teams:

| Team | Who's on it | What it can do |
| --- | --- | --- |
| **Admins** | The person who created the organization | Everything (`*`) |
| **Main** | Everyone who joins | Use Yew Search for themselves |

There must always be someone on a team that can do everything. Yew Search refuses any change that would leave nobody.

## Team Permissions

Open a team and choose **Permissions**. The switches are in plain words:

| Switch | Lets everyone on the team |
| --- | --- |
| **Admin** | Do everything in the organization |
| **Use Yew Search for themselves** | Connect their own integrations, search them, use summaries and agents, and make API keys |
| **See integrations shared with this team** | Read and search integrations that teammates share with the team |
| **Manage integrations shared with this team** | Change, sync and delete integrations shared with the team |
| **See teammates' search history** | See the searches of people on the team |
| **Manage teammates' accounts** | Edit teammates' accounts, API keys and sessions |
| **See and choose configs** | See the organization's configs and pick which ones a search uses |
| **Manage configs** | Create, change and delete the organization's configs, and set each team's configs |
| **Manage members and teams** | Add and remove people, and create, rename and delete teams |
| **Change team permissions** | Change what any team can do, including its own |

**Advanced** lists every single permission, if you need something finer. Someone on several teams can do what any of their teams can do.

## Team Configs

Open a team and choose **Configs** to pick what the team searches with: vector search, rerank, summary, agent and citations.

People on the team without **See and choose configs** never see a config. Their searches, summaries and agents simply use the team's. People with it pick their own on the search page, and their choice stands, including choosing none.

If someone is on several teams, a team other than Main wins, then teams in alphabetical order.

## Sharing Integrations

A new integration is **private**: only the person who connected it can see it. Not even admins see it.

To share one, open the integration and click **Share With a Team** in **Shared With Teams**, or open a team, choose **Integrations**, and click **Share an Integration**. Only the integration's owner can share it or stop sharing it.

What the team can do with a shared integration is set by the team's permissions. For example, a team with **See integrations shared with this team** can search it, and one without that switch can't.

## Examples

### The Kids' School Accounts Are Shared With the Parents

Jo and Max each connect their school email and share it with **Parents**. Alex turns on **See integrations shared with this team** for **Parents**.

Alex and Sam can now search the kids' school email. They can't see the kids' personal accounts, because those weren't shared. Jo and Max can't see anything of each other's, because nothing was shared with **Kids**.

### Jo Searches Without Seeing the Configs

Alex sets **Kids** to use the household's summary config, and turns off **See and choose configs** for **Kids**. Jo searches and gets summaries, but the configs pages are empty for Jo and the search page has no config choices.

### Sam Manages the Configs

Alex turns on **Manage configs** for **Parents**. Sam can now create and change the organization's configs. That gives Sam no access to anyone's integrations.

### Helping Another Family Without Seeing Their Data

Alex sets up Yew Search for a friend's family, in their own organization. Alex is on its **Admins** team, so Alex can manage its configs, people and teams.

Alex isn't on any team that the family shares integrations with, so none of their email or files ever show up for Alex.

## What Permissions Can't Do

- **Show an integration nobody shared.** Not even to admins.
- **Take something away with a "deny".** A permission only ever adds access. To remove access, turn off the switch, take the person off the team, or stop sharing the integration.

Owning an organization gives no permissions of its own. Only teams do.
