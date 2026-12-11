/**
 * decision.ts — The trigger decision, pure and Pi-free.
 *
 * The wiring in index.ts feeds this with raw terminal input, editor state,
 * prompt-open state, and the published subagents service. True means: fire
 * `/subagents:sessions` and swallow the key.
 */

export interface TriggerState {
  /** The key event is a release (kitty protocol sends press + release). */
  isRelease: boolean;
  /** The key is `↓` or `←`. */
  isDownOrLeft: boolean;
  /** The prompt editor is empty. */
  editorEmpty: boolean;
  /** A UI prompt (picker, transcript pane) currently owns the keyboard. */
  promptOpen: boolean;
  /** The subagents service tracks at least one agent. */
  hasAgents: boolean;
}

export function shouldTrigger(state: TriggerState): boolean {
  return (
    !state.isRelease &&
    state.isDownOrLeft &&
    state.editorEmpty &&
    !state.promptOpen &&
    state.hasAgents
  );
}