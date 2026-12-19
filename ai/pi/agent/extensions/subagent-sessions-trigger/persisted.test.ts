import { it } from "node:test";
import assert from "node:assert/strict";
import { hasNavigablePersistedRuns, type SessionEntryLike } from "./persisted.ts";

/** A run record the pi-subagents reader validates, with a transcript. */
const validRun = {
  id: "run-1",
  type: "Explore",
  description: "Find things",
  status: "completed",
  startedAt: 1_700_000_000_000,
  toolUses: 3,
  outputFile: "/root/.pi/agent/sessions/child.jsonl",
};

const record = (data: unknown): SessionEntryLike => ({
  type: "custom",
  customType: "subagents:record",
  data,
});

it("is false with no entries", () => {
  assert.equal(hasNavigablePersistedRuns([]), false);
});

it("ignores entries that are not custom", () => {
  const entries: SessionEntryLike[] = [{ type: "message", data: validRun }];
  assert.equal(hasNavigablePersistedRuns(entries), false);
});

it("ignores custom entries from other extensions", () => {
  const entries: SessionEntryLike[] = [{ type: "custom", customType: "other", data: validRun }];
  assert.equal(hasNavigablePersistedRuns(entries), false);
});

it("ignores custom messages", () => {
  const entries: SessionEntryLike[] = [{ type: "custom_message", customType: "subagents:record", data: validRun }];
  assert.equal(hasNavigablePersistedRuns(entries), false);
});

it("is true for a valid run with a transcript", () => {
  assert.equal(hasNavigablePersistedRuns([record(validRun)]), true);
});

it("ignores a run without a transcript", () => {
  const { outputFile, ...run } = validRun;
  assert.equal(hasNavigablePersistedRuns([record(run)]), false);
});

it("ignores a run with an empty transcript path", () => {
  assert.equal(hasNavigablePersistedRuns([record({ ...validRun, outputFile: "" })]), false);
});

it("ignores a run written before toolUses existed", () => {
  const { toolUses, ...run } = validRun;
  assert.equal(hasNavigablePersistedRuns([record(run)]), false);
});

it("ignores a run with an unknown status", () => {
  assert.equal(hasNavigablePersistedRuns([record({ ...validRun, status: "bogus" })]), false);
});

it("ignores a run with a non-string id", () => {
  assert.equal(hasNavigablePersistedRuns([record({ ...validRun, id: 42 })]), false);
});

it("ignores a run with a wrongly typed completedAt", () => {
  assert.equal(hasNavigablePersistedRuns([record({ ...validRun, completedAt: "yesterday" })]), false);
});

it("ignores malformed data", () => {
  assert.equal(hasNavigablePersistedRuns([record(null), record("nope")]), false);
});

it("finds a navigable run among other entries", () => {
  const { toolUses, ...stale } = validRun;
  const entries: SessionEntryLike[] = [
    { type: "message" },
    record(stale),
    record({ ...validRun, id: "run-2" }),
  ];
  assert.equal(hasNavigablePersistedRuns(entries), true);
});
