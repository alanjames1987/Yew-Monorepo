---
title: "Announcing Yew Search"
publishDate: 2026-11-28
---

I am excited and anxious to announce Yew Search.

Anxious because I've wanted this product for the last 10 years, and this is the first time I'm showing it. Excited because it works reall well.

Yew Search is a self-hosted, privacy-focused knowledge base and search engine for all of your data. It indexes your email, calendars, media, files, and websites, and makes all of that searchable in one place, on hardware you own.

In short, it's your personal Google.

## What We Are Solving

In 2016 I was a CTO and had data everywhere.

I had multiple email accounts, a Trello board for one team, a Jira board for another, Confluence, escalations in Zendesk and Intercom, Datadog alerts, PDF contracts, and Slack with 20 channels.

When I looked for a conversation about feature X, or the background of decision Y, I had to check around 30 different sources.

Ten years later the sources have changed. The problem hasn't.

In 2026 I'm an "uncle", and my niece spends Fridays at our house. We have a NAS full of kids movies and shows. She will ask us to play "that Bluey with the leaf bug." She knows every episode of Bluey but we don't. If you have a young child in your life you know exactly how the next 10 minutes of Googling go.

The problem isn't that you have too much data. It's that your data lives in too many places, vague questions don't turn up answers, and the search inside each of those places doesn't work.

## What You've Already Tried

If you're like me you've tried a lot of different solutions and asked yourself:

> Q: What do most people do? <br />
> A: Organize.

So you label your emails. You file your documents. You make rules like business over email and family over text.

At first this works. But over time problems appear.

A message goes to the wrong folder. You forget which label you used. You remember what a conversation was about, but not the words in it, so search can't find it.

So you put in more effort.

EX: Tonight a friend told me he couldn't find anything in Gmail anymore, so he forwards important emails back to himself so he can look at his sent folder instead.

On top your processes you try to remember where everything live, which app, which account, when, who.

Nobody can process all the digital noise of modern life, and you shouldn't have to.

This is not a discipline problem or a problem with your brain or organization. It is a system design problem that was forced on you.

Every one of these solutions takes effort, every day, forever. None of them is a system that does the work for you.

Some products do try. [Onyx](https://onyx.app/) is a genuinely great one, and if you want search across your company's workplace tools, it's an excellent choice. But it's built for businesses, not for your life.

## So I Built the System

Yew Search connects to your sources and indexes them together. Today that's Gmail, Google Calendar, Jellyfin, FTP servers and websites, with many more to come. Espessially for homelab users.

It's semantic first. It understands what your data means, so you can ask for what you remember instead of guessing the exact words someone used.

Here is the leaf bug problem:

![that Bluey with the leaf bug](./1795936421648-announcing-yew-search-bluey.png)

My niece's description. The exact episode. Found in the subtitles on our own NAS.

**Note: for anyone shouting "it's Slide"!, well, that is another option, but that episode is not entirely focused on the leaf bug. "The Weekend" is. Fight me your Bluey knowledge!**

## Your Data, Your Hardware, Your Choice of AI

> Q: Where does your data live? <br />
> A: On your hardware.

Yew Search can run entirely on your own hardware. Nothing depends on a third-party service except the sources you connect it to.

No feature in Yew Search depends on AI.

If you want AI, you choose it.
- Vector search with any embedding model
- Summaries of your results,
- Cross-encoder rerankers for sharper ranking,
- Models for citations
- An agent that runs its own searches until it finds the answer.

Use any provider you like, or run local models with [Ollama](https://ollama.com/) so even the AI stays on your machine.

Your data is yours. It should never depend on someone else's server keeping it private.

## Free for Individuals, Fair Code for Everyone

Yew Search is [fair code](https://faircode.io/). You can download it, read it, modify it and run it. If you're an individual, it behaves exactly like open source. What you can't do is host it for other people and sell it as a service.

That means Yew Search is not open source by the [OSI definition](https://opensource.org/osd). I'd rather say that plainly now than have you find out later.

I think this is the best way to balance individual freedome to use the software while protecting the Yew Search code from being monitized from under us.

If you want the details on where we stand, read the [license](/licensing) and the [principles](/principles).

## Finally

Over the next few weeks I'll be writing about what makes Yew Search different and why I think it can surpass the competition, how Yew Search's indexers and hybrid search work under the hood, and how you can use Yew Search to make managing your digital life better.

For now, try it. The [installation instructions](https://docs.yewsearch.com/homelab/installation/docker) are [here](https://docs.yewsearch.com/homelab/installation/docker).

If you want to know where Yew Search is going and why, check out the [roadmap](https://docs.yewsearch.com/dev/roadmap/), the [license](/licensing) and the [our principles](/principles).

I built Yew Search because I was tired of hunting for my own data. I hope it means you never have to again.

Please send me any feedback you have at [alanjames1987@gmail.com](mailto:alanjames1987@gmail.com).
