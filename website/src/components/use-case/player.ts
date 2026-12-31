// Plays the /use-case demos and runs their tabs. A demo types its query,
// shows results, streams its answer, then starts again. Until the visitor
// picks a tab, each finished demo moves on to the next one.

const TYPE_MS = 55;
const WORD_MS = 45;
const HOLD_MS = 4500;

class Stopped extends Error {}

// Whether the visitor has paused. Scrolling a demo out of view doesn't count.
let paused = false;
const pauseListeners = new Set<() => void>();

function setPaused(value: boolean): void {
  paused = value;
  [...pauseListeners].forEach((listener) => listener());
}

// Pacing only: typing and reading speed. Keeps the time left while paused.
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Stopped());
    let left = ms;
    let started = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (done: () => void) => {
      clearTimeout(timer);
      pauseListeners.delete(update);
      signal.removeEventListener("abort", stop);
      done();
    };
    const stop = () => finish(() => reject(new Stopped()));
    const update = () => {
      if (paused && timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
        left -= performance.now() - started;
      } else if (!paused && timer === undefined) {
        started = performance.now();
        timer = setTimeout(() => finish(resolve), Math.max(0, left));
      }
    };
    pauseListeners.add(update);
    signal.addEventListener("abort", stop, { once: true });
    update();
  });
}

// Resolves as soon as the visitor can see the element, all of it or any part,
// and hasn't paused.
function seen(element: Element, how: "all" | "any", signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Stopped());
    let visible = false;
    const finish = (done: () => void) => {
      observer.disconnect();
      pauseListeners.delete(check);
      document.removeEventListener("visibilitychange", check);
      signal.removeEventListener("abort", stop);
      done();
    };
    const stop = () => finish(() => reject(new Stopped()));
    const check = () => {
      if (visible && !document.hidden && !paused) finish(resolve);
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
    pauseListeners.add(check);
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

// The finished demo, still: what a paused visitor sees on picking a tab.
function finishDemo(demo: HTMLElement): void {
  const query = one(demo, "[data-query]");
  query.textContent = query.dataset.text ?? query.textContent;
  query.parentElement!.scrollLeft = 0;
  one(demo, "[data-search]").classList.remove("centered");
  one(demo, "[data-button]").classList.remove("pressed");
  all(demo, ".off").forEach((element) => element.classList.remove("off"));
  all(demo, ".on").forEach((element) => element.classList.remove("on"));
  if (demo.classList.contains("playing")) show(one(demo, "[data-caret]"), false);
  one(demo, "[data-view]").scrollTo({ top: 0, behavior: "instant" });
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

  const card = one(demo, ".canknowpy-demo-card");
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
  const toggles = panels.map((panel) => one(panel, "[data-toggle]"));

  let playback = new AbortController();
  let selected = 0;
  let picked = false;
  let running = false;

  const select = (index: number) => {
    playback.abort();
    running = false;
    const keepFocus = toggles.includes(document.activeElement as HTMLElement);
    selected = index;
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
    panels.forEach((panel, i) => (panel.hidden = i !== index));
    if (keepFocus) toggles[index].focus({ preventScroll: true });
    if (paused) finishDemo(demos[index]);
    else run(index);
  };

  const run = async (index: number) => {
    playback = new AbortController();
    const { signal } = playback;
    running = true;
    // Every tab takes up the same space, so switching never moves what's below.
    demos.forEach((demo) => demo.classList.add("playing"));
    one(root, "[data-panels]").classList.add("canknowpy-demo-stack");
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

  const update = () => {
    root.classList.toggle("canknowpy-demo-paused", paused);
    toggles.forEach((toggle) => {
      one(toggle, "[data-toggle-label]").textContent = paused ? "Play" : "Pause";
    });
    // Carry on from the same place, or from the beginning if nothing was playing.
    if (!paused && !running) run(selected);
  };

  toggles.forEach((toggle) => {
    toggle.hidden = false;
    toggle.addEventListener("click", () => {
      setPaused(!paused);
      update();
    });
  });

  one(root, '[role="tablist"]').hidden = false;
  // With reduced motion on, nothing plays unless the visitor asks for it.
  paused = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  select(0);
  update();
}

const root = document.querySelector<HTMLElement>("[data-use-cases]");
if (root) start(root);
