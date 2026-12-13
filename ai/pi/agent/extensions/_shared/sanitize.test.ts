import { describe, it, expect } from "vitest";
import { sanitize } from "./sanitize.ts";

describe("sanitize", () => {
	it("strips C0 control characters and DEL", () => {
		expect(sanitize("Ti\x1btle\x07\n\t\r\u007fend")).toBe("Titleend");
	});

	it("replaces semicolons so OSC 777 fields can't shift", () => {
		expect(sanitize("a;b;c")).toBe("a,b,c");
	});

	it("trims surrounding whitespace", () => {
		expect(sanitize("  hello  ")).toBe("hello");
	});

	it("leaves normal text untouched", () => {
		expect(sanitize("Ready for input")).toBe("Ready for input");
	});
});