import { describe, it, expect } from "vitest";
import * as ext from "./index.ts";

const setupDesktopNotify = ext.default;

// ── osc777 ──────────────────────────────────────────────────────────────────

describe("osc777", () => {
  it("builds the raw OSC 777 sequence, BEL-terminated", () => {
    expect(ext.osc777("Pi", "Ready for input")).toBe("\x1b]777;notify;Pi;Ready for input\x07");
  });

  it("sanitizes title and body", () => {
    expect(ext.osc777("Pi\x1b", "a\x07b")).toBe("\x1b]777;notify;Pi;ab\x07");
  });
});

// ── tmuxPassthrough ─────────────────────────────────────────────────────────

describe("tmuxPassthrough", () => {
  it("wraps in the DCS tmux envelope with every inner ESC doubled", () => {
    expect(ext.tmuxPassthrough("\x1b]777;notify;Pi;x\x07")).toBe(
      "\x1bPtmux;\x1b\x1b]777;notify;Pi;x\x07\x1b\\",
    );
  });

  it("doubles every ESC in the payload", () => {
    expect(ext.tmuxPassthrough("\x1ba\x1bb")).toBe("\x1bPtmux;\x1b\x1ba\x1b\x1bb\x1b\\");
  });
});

// ── notification (the full sequence the extension writes) ───────────────────

describe("notification", () => {
  it("matches the byte sequence verified working through tmux", () => {
    expect(ext.notification("Pi", "Ready for input")).toBe(
      "\x1bPtmux;\x1b\x1b]777;notify;Pi;Ready for input\x07\x1b\\",
    );
  });
});

// ── projectName ─────────────────────────────────────────────────────────────

describe("projectName", () => {
  it("returns the last path segment of the cwd", () => {
    expect(ext.projectName("/root/dotfiles")).toBe("dotfiles");
  });

  it("falls back to the full path when there is no last segment", () => {
    expect(ext.projectName("/")).toBe("/");
  });
});

// ── responseText ──────────────────────────────────────────────────────────────

describe("responseText", () => {
  it("joins text blocks and ignores non-text blocks", () => {
    expect(
      ext.responseText([
        { type: "text", text: "fix" },
        { type: "image", data: "…" },
        { type: "text", text: "login bug" },
      ]),
    ).toBe("fix login bug");
  });

  it("returns an empty string when there is no text", () => {
    expect(ext.responseText([{ type: "image", data: "…" }])).toBe("");
  });
});

// ── userMessageText ───────────────────────────────────────────────────────────

describe("userMessageText", () => {
  it("returns trimmed string content", () => {
    expect(ext.userMessageText("  hello  ")).toBe("hello");
  });

  it("extracts text from content blocks", () => {
    expect(ext.userMessageText([{ type: "text", text: "hello" }, { type: "image", data: "…" }])).toBe("hello");
  });

  it("returns an empty string when there is no text", () => {
    expect(ext.userMessageText([])).toBe("");
  });
});

// ── firstUserMessageText ──────────────────────────────────────────────────────

describe("firstUserMessageText", () => {
  it("returns the first user message text from the branch", () => {
    const sm = { getBranch: () => [
      { type: "message", message: { role: "system", content: "" } },
      { type: "message", message: { role: "user", content: "fix the bug" } },
      { type: "message", message: { role: "assistant", content: [] } },
    ] };
    expect(ext.firstUserMessageText(sm)).toBe("fix the bug");
  });

  it("handles array content", () => {
    const sm = { getBranch: () => [
      { type: "message", message: { role: "user", content: [{ type: "text", text: "hello" }] } },
    ] };
    expect(ext.firstUserMessageText(sm)).toBe("hello");
  });

  it("skips empty user messages", () => {
    const sm = { getBranch: () => [
      { type: "message", message: { role: "user", content: "" } },
      { type: "message", message: { role: "user", content: "real task" } },
    ] };
    expect(ext.firstUserMessageText(sm)).toBe("real task");
  });

  it("returns undefined when there is no user message", () => {
    const sm = { getBranch: () => [{ type: "message", message: { role: "assistant", content: [] } }] };
    expect(ext.firstUserMessageText(sm)).toBeUndefined();
  });

  it("returns undefined when sessionManager has no branch", () => {
    expect(ext.firstUserMessageText(undefined)).toBeUndefined();
  });
});

// ── generateSessionName ───────────────────────────────────────────────────────

function fakeCtx(complete: (model: any, context: any, options?: any) => Promise<any>) {
  return { model: { id: "test-model" }, modelRegistry: { complete } };
}

describe("generateSessionName", () => {
  it("returns the model's title", async () => {
    const ctx = fakeCtx(async () => ({ stopReason: "stop", content: [{ type: "text", text: "fix login bug" }] }));
    expect(await ext.generateSessionName(ctx, "fix the login bug")).toBe("fix login bug");
  });

  it("returns undefined when there is no active model", async () => {
    const ctx = { model: undefined, modelRegistry: { complete: async () => ({ content: [] }) } };
    expect(await ext.generateSessionName(ctx, "x")).toBeUndefined();
  });

  it("returns undefined when the response is aborted", async () => {
    const ctx = fakeCtx(async () => ({ stopReason: "aborted", content: [] }));
    expect(await ext.generateSessionName(ctx, "x")).toBeUndefined();
  });

  it("sanitizes the title", async () => {
    const ctx = fakeCtx(async () => ({ stopReason: "stop", content: [{ type: "text", text: "  fix; login  " }] }));
    expect(await ext.generateSessionName(ctx, "x")).toBe("fix, login");
  });

  it("returns undefined when the model returns no text", async () => {
    const ctx = fakeCtx(async () => ({ stopReason: "stop", content: [{ type: "text", text: "   " }] }));
    expect(await ext.generateSessionName(ctx, "x")).toBeUndefined();
  });
});

// ── auto session naming (before_agent_start) ─────────────────────────────────

describe("auto session naming", () => {
  it("names the session on a user run when unnamed", async () => {
    const { handlers, getName } = setup();
    const ctx = fakeCtx(async () => ({ stopReason: "stop", content: [{ type: "text", text: "desktop notifications" }] }));
    await handlers.before_agent_start({ messageType: "user", prompt: "set up desktop notifications" }, ctx);
    expect(getName()).toBe("desktop notifications");
  });

  it("does not rename an already-named session", async () => {
    const { handlers, getName } = setup("existing name");
    let called = false;
    const ctx = fakeCtx(async () => { called = true; return { stopReason: "stop", content: [{ type: "text", text: "new" }] }; });
    await handlers.before_agent_start({ messageType: "user", prompt: "x" }, ctx);
    expect(getName()).toBe("existing name");
    expect(called).toBe(false);
  });

  it("skips runs not started by a user", async () => {
    const { handlers, getName } = setup();
    let called = false;
    const ctx = fakeCtx(async () => { called = true; return { stopReason: "stop", content: [{ type: "text", text: "x" }] }; });
    await handlers.before_agent_start({ messageType: "custom", message: {} }, ctx);
    expect(getName()).toBeUndefined();
    expect(called).toBe(false);
  });

  it("swallows model errors without breaking the run", async () => {
    const { handlers, getName } = setup();
    const ctx = fakeCtx(async () => { throw new Error("model down"); });
    await expect(handlers.before_agent_start({ messageType: "user", prompt: "x" }, ctx)).resolves.toBeUndefined();
    expect(getName()).toBeUndefined();
  });

  it("names from the first user message in the branch, not the current prompt", async () => {
    const { handlers, getName } = setup();
    let sentPrompt;
    const ctx = {
      model: { id: "m" },
      modelRegistry: { complete: async (_m, context) => { sentPrompt = context.messages[0].content[0].text; return { stopReason: "stop", content: [{ type: "text", text: "original task" }] }; } },
      sessionManager: { getBranch: () => [{ type: "message", message: { role: "user", content: "fix the login bug" } }] },
    };
    await handlers.before_agent_start({ messageType: "user", prompt: "thanks" }, ctx);
    expect(sentPrompt).toBe("fix the login bug");
    expect(getName()).toBe("original task");
  });

  it("falls back to the current prompt when the branch has no user message", async () => {
    const { handlers, getName } = setup();
    let sentPrompt;
    const ctx = {
      model: { id: "m" },
      modelRegistry: { complete: async (_m, context) => { sentPrompt = context.messages[0].content[0].text; return { stopReason: "stop", content: [{ type: "text", text: "x" }] }; } },
      sessionManager: { getBranch: () => [] },
    };
    await handlers.before_agent_start({ messageType: "user", prompt: "set up notifications" }, ctx);
    expect(sentPrompt).toBe("set up notifications");
  });
});

