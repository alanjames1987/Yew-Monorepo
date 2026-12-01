// Plays the /use-case demos and runs their tabs. A demo types its query,
// shows results, streams its answer, then starts again. Until the visitor
// picks a tab, each finished demo moves on to the next one.

const TYPE_MS = 55;
const WORD_MS = 45;
const HOLD_MS = 4500;

class Stopped extends Error {}

// Pacing only: typing and reading speed.
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Stopped());
    const stop = () => {
      clearTimeout(timer);
      reject(new Stopped());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

// Resolves as soon as the visitor can see the element: all of it, or any part.
function seen(element: Element, how: "all" | "any", signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Stopped());
    let visible = false;
    const finish = (done: () => void) => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", check);
      signal.removeEventListener("abort", stop);
      done();
    };
    const stop = () => finish(() => reject(new Stopped()));
    const check = () => {
      if (visible && !document.hidden) finish(resolve);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        // Just under 1, because of fractional pixels.
        visible = how === "all" ? entry.intersectionRatio >= 0.99 : entry.isIntersecting;
        check();
      },
      { threshold: how === "all" ? [0.99, 1] : 0 },
    );
    document.addEventListener("visibilitychange", check);
    signal.addEventListener("abort", stop, { once: true });
    observer.observe(element);
  });
}

function all(root: Element, selector: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(selector)];
}

function one(root: Element, selector: string): HTMLElement {
  return root.querySelector<HTMLElement>(selector)!;
}

function show(element: Element, visible: boolean): void {
  element.classList.toggle("off", !visible);
  element.classList.toggle("on", visible && element.matches("[data-answer-skeleton], [data-results-skeleton], [data-placeholder]"));
}

async function play(demo: HTMLElement, signal: AbortSignal): Promise<void> {
  const view = one(demo, "[data-view]");
  const search = one(demo, "[data-search]");
  const query = one(demo, "[data-query]");
  const button = one(demo, "[data-button]");
  const steps = all(demo, "[data-step]");
  const words = all(demo, "[data-word]");
  const results = all(demo, "[data-result]");
  const text = (query.dataset.text ??= query.textContent ?? "");
  const agent = steps.length > 0;

  // Keep the newest line in view, as a person scrolling would.
  const follow = (element: HTMLElement) => {
    const below =
      element.getBoundingClientRect().bottom - view.getBoundingClientRect().bottom + 24;
    if (below > 0) view.scrollBy({ top: below, behavior: "smooth" });
  };

  // Empty, centered search box.
  demo.classList.add("playing");
  view.scrollTo({ top: 0 });
  // Straight to the center: sliding there would pass through view first.
  search.style.transition = "none";
  search.classList.add("centered");
  void search.offsetHeight;
  search.style.transition = "";
  query.textContent = "";
  for (const part of ["[data-after]", "[data-answer]", "[data-sources]", "[data-results]"]) {
    show(one(demo, part), false);
  }
  [...steps, ...words, ...results].forEach((element) => show(element, false));
  show(one(demo, "[data-placeholder]"), true);
  show(one(demo, "[data-caret]"), true);
  // Nothing is typed until the whole search box can be seen.
  await seen(search, "all", signal);

  show(one(demo, "[data-placeholder]"), false);
  const input = query.parentElement!;
  for (const character of text) {
    await seen(search, "all", signal);
    query.textContent += character;
    input.scrollLeft = input.scrollWidth;
    await wait(TYPE_MS + Math.random() * 50, signal);
  }
  await wait(500, signal);

  button.classList.add("pressed");
  await wait(180, signal);
  button.classList.remove("pressed");

  // Results load, with the answer still on its way. The demo scrolls itself
  // from here, so any part of it being in view is enough.
  show(one(demo, "[data-caret]"), false);
  input.scrollLeft = 0;
  search.classList.remove("centered");
  await wait(500, signal);
  show(one(demo, "[data-after]"), true);
  show(one(demo, "[data-answer-skeleton]"), true);
  show(one(demo, "[data-results-skeleton]"), true);
  await wait(900, signal);
  show(one(demo, "[data-results-skeleton]"), false);
  show(one(demo, "[data-results]"), true);
  for (const result of results) {
    show(result, true);
    await wait(120, signal);
  }
  await wait(600, signal);
  show(one(demo, "[data-answer-skeleton]"), false);

  const card = one(demo, ".yew-demo-card");
  for (const step of steps) {
    await seen(demo, "any", signal);
    show(step, true);
    follow(card);
    await wait(step.dataset.step === "thought" ? 900 : 1100, signal);
  }

  show(one(demo, "[data-answer]"), true);
  for (const word of words) {
    await seen(demo, "any", signal);
    show(word, true);
    if (agent) follow(card);
    await wait(WORD_MS, signal);
  }
  await wait(300, signal);
  show(one(demo, "[data-sources]"), true);
  follow(card);
  await wait(2500, signal);

  // Then down to the results.
  const top = one(demo, "[data-results]").getBoundingClientRect().top - view.getBoundingClientRect().top;
  if (view.scrollHeight > view.clientHeight) view.scrollBy({ top: top - 24, behavior: "smooth" });
  await wait(HOLD_MS, signal);
}

function start(root: HTMLElement): void {
  const tabs = all(root, '[role="tab"]');
  const panels = all(root, '[role="tabpanel"]');
  const demos = panels.map((panel) => one(panel, "[data-demo]"));
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let playback = new AbortController();
  let picked = false;

  const select = (index: number) => {
    playback.abort();
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
    panels.forEach((panel, i) => (panel.hidden = i !== index));
    if (!still) run(index);
  };

  const run = async (index: number) => {
    playback = new AbortController();
    const { signal } = playback;
    try {
      do {
        await play(demos[index], signal);
      } while (picked);
      select((index + 1) % tabs.length);
    } catch (error) {
      if (!(error instanceof Stopped)) throw error;
    }
  };

  const pick = (index: number) => {
    picked = true;
    select(index);
  };

  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => pick(i));
    tab.addEventListener("keydown", (event) => {
      const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!move) return;
      event.preventDefault();
      const next = (i + move + tabs.length) % tabs.length;
      tabs[next].focus();
      pick(next);
    });
  });

  one(root, '[role="tablist"]').hidden = false;
  // Every tab takes up the same space, so switching never moves what's below.
  if (!still) {
    demos.forEach((demo) => demo.classList.add("playing"));
    one(root, "[data-panels]").classList.add("yew-demo-stack");
  }
  select(0);
}

const root = document.querySelector<HTMLElement>("[data-use-cases]");
if (root) start(root);
