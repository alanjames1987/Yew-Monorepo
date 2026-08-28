#!/usr/bin/env python3
"""Sample a fixed, reproducible set of Wikipedia articles from the
editorially-curated Vital Articles Level 4 list, spread across several
top-level categories for both within-category density (stresses ranking
the same way sibling docs pages did) and cross-category diversity.
"""
import json
import time
import urllib.request
import urllib.parse

API = "https://en.wikipedia.org/w/api.php"
CATEGORIES = [
    "Arts",
    "Biographies",
    "Everyday life",
    "Geography",
    "History",
    "Philosophy and religion",
    "Society and social sciences",
    "Physical sciences",
]
PER_CATEGORY = 50  # 8 * 50 = 400 target


def fetch_links(page):
    params = {
        "action": "parse",
        "page": page,
        "redirects": "1",
        "prop": "links",
        "pllimit": "500",
        "format": "json",
    }
    url = API + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "YewSearchExperiment/1.0"})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req) as resp:
                data = json.load(resp)
            break
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt < 4:
                time.sleep(5 * (attempt + 1))
                continue
            raise
    links = data.get("parse", {}).get("links", [])
    # ns == 0 is the main article namespace; exclude anything with a
    # colon-namespace prefix that might slip through, and exclude the
    # vital-articles meta-pages that show up on some category pages.
    titles = [
        l["*"]
        for l in links
        if l.get("ns") == 0 and "*" in l and not l["*"].startswith("List of")
    ]
    return titles


def evenly_sample(items, n):
    if len(items) <= n:
        return items
    step = len(items) / n
    return [items[int(i * step)] for i in range(n)]


def main():
    all_selected = []
    seen = set()

    for category in CATEGORIES:
        page = f"Wikipedia:Vital articles/Level 4/{category}"
        titles = fetch_links(page)
        time.sleep(3)
        # Dedupe within category, preserve order for reproducible sampling
        unique = []
        local_seen = set()
        for t in titles:
            if t not in local_seen:
                local_seen.add(t)
                unique.append(t)

        sampled = evenly_sample(unique, PER_CATEGORY)

        added = 0
        for title in sampled:
            if title in seen:
                continue
            seen.add(title)
            all_selected.append({"category": category, "title": title})
            added += 1

        print(f"{category}: {len(unique)} candidates, sampled {len(sampled)}, added {added} new")

    print(f"\nTotal articles selected: {len(all_selected)}")

    with open("/tmp/claude-1000/-home-alanjames1987-Workspace-Code-Alan-Yew-Monorepo/04753668-64a7-4ac1-adeb-e22b6fa2825c/scratchpad/wikipedia-articles.json", "w") as f:
        json.dump(all_selected, f, indent=2)


if __name__ == "__main__":
    main()
