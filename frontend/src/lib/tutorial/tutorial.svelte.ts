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
import { authenticatedFetch } from '../api';
import { config } from '../config';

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

// A tutorial someone finished or skipped is remembered in this browser too,
// so a page load doesn't have to ask the backend. Per person, like the
// backend's record (the tutorial is the same in every organization): two
// people sharing a browser each get their own.
function doneKey(userId: string, tutorialId: string): string {
  return `canknowpy.tutorial.${userId}.${tutorialId}`;
}

function rememberDone(userId: string | null, tutorialId: string): void {
  if (!userId) return;
  try {
    localStorage.setItem(doneKey(userId, tutorialId), 'done');
  } catch {
    // Private browsing and the like: the backend still has it
  }
}

function rememberedDone(userId: string, tutorialId: string): boolean {
  try {
    return localStorage.getItem(doneKey(userId, tutorialId)) === 'done';
  } catch {
    return false;
  }
}

export interface TutorialPosition {
  x: number;
  y: number;
}

class TutorialAdapter {
  private engine: TutorialEngine;
  private cancelToken: { cancelled: boolean } | null = null;
  private floatingEl: HTMLElement | null = null;
  // Whose tutorial this is, for remembering it as done in this browser
  private userId: string | null = null;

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

  /**
   * Starts a tutorial unless this person already completed or skipped it:
   * remembered in this browser, or else in the backend (GET
   * /v1/tutorial-status/me, per person, so it doesn't matter which
   * organization the page is in). Fails open (starts anyway) on any fetch
   * error, since this is purely an ambient onboarding aid, never something
   * worth blocking or erroring over - worst case a finished tutorial shows
   * once more.
   */
  async startIfNotDone(tutorialId: string, userId: string): Promise<void> {
    this.userId = userId;
    if (rememberedDone(userId, tutorialId)) {
      return;
    }
    const status = await this.fetchStatus(tutorialId);
    if (status === 'completed' || status === 'skipped') {
      rememberDone(userId, tutorialId);
      return;
    }
    this.start(tutorialId);
  }

  private async fetchStatus(tutorialId: string): Promise<string | null> {
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/tutorial-status/me`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );
      if (!response.ok) return null;

      const data = await response.json();
      const match = (
        data.results as Array<{ tutorialName: string; status: string }>
      )?.find((r) => r.tutorialName === tutorialId);
      return match?.status ?? null;
    } catch (error) {
      console.error('Failed to fetch tutorial status:', error);
      return null;
    }
  }

  get renderer(): Component<TutorialStepRendererProps> {
    const current = this.current;
    if (!current)
      return DefaultTutorialStep as Component<TutorialStepRendererProps>;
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
    this.syncCreate(tutorialId);
  }

  next(): void {
    const tutorialId = this.current?.tutorialId;
    this.engine.next();
    this.sync();

    if (!tutorialId) return;
    if (!this.current) {
      // Reached the end naturally - the engine clears state once the
      // last step's Next is clicked.
      rememberDone(this.userId, tutorialId);
      this.syncPatch(tutorialId, { status: 'completed' });
    } else {
      this.syncPatch(tutorialId, { lastStep: this.current.step.id });
    }
  }

  back(): void {
    this.engine.back();
    this.sync();

    if (this.current) {
      this.syncPatch(this.current.tutorialId, {
        lastStep: this.current.step.id,
      });
    }
  }

  close(): void {
    const tutorialId = this.current?.tutorialId;
    this.engine.close();
    this.sync();

    if (tutorialId) {
      rememberDone(this.userId, tutorialId);
      this.syncPatch(tutorialId, { status: 'skipped' });
    }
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

  // Fire-and-forget persistence - never awaited by the caller, never
  // blocks or interrupts the tutorial UI. Errors are logged, not surfaced
  // (toast or otherwise): this is an ambient aid, not a critical path.

  private syncCreate(tutorialId: string): void {
    authenticatedFetch(`${config.BACKEND_URL}/v1/tutorial-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tutorialName: tutorialId }),
    })
      .then((response) => {
        // 409 means a row already exists for this (user, tutorial) - the
        // expected case on a repeat start, not an error.
        if (!response.ok && response.status !== 409) {
          console.error('Failed to create tutorial status:', response.status);
        }
      })
      .catch((error) => {
        console.error('Failed to create tutorial status:', error);
      });
  }

  private syncPatch(
    tutorialId: string,
    body: { lastStep?: string; status?: 'completed' | 'skipped' },
  ): void {
    authenticatedFetch(
      `${config.BACKEND_URL}/v1/tutorial-status/${encodeURIComponent(tutorialId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    ).catch((error) => {
      console.error('Failed to update tutorial status:', error);
    });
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
export function createTutorialAdapter(
  registry: TutorialRegistry,
): TutorialAdapter {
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
