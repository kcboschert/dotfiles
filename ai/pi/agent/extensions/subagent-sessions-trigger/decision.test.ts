import { it } from "node:test";
import assert from "node:assert/strict";
import { shouldTrigger, type TriggerState } from "./decision.ts";

const base: TriggerState = {
  isRelease: false,
  isDownOrLeft: true,
  editorEmpty: true,
  promptOpen: false,
  hasAgents: true,
};

it("fires when all conditions hold", () => assert.equal(shouldTrigger(base), true));
it("ignores key releases", () => assert.equal(shouldTrigger({ ...base, isRelease: true }), false));
it("ignores other keys", () => assert.equal(shouldTrigger({ ...base, isDownOrLeft: false }), false));
it("ignores a non-empty editor", () => assert.equal(shouldTrigger({ ...base, editorEmpty: false }), false));
it("stays out of open prompts", () => assert.equal(shouldTrigger({ ...base, promptOpen: true }), false));
it("stays put with no agents", () => assert.equal(shouldTrigger({ ...base, hasAgents: false }), false));