import { it } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Pi bundles its own packages, so @earendil-works/pi-tui is not resolvable
// outside the harness; hook it to the stub before importing the extension.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@earendil-works/pi-tui") {
      return { url: new URL("./pi-tui-stub.mjs", import.meta.url).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});

const SERVICE_KEY = Symbol.for("@gotgenes/pi-subagents:service");

/** A session entry pi-subagents appends for a finished run. */
const persistedEntry = {
  type: "custom",
  customType: "subagents:record",
  data: {
    id: "run-1",
    type: "Explore",
    description: "Find things",
    status: "completed",
    startedAt: 1_700_000_000_000,
    toolUses: 3,
    outputFile: "/root/.pi/agent/sessions/child.jsonl",
  },
};

interface Harness {
  press(data: string): { consume: boolean } | undefined;
  sentMessages: string[];
}

/** Bind the extension factory to fake pi and ctx surfaces, and fire session_start. */
async function bindExtension(
  service: { listAgents(): unknown[] } | undefined,
  entries: unknown[],
): Promise<Harness> {
  const handlers = new Map<string, ((event: unknown, ctx: unknown) => unknown)[]>();
  const sentMessages: string[] = [];
  let inputHandler: ((data: string) => { consume: boolean } | undefined) | undefined;

  const pi = {
    on(event: string, handler: (event: unknown, ctx: unknown) => unknown) {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
    },
    sendUserMessage(text: string) {
      sentMessages.push(text);
    },
  };

  if (service === undefined) {
    delete (globalThis as Record<symbol, unknown>)[SERVICE_KEY];
  } else {
    (globalThis as Record<symbol, unknown>)[SERVICE_KEY] = service;
  }

  const ctx = {
    ui: {
      onTerminalInput: (fn: (data: string) => { consume: boolean } | undefined) => {
        inputHandler = fn;
        return () => {
          inputHandler = undefined;
        };
      },
      getEditorText: () => "",
    },
    sessionManager: { getEntries: () => entries },
  };

  const { default: factory } = await import("./index.ts");
  factory(pi);
  for (const handler of handlers.get("session_start") ?? []) handler({}, ctx);
  return {
    press: (data) => inputHandler?.(data),
    sentMessages,
  };
}

it("opens sessions after a resume whose session file holds runs", async () => {
  const harness = await bindExtension({ listAgents: () => [] }, [persistedEntry]);
  harness.press("left");
  assert.deepEqual(harness.sentMessages, ["/subagents:sessions"]);
});

it("opens sessions while agents are live", async () => {
  const harness = await bindExtension({ listAgents: () => [{ id: "run-1" }] }, []);
  harness.press("left");
  assert.deepEqual(harness.sentMessages, ["/subagents:sessions"]);
});

it("stays put when there is nothing to view", async () => {
  const harness = await bindExtension({ listAgents: () => [] }, []);
  harness.press("left");
  assert.deepEqual(harness.sentMessages, []);
});