// ── isSubagentSession ───────────────────────────────────────────────────────

describe("isSubagentSession", () => {
  const ctxFor = (file: string | undefined) => ({
    sessionManager: { getSessionFile: () => file },
  });

  it("is true when the session file sits in a tasks directory (nested layout)", () => {
    const file = "/root/.pi/agent/sessions/--root-scripts--/2026-10-27T23-55-21Z_01abc/tasks/2026-10-27T23-56-11Z_01def.jsonl";
    expect(ext.isSubagentSession(ctxFor(file) as any)).toBe(true);
  });

  it("is true for the headless fallback under the temp directory", () => {
    const file = "/tmp/pi-subagents-0/root-scripts/tasks/2026-10-27T23-56-11Z_01def.jsonl";
    expect(ext.isSubagentSession(ctxFor(file) as any)).toBe(true);
  });

  it("is false for a regular session file", () => {
    const file = "/root/.pi/agent/sessions/--root-scripts--/2026-10-27T23-55-21Z_01abc.jsonl";
    expect(ext.isSubagentSession(ctxFor(file) as any)).toBe(false);
  });

  it("is false when the session is not persisted (no session file)", () => {
    expect(ext.isSubagentSession(ctxFor(undefined) as any)).toBe(false);
  });

  it("is false when a directory merely contains 'tasks' in its name", () => {
    const file = "/root/.pi/agent/sessions/--root-tasks--/2026-10-27T23-55-21Z_01abc.jsonl";
    expect(ext.isSubagentSession(ctxFor(file) as any)).toBe(false);
  });
});

// ── handler wiring ──────────────────────────────────────────────────────────

function setup(sessionName?: string) {
  const handlers: Record<string, (event: any, ctx: any) => any> = {};
  const tools: Record<string, any> = {};
  const writes: string[] = [];
  let name = sessionName;
  const pi = {
    on: (n: string, h: (event: any, ctx: any) => any) => { handlers[n] = h; },
    registerTool: (tool: any) => { tools[tool.name] = tool; },
    getSessionName: () => name,
    setSessionName: (n: string) => { name = n; },
  };
  setupDesktopNotify(pi as any, (s: string) => writes.push(s));
  return { handlers, tools, writes, getName: () => name };
}

describe("desktop-notify handlers", () => {
  const settledCtx = (cwd: string, sessionFile?: string) => ({
    cwd,
    sessionManager: { getSessionFile: () => sessionFile },
  });

  it("notifies 'project agent finished' when the agent settles with no session name", async () => {
    const { handlers, writes } = setup();
    expect(handlers.agent_settled).toBeTypeOf("function");
    await handlers.agent_settled({ aborted: false }, settledCtx("/root/dotfiles"));
    expect(writes).toEqual(["\x1bPtmux;\x1b\x1b]777;notify;Pi;dotfiles agent finished\x07\x1b\\"]);
  });

  it("quotes the session name when one is set", async () => {
    const { handlers, writes } = setup("fix notifications");
    await handlers.agent_settled({ aborted: false }, settledCtx("/root/dotfiles"));
    expect(writes).toEqual(["\x1bPtmux;\x1b\x1b]777;notify;Pi;dotfiles agent finished: \"fix notifications\"\x07\x1b\\"]);
  });

  it("stays silent when the settled session is a subagent session", async () => {
    const { handlers, writes } = setup("fix notifications");
    const file = "/root/.pi/agent/sessions/--root-dotfiles--/2026-12-17T00-00-00Z_01abc/tasks/2026-12-17T00-01-00Z_01def.jsonl";
    await handlers.agent_settled({ aborted: false }, settledCtx("/root/dotfiles", file));
    expect(writes).toEqual([]);
  });

  it("does not register a handler for ui prompts", () => {
    const { handlers } = setup();
    expect(handlers.ui_prompt_start).toBeUndefined();
  });
});