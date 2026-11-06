import { TutorialNotFoundError } from './errors';
import type {
  CloseEvent,
  EndEvent,
  StepEvent,
  Tutorial,
  TutorialRegistry,
  TutorialStep,
} from './types';

export interface TutorialEngineCurrent {
  tutorialId: string;
  tutorial: Tutorial;
  step: TutorialStep;
  index: number;
}

/**
 * Pure state machine. No DOM, no Svelte, no event listening of its own -
 * every method here is called BY something else (a click handler, a
 * timer, the Svelte adapter's own UI buttons). This class never decides
 * when to start a tutorial; it only knows how to run one once told to.
 */
export class TutorialEngine {
  private registry: TutorialRegistry;
  private state: TutorialEngineCurrent | null = null;

  constructor(registry: TutorialRegistry) {
    this.registry = registry;
  }

  get current(): TutorialEngineCurrent | null {
    return this.state;
  }

  /**
   * Always requires an explicit id. Throws if it isn't registered -
   * no implicit/default tutorial, no silent no-op on a bad id.
   */
  start(tutorialId: string): void {
    const tutorial = this.registry[tutorialId];
    if (!tutorial) {
      throw new TutorialNotFoundError(tutorialId);
    }

    const step = tutorial.steps[0];
    this.state = { tutorialId, tutorial, step, index: 0 };

    this.fireStep(step, 'onEnter', tutorialId, 0);
  }

  next(): void {
    if (!this.state) return;

    const { tutorialId, tutorial, step, index } = this.state;

    this.fireStep(step, 'onNext', tutorialId, index);
    this.fireTutorial(tutorial, 'onNext', tutorialId, step, index);
    this.fireStep(step, 'onExit', tutorialId, index);

    const nextIndex = index + 1;
    if (nextIndex >= tutorial.steps.length) {
      this.state = null;
      const endEvent: EndEvent = { tutorialId };
      tutorial.onEnd?.(endEvent);
      return;
    }

    const nextStep = tutorial.steps[nextIndex];
    this.state = { tutorialId, tutorial, step: nextStep, index: nextIndex };
    this.fireStep(nextStep, 'onEnter', tutorialId, nextIndex);
  }

  back(): void {
    if (!this.state) return;

    const { tutorialId, tutorial, step, index } = this.state;
    if (index === 0) return;

    this.fireStep(step, 'onBack', tutorialId, index);
    this.fireTutorial(tutorial, 'onBack', tutorialId, step, index);
    this.fireStep(step, 'onExit', tutorialId, index);

    const prevIndex = index - 1;
    const prevStep = tutorial.steps[prevIndex];
    this.state = { tutorialId, tutorial, step: prevStep, index: prevIndex };
    this.fireStep(prevStep, 'onEnter', tutorialId, prevIndex);
  }

  /** Ends the tutorial early. */
  close(): void {
    if (!this.state) return;

    const { tutorialId, tutorial, step, index } = this.state;
    this.fireStep(step, 'onExit', tutorialId, index);

    this.state = null;

    const closeEvent: CloseEvent = { tutorialId, index };
    tutorial.onClose?.(closeEvent);
  }

  private fireStep(
    step: TutorialStep,
    hook: 'onEnter' | 'onExit' | 'onNext' | 'onBack',
    tutorialId: string,
    index: number,
  ): void {
    const event: StepEvent = { tutorialId, step, index };
    step[hook]?.(event);
  }

  private fireTutorial(
    tutorial: Tutorial,
    hook: 'onNext' | 'onBack',
    tutorialId: string,
    step: TutorialStep,
    index: number,
  ): void {
    const event: StepEvent = { tutorialId, step, index };
    tutorial[hook]?.(event);
  }
}
