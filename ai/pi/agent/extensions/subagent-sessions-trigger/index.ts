/**
 * index.ts — Wiring: `←` at an empty prompt opens the subagent session list.
 *
 * Fires `/subagents:sessions` from @gotgenes/pi-subagents and swallows the key;
 * every other key passes through untouched. The decision itself is the pure
 * `shouldTrigger` in decision.ts — see DESIGN.md for the contract.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { isKeyRelease, matchesKey } from "@earendil-works/pi-tui";
import { shouldTrigger, type TriggerState } from "./decision.ts";
import { hasNavigablePersistedRuns } from "./persisted.ts";

/** The service surface the gate needs, read off globalThis (see DESIGN.md). */
interface SubagentsServiceSnapshot {
  listAgents(): unknown[];
}

/** Published by @gotgenes/pi-subagents at extension load time. */
const SERVICE_KEY = Symbol.for("@gotgenes/pi-subagents:service");

/** True when the given service tracks at least one agent. Never throws. */
function hasTrackedAgents(service: SubagentsServiceSnapshot | undefined): boolean {
  return service !== undefined && service.listAgents().length > 0;
}

export default function (pi: ExtensionAPI): void {
  /** Set while a picker, transcript pane, or any UI prompt owns the keyboard. */
  let promptOpen = false;
  let unsubscribeInput: (() => void) | undefined;
  /**
   * This runtime's service, captured once at session_start.
   *
   * Child sessions bind extensions too, so each child runs this package's
   * factory again and re-publishes its own (empty) service over the global
   * symbol — and unpublishes (deletes the symbol) when a child shuts down.
   * Reading the symbol at keypress time therefore sees a child's service or
   * nothing at all. Capturing at session_start — after all of this runtime's
   * extensions are bound, so the symbol holds this runtime's service — keeps
   * the right service regardless of what children do to the global symbol.
   */
  let capturedService: SubagentsServiceSnapshot | undefined;
  /**
   * Whether the session file holds persisted run records, captured at
   * session_start. Runs that finish during this runtime stay tracked in the
   * live manager for the session lifetime, so the snapshot only needs the
   * history that predates a `/resume` or `/reload`.
   */
  let hasPersistedRuns = false;

  pi.on("ui_prompt_start", () => {
    promptOpen = true;
  });
  pi.on("ui_prompt_end", () => {
    promptOpen = false;
  });

  pi.on("session_start", (_event, ctx) => {
    capturedService = (globalThis as Record<symbol, SubagentsServiceSnapshot | undefined>)[SERVICE_KEY];
    hasPersistedRuns = hasNavigablePersistedRuns(ctx.sessionManager.getEntries());
    unsubscribeInput?.();
    unsubscribeInput = ctx.ui.onTerminalInput((data) => {
      const state: TriggerState = {
        isRelease: isKeyRelease(data),
        isLeft: matchesKey(data, "left"),
        editorEmpty: ctx.ui.getEditorText() === "",
        promptOpen,
        hasAgents: hasTrackedAgents(capturedService) || hasPersistedRuns,
      };
      if (shouldTrigger(state)) {
        void pi.sendUserMessage("/subagents:sessions", { expandPromptTemplates: true });
        return { consume: true };
      }
      return undefined;
    });
  });

  pi.on("session_shutdown", () => {
    unsubscribeInput?.();
    unsubscribeInput = undefined;
  });
}