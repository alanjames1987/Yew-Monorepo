// Svelte-specific adapter around the framework-agnostic core engine.
// Everything DOM/Svelte-aware lives here, never in core/: anchor
// resolution (data-tutorial-anchor, not raw CSS selectors), waitForElement,
// route navigation, and Floating UI positioning.
//
// Like the engine it wraps, this never listens for app events on its own -
// `start`/`next`/`back`/`close` are plain functions, called by whatever
// other code (a click handler, a timer, App.svelte on mount) decides a
// tutorial should run.

import { computePosition, flip, shift, offset } from '@floating-ui/dom';
import { location, push } from 'svelte-spa-router';
import { get } from 'svelte/store';

import { TutorialEngine, type TutorialEngineCurrent } from './core';
import type { TutorialRegistry, TutorialStepRendererProps } from './core';
import type { Component } from 'svelte';
import DefaultTutorialStep from '../components/tutorial/DefaultTutorialStep.svelte';

// Anchor resolution tuning. Not configurable per-tutorial - a bug here is
// an app-wide concern (misconfigured tutorial, or the frontend rendering
// too slowly), not something each tutorial should tune around.
const ANCHOR_POLL_INTERVAL_MS = 100;
const ANCHOR_TIMEOUT_MS = 8000;
const ANCHOR_SETTLE_DELAY_MS = 150;

function resolveAnchor(key: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[data-tutorial-anchor="${CSS.escape(key)}"]`,
  );
}

function waitForAnchor(
  key: string,
  signal: { cancelled: boolean },
): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const start = Date.now();

    const poll = () => {
      if (signal.cancelled) {
        resolve(null);
        return;
      }

      const el = resolveAnchor(key);
      if (el) {
        resolve(el);
        return;
      }

      if (Date.now() - start >= ANCHOR_TIMEOUT_MS) {
        resolve(null);
        return;
      }

      setTimeout(poll, ANCHOR_POLL_INTERVAL_MS);
    };

    poll();
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface TutorialPosition {
  x: number;
  y: number;
}

class TutorialAdapter {
  private engine: TutorialEngine;
  private cancelToken: { cancelled: boolean } | null = null;
  private floatingEl: HTMLElement | null = null;

  current = $state<TutorialEngineCurrent | null>(null);
  anchorEl = $state<HTMLElement | null>(null);
  /** True while waiting on a route change and/or waitForAnchor. */
  isResolving = $state(false);
  position = $state<TutorialPosition>({ x: 0, y: 0 });

  /**
   * True once it's safe to render: either the anchor resolved, or the
   * step never needed one (no `element` - a centered step, no spotlight).
   */
  get isReady(): boolean {
    if (!this.current) return false;
    return this.current.step.element === undefined || this.anchorEl !== null;
  }

  constructor(registry: TutorialRegistry) {
    this.engine = new TutorialEngine(registry);
  }

  get renderer(): Component<TutorialStepRendererProps> {
    const current = this.current;
    if (!current) return DefaultTutorialStep as Component<TutorialStepRendererProps>;
    return (current.step.component ??
      current.tutorial.component ??
      DefaultTutorialStep) as Component<TutorialStepRendererProps>;
  }

  get blocking(): boolean {
    return this.current?.tutorial.blocking ?? false;
  }

  start(tutorialId: string): void {
    this.engine.start(tutorialId); // throws TutorialNotFoundError if unknown - uncaught is intentional
    this.sync();
  }

  next(): void {
    this.engine.next();
    this.sync();
  }

  back(): void {
    this.engine.back();
    this.sync();
  }

  close(): void {
    this.engine.close();
    this.sync();
  }

  /** Called by TutorialHost when its floating wrapper element mounts/unmounts. */
  registerFloatingElement(el: HTMLElement | null): void {
    this.floatingEl = el;
    this.recomputePosition();
  }

  private sync(): void {
    this.current = this.engine.current;
    this.resolveCurrentStep();
  }

  private async resolveCurrentStep(): Promise<void> {
    // Cancel any in-flight resolution from a previous step.
    if (this.cancelToken) this.cancelToken.cancelled = true;

    const current = this.current;
    this.anchorEl = null;

    if (!current) return;

    const token = { cancelled: false };
    this.cancelToken = token;
    this.isResolving = true;

    const { step, tutorial, tutorialId, index } = current;

    if (step.route && get(location) !== step.route) {
      push(step.route);
    }

    if (step.element === undefined) {
      // No anchor needed (e.g. a welcome step) - nothing to wait for,
      // TutorialHost renders it centered instead of positioned.
      this.isResolving = false;
      return;
    }

    const el = await waitForAnchor(step.element, token);
    if (token.cancelled) return;

    if (!el) {
      this.isResolving = false;
      tutorial.onError?.({
        tutorialId,
        step,
        index,
        reason: 'anchor-timeout',
      });
      return;
    }

    // The anchor may be scrolled out of view (e.g. a long integration
    // list) - position: fixed means the tooltip won't move with a page
    // scroll the user does afterward, so it has to be in view *before*
    // computePosition runs or it renders off-screen and unreachable.
    el.scrollIntoView({ block: 'center', inline: 'nearest' });

    await delay(ANCHOR_SETTLE_DELAY_MS);
    if (token.cancelled) return;

    this.anchorEl = el;
    this.isResolving = false;
    this.recomputePosition();
  }

  private async recomputePosition(): Promise<void> {
    if (!this.anchorEl || !this.floatingEl) return;

    const { x, y } = await computePosition(this.anchorEl, this.floatingEl, {
      placement: 'bottom',
      strategy: 'fixed', // viewport-relative - matches `position: fixed`, no portal needed
      middleware: [offset(12), flip(), shift({ padding: 8 })],
    });

    this.position = { x, y };
  }
}

let instance: TutorialAdapter | null = null;

/** Call once (App.svelte) with the full registry, before any `start()` call. */
export function createTutorialAdapter(registry: TutorialRegistry): TutorialAdapter {
  instance = new TutorialAdapter(registry);
  return instance;
}

export function getTutorialAdapter(): TutorialAdapter {
  if (!instance) {
    throw new Error(
      'Tutorial adapter not initialized - call createTutorialAdapter() first.',
    );
  }
  return instance;
}
