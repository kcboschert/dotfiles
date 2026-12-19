/**
 * decision.ts — The trigger decision, pure and Pi-free.
 *
 * The wiring in index.ts feeds this with raw terminal input, editor state,
 * prompt-open state, and whether any agent is viewable — live in the manager
 * or persisted in the session file. True means: fire `/subagents:sessions`
 * and swallow the key.
 */

export interface TriggerState {
  /** The key event is a release (kitty protocol sends press + release). */
  isRelease: boolean;
  /** The key is `←`. */
  isLeft: boolean;
  /** The prompt editor is empty. */
  editorEmpty: boolean;
  /** A UI prompt (picker, transcript pane) currently owns the keyboard. */
  promptOpen: boolean;
  /** At least one agent is viewable: tracked live, or persisted in the session file. */
  hasAgents: boolean;
}

export function shouldTrigger(state: TriggerState): boolean {
  return (
    !state.isRelease &&
    state.isLeft &&
    state.editorEmpty &&
    !state.promptOpen &&
    state.hasAgents
  );
}