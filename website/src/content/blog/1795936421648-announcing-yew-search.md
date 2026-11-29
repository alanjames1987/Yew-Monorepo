---
title: "Announcing Yew Search"
publishDate: 2026-11-28
---

I am excited and anxious to announce Yew Search.

Anxious because I've wanted this product to exist for the last 10 years, and this is the first time I'm showing it to anyone. Excited because it works.

Yew Search is a self-hosted, privacy-focused knowledge base and search engine for all of your data. It indexes your email, your calendar, your media, your files and the websites you care about, and makes all of it searchable from one place, on hardware you own.

In short, it's your personal Google.

## What We Are Solving

In 2016 I was a CTO. I had multiple email accounts, a Trello board for one team, a Jira board for another, Confluence, escalations in Zendesk and Intercom, Datadog alerts, PDF contracts, and Slack with 20 channels.

When I needed a conversation about feature X, or the context behind decision Y, I checked around 30 different places.

Ten years later the sources have changed. The problem hasn't.

Today I'm an "uncle", and my niece spends Fridays at our house. We have a NAS full of kids' movies and shows, and she'll ask us to play "that Bluey with the leaf bug." She knows every episode of Bluey. We don't. If you have a young child in your life, you know exactly how the next 10 minutes of Googling go.

The problem isn't that you have too much data. It's that your data lives in too many places, vague questions don't turn up answers, and the search inside each of those places doesn't work.

## What You've Already Tried

If you're like me, you've tried to fix this yourself.

> Q: What do most people do? <br />
> A: Organize.

So you label your emails. You file your documents. You make rules: business only over email, family only over text.

At first this works. But over time you notice the cracks.

A message lands in the wrong folder. You forget which label you used. You remember what a conversation was about, but not the words in it, so the search box can't find it.

So you try harder. Tonight a friend told me he can't find anything in Gmail anymore, so he forwards important emails back to himself and looks through his sent folder instead.

And underneath all of it, you try to remember everything: which app, which account, roughly when. Nobody can process all the digital noise of modern life, and you shouldn't have to.

This is not a discipline problem or a problem with your brain or organization. It is a system design problem that was forced on you.

Every one of these solutions is a habit you have to enforce, every day, forever. None of them is a system that does the work for you.

Some products do try. Onyx is a genuinely great one, and if you want search across your company's workplace tools, it's an excellent choice. But it's built for businesses, not for your whole life.

## So I Built the System

Yew Search connects to your sources and indexes them together. Today that's Gmail, Google Calendar, Jellyfin, FTP servers and websites, with many more to come. Espessially for homelab users.

It's semantic first. It understands what your data means, so you can ask for what you remember instead of guessing the exact words someone used.

Here is the leaf bug problem:

[GIF]

My niece's description. The exact episode. Found in the subtitles on our own NAS.

Here are several other use cases. [link]

## Your Data, Your Hardware, Your Choice of AI

> Q: Where does your data live? <br />
> A: On your hardware.

Yew Search can run entirely on your own hardware. Nothing depends on a third-party service except the sources you connect it to.

No feature in Yew Search needs AI. Not one.

If you want AI, you choose it: vector search with any embedding model, summaries of your results, cross-encoder rerankers for sharper ranking, models for citations, and an agent that runs its own searches until it finds the answer. Use any provider you like, or run local models with Ollama so even the AI stays on your machine.

Your data is yours. It should never depend on someone else's server keeping a promise.

## Free for Individuals, Fair Code for Everyone

Yew Search is fair code. You can download it, read it, modify it and run it. If you're an individual, it behaves exactly like open source. What you can't do is host it for other people and sell it as a service.

That means Yew Search is not open source by the OSI definition. I'd rather say that plainly now than have you find out later.

I've watched open source projects get taken by large cloud providers and resold with nothing going back to the people who built them. I've also watched projects tighten their license after people built on them. I don't want either to happen here, so I've made two promises:

- What's free stays free. New features can go into a commercial tier, but existing free features never move behind it.
- The license won't tighten on code that's already released.

If you want the details, read the [license](/licensing) and the [principles](/principles).

## Finally

Over the next few weeks I'll be writing about what makes Yew Search different and why I think it can surpass the competition, how Yew Search's indexers and hybrid search work under the hood, and how you can use Yew Search to make managing your digital life better.

For now, try it. The [installation instructions](https://docs.yewsearch.com/homelab/installation/docker) are here.

If you want to know where Yew Search is going and why, the [roadmap](https://docs.yewsearch.com/dev/roadmap/), the [license](/licensing) and the [principles](/principles) are all public.

I built Yew Search because I was tired of hunting for my own data. I hope it means you never have to again.

Please send me any feedback you have at alanjames1987@gmail.com.
