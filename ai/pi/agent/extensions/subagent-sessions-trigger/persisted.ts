/**
 * persisted.ts — Reads the `subagents:record` session entries that outlive the
 * in-memory manager across `/resume` and `/reload`.
 *
 * The manager is per runtime: a resumed session starts with an empty one, so a
 * live-agents check alone hides the picker even though the session file still
 * holds every finished run. This module answers the question the
 * `/subagents:sessions` command answers: is there a run whose transcript it
 * can open?
 *
 * Mirrors @gotgenes/pi-subagents' `readPersistedRuns` (src/persisted-record.ts)
 * plus the navigator's transcript filter: a run counts only when it validates
 * and carries an `outputFile`. If that package changes the entry shape, update
 * both sides.
 */

/** The customType every persisted run record is appended under. */
const SUBAGENT_RECORD_ENTRY = "subagents:record";

/** Statuses the package's reader accepts; anything else skips the entry. */
const VALID_STATUSES: ReadonlySet<string> = new Set([
  "queued",
  "running",
  "completed",
  "aborted",
  "stopped",
  "error",
]);

/** The session-entry fields this scan inspects; Pi's `SessionEntry` satisfies it. */
export interface SessionEntryLike {
  readonly type: string;
  readonly customType?: string;
  readonly data?: unknown;
}

/** True when at least one persisted run has a transcript the navigator can open. */
export function hasNavigablePersistedRuns(entries: readonly SessionEntryLike[]): boolean {
  return entries.some(
    (entry) =>
      entry.type === "custom" && entry.customType === SUBAGENT_RECORD_ENTRY && isNavigableRun(entry.data),
  );
}

/** The reader's validation, plus the navigator's requirement of a transcript. */
function isNavigableRun(data: unknown): boolean {
  if (typeof data !== "object" || data === null) return false;
  const run = data as Record<string, unknown>;
  if (typeof run.id !== "string" || typeof run.type !== "string" || typeof run.description !== "string") {
    return false;
  }
  if (typeof run.status !== "string" || !VALID_STATUSES.has(run.status)) return false;
  if (typeof run.startedAt !== "number" || typeof run.toolUses !== "number") return false;
  if (run.completedAt !== undefined && typeof run.completedAt !== "number") return false;
  if (run.stoppedWhileQueued !== undefined && typeof run.stoppedWhileQueued !== "boolean") return false;
  return typeof run.outputFile === "string" && run.outputFile !== "";
}
