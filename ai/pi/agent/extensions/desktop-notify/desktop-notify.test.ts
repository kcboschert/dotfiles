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
  it("notifies 'project agent finished' when the agent settles with no session name", async () => {
    const { handlers, writes } = setup();
    expect(handlers.agent_settled).toBeTypeOf("function");
    await handlers.agent_settled({ aborted: false }, { cwd: "/root/dotfiles" });
    expect(writes).toEqual(["\x1bPtmux;\x1b\x1b]777;notify;Pi;dotfiles agent finished\x07\x1b\\"]);
  });

  it("quotes the session name when one is set", async () => {
    const { handlers, writes } = setup("fix notifications");
    await handlers.agent_settled({ aborted: false }, { cwd: "/root/dotfiles" });
    expect(writes).toEqual(["\x1bPtmux;\x1b\x1b]777;notify;Pi;dotfiles agent finished: \"fix notifications\"\x07\x1b\\"]);
  });

  it("does not register a handler for ui prompts", () => {
    const { handlers } = setup();
    expect(handlers.ui_prompt_start).toBeUndefined();
  });
});