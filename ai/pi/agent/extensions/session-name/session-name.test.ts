import { describe, it, expect } from "vitest";
import setupSessionName from "./index.ts";

function setup() {
  const tools: Record<string, any> = {};
  let name: string | undefined;
  const pi = {
    registerTool: (tool: any) => { tools[tool.name] = tool; },
    setSessionName: (n: string) => { name = n; },
    getSessionName: () => name,
  };
  setupSessionName(pi as any);
  return { tools, getName: () => name };
}

describe("set_session_name tool", () => {
  it("is registered with a plain JSON schema", () => {
    const { tools } = setup();
    expect(tools.set_session_name).toBeTypeOf("object");
    expect(tools.set_session_name.parameters).toMatchObject({ type: "object", required: ["name"] });
    expect(tools.set_session_name.parameters.properties.name.type).toBe("string");
  });

  it("sets the sanitized session name when executed", async () => {
    const { tools, getName } = setup();
    const result = await tools.set_session_name.execute("call-1", { name: "  fix notifications  " });
    expect(getName()).toBe("fix notifications");
    expect(result.content[0].text).toContain("fix notifications");
  });
});