export interface Knob<TValue = unknown> {
  name: string;
  category: 'scoring' | 'indexing';
  /** Applies a candidate value, returning whatever's needed to revert it. */
  apply(value: TValue): Promise<unknown>;
  /** Reverts using the token returned by apply(). */
  revert(revertToken: unknown): Promise<void>;
  /** Candidate values to try, roughly smallest-step-first. */
  candidates: TValue[];
}
