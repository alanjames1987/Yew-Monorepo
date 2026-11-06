// Framework-agnostic. No Svelte imports, no DOM access, no dependencies -
// this is the part that could be copied into another project unchanged.
// Rendering/positioning/anchor-resolution all live in the Svelte adapter
// (../tutorial.svelte.ts), not here.

export interface StepEvent {
  tutorialId: string;
  step: TutorialStep;
  index: number;
}

export interface CloseEvent {
  tutorialId: string;
  index: number;
}

export interface EndEvent {
  tutorialId: string;
}

export type TutorialErrorReason = 'anchor-timeout';

export interface ErrorEvent {
  tutorialId: string;
  step: TutorialStep;
  index: number;
  reason: TutorialErrorReason;
}

// Shared contract every step-renderer component (default or per-step/
// per-tutorial override) must accept. Defined here, not in the Svelte
// adapter, so a step's `component` field can reference this type without
// the core module importing Svelte itself - `Component<T>` from the
// `svelte` package is structurally compatible with any `T`, so the
// adapter supplies the actual Svelte-typed version at the boundary.
export interface TutorialStepRendererProps {
  step: TutorialStep;
  index: number;
  total: number;
  onNext: () => void;
  onBack: () => void;
  onClose: () => void;
}

export interface TutorialStep {
  id: string;
  title: string;
  description: string;
  /**
   * data-tutorial-anchor value to resolve - never a raw CSS selector.
   * Omit for a step with nothing to spotlight (e.g. a welcome screen) -
   * it renders centered instead of positioned against an anchor.
   */
  element?: string;
  /** Navigate here first if set and the user isn't already there. */
  route?: string;
  /** Overrides the tutorial's own `component` for this step only. */
  component?: unknown;
  /** Step becomes active, either direction (Next or Back landed here). */
  onEnter?: (e: StepEvent) => void;
  /** Step becomes inactive, either direction. */
  onExit?: (e: StepEvent) => void;
  onNext?: (e: StepEvent) => void;
  onBack?: (e: StepEvent) => void;
}

export interface Tutorial {
  id: string;
  /** Ambient (false, default) or blocking. */
  blocking: boolean;
  /** Default renderer for every step in this tutorial, unless a step overrides it. */
  component?: unknown;
  steps: TutorialStep[];
  onNext?: (e: StepEvent) => void;
  onBack?: (e: StepEvent) => void;
  onClose?: (e: CloseEvent) => void;
  onEnd?: (e: EndEvent) => void;
  /** Anchor never resolved. Seam only - no error UI built yet. */
  onError?: (e: ErrorEvent) => void;
}

export type TutorialRegistry = Record<string, Tutorial>;
