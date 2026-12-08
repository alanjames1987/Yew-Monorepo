---
title: Permissions
sidebar_label: Permissions
---

# Permissions

Permissions decide what each person can do in Yew Search, and whose things they can do it to. There are only four ideas to learn:

1. People belong to **organizations** and **teams**.
2. A **permission** is one action on one kind of thing, like "read integrations".
3. A permission is given **in an organization or on a team**, and only works there.
4. A permission covers **your own things**. Its **`.others`** version also covers other people's.

The examples below use one household throughout.

## The Example Household

Alex installed Yew Search and signed up first. Sam is Alex's partner, and Jo and Max are their kids.

| Organization | Teams |
| --- | --- |
| Home (Alex is the owner) | Parents: Alex, Sam |
| | Kids: Jo, Max |

## Organizations and Teams

An **organization** is the top-level group, like a household or a company. Configs (embedding, summary, agent, rerank and citation) belong to an organization and are shared by everyone in it who is allowed to see them.

A **team** is a smaller group of people inside an organization. Teams don't own anything. They are a way to give permissions to a few people instead of the whole organization.

## The Owner Has Everything

The first person to sign up for an organization becomes its **owner** and gets the `*` permission there. `*` means every permission, including every `.others` permission, so the owner can see and change everything in the organization.

Alex holds `*` in Home. Nobody can take it away or hide anything from Alex in Home.

Everyone else starts with **no permissions**. A new member can log in, see their own profile and sessions, and log out, and nothing more until someone gives them permissions.

## Permissions

A permission's name is the kind of thing, then the action:

| Permission | Lets you |
| --- | --- |
| `userIntegration.readMany` | List your integrations |
| `userIntegration.readOne` | Open one of your integrations |
| `userIntegrationContent.readOne` | Open a synced email, file or page from your integrations |
| `search.results` | Search your content |
| `search.rag` | Get a summary of your search results |
| `embeddingConfig.readMany` | List the organization's embedding configs |
| `apiKey.createOne` | Make an API key for yourself |

Most things have `createOne`, `readMany`, `readOne`, `updateOne` and `deleteOne` permissions. You need `readMany` to see something in a list and `readOne` to open it, so you usually give both.

## Your Things and Other People's

On its own, a permission only covers **your own** things. `userIntegration.readMany` lists the integrations you connected and nobody else's.

Adding `.others` to the name covers **other people's** things too. How far it reaches depends on where it was given:

| Where `.others` is given | Whose things it covers |
| --- | --- |
| On the organization | Everyone in the organization |
| On a team | Only the people on that team |

Things that belong to the organization, like configs, have no `.others` version. If you can read configs in an organization, you can read all of them.

## Examples

### Sam Can Do Everything With Their Own Things

Alex gives Sam these permissions in **Home**:

- `userIntegration.createOne`, `readMany`, `readOne`, `updateOne`, `deleteOne`
- `userIntegrationContent.readMany`, `readOne`
- `search.results`, `search.rag`
- `embeddingConfig.readMany`, `readOne`

Sam can connect a Gmail account, search it, get summaries, and pick an embedding config. Sam sees none of Alex's, Jo's or Max's integrations, and their emails never show up in Sam's searches.

### Sam Can Also Search the Kids' Content

Alex adds these on the **Kids** team:

- `userIntegration.readMany.others`, `userIntegration.readOne.others`
- `userIntegrationContent.readOne.others`
- `search.results.others`

Now Sam's searches include Jo's and Max's content, and Sam can open their integrations. Sam still can't see Alex's, because Alex isn't on the Kids team. Sam can't change or delete the kids' integrations either, since Sam wasn't given `updateOne.others` or `deleteOne.others`.

### Jo Can Search but Can't See the Configs

Alex gives Jo the same permissions Sam has for their own things, but leaves out `embeddingConfig.readMany` and `embeddingConfig.readOne`.

Jo's integrations and searches work as before, but the configs pages are empty. Be careful with this: search needs `embeddingConfig.readOne` to use an embedding config. Without it, searches can't use one.

### Max Has Nothing Yet

Max joined Home, and nobody has given Max any permissions. Max can log in and see their own profile and sessions, and that's all. The Integrations and Search pages are empty, and anything else Max tries is refused.

## Giving Permissions

You can give someone a permission only if **you hold it yourself, in the same place or a wider one**:

- **You must hold the exact permission.** Holding `userIntegration.readMany` doesn't let you give `userIntegration.readMany.others`, because that would let them see more than you can.
- **You can give it where you hold it, or more narrowly.** If you hold it in the organization, you can give it in the organization or on any of its teams. If you only hold it on a team, you can only give it on that team.
- **`*` holders can give anything**, because `*` includes every permission. That includes `*` itself, which makes someone an equal of the owner.

Following the example:

| Who | Tries to give | Allowed? | Why |
| --- | --- | --- | --- |
| Alex | Anything, anywhere in Home | Yes | Alex holds `*` in Home |
| Sam | `search.results` to Jo, in Home | Yes | Sam holds it in Home |
| Sam | `search.results.others` to Jo, on Kids | Yes | Sam holds it on Kids |
| Sam | `search.results.others` to Jo, in Home | No | Sam only holds it on Kids, which is narrower than Home |
| Sam | `userIntegration.deleteOne.others` to Jo, on Kids | No | Sam doesn't hold it |
| Jo | `search.results` to Max, in Home | No | Jo doesn't hold it |

Nobody can end up with more than the person who gave it to them. Everything traces back to the owner's `*`.

## What Permissions Can't Do

- **Hide one person's things from the owner.** The owner always has `*`.
- **Share a single integration.** `.others` covers all of a person's integrations, not one of them.
- **Take something away with a "deny".** A permission only ever adds access. To remove access, remove the permission.

:::note
For now, only people who hold `*` can give permissions, and nothing stops them giving more than they hold. The rules above are where this is heading.

To give someone permissions, open **Organizations** (or **Teams**), pick one, open **Members**, and click the shield next to the person. Click a cell to cycle it through nothing, their own, and their own plus others'. The panel on the right shows whose things they would reach before you save.
:::
