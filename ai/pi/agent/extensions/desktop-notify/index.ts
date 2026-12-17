/**
 * Pi Desktop Notify
 *
 * Sends a desktop notification (OSC 777) when the agent run settles and
 * Pi is ready for input.
 *
 * Why tmux-wrapped: the terminal chain is WezTerm > tmux > podman > Pi.
 * tmux swallows plain OSC 777; only the DCS passthrough envelope
 * (ESC P tmux; <payload with every ESC doubled> ESC \) reaches WezTerm.
 * Verified: the wrapped form notifies inside and outside tmux.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { basename, dirname } from "node:path";
import { sanitize } from "../_shared/sanitize.ts";

/** Raw OSC 777 notification sequence (BEL-terminated), inputs sanitized. */
export function osc777(title: string, body: string): string {
	return `\x1b]777;notify;${sanitize(title)};${sanitize(body)}\x07`;
}

/** Wrap a sequence in tmux's DCS passthrough envelope, doubling inner ESCs. */
export function tmuxPassthrough(sequence: string): string {
	return `\x1bPtmux;${sequence.replace(/\x1b/g, "\x1b\x1b")}\x1b\\`;
}

/** The full sequence to write for one notification. */
export function notification(title: string, body: string): string {
	return tmuxPassthrough(osc777(title, body));
}

/** Last path segment of a cwd, used as the project name in notifications. */
export function projectName(cwd: string): string {
	const name = basename(cwd);
	return name === "" ? cwd : name;
}

/**
 * True when this session is a subagent session spawned by pi-subagents.
 *
 * Pi core has no subagent-specific flag: the session header's `parentSession`
 * is also set for /fork and /clone, which should keep notifying. pi-subagents
 * writes child transcripts into a directory named `tasks` — nested under the
 * parent session's basename, or under a temp dir when the parent is not
 * persisted — so the session file's parent directory is the reliable marker.
 *
 * NOTE: this detection is specific to the @gotgenes/pi-subagents plugin's
 * on-disk layout. Other subagent mechanisms would not be detected here.
 */
export function isSubagentSession(ctx: ExtensionContext): boolean {
	const file = ctx.sessionManager.getSessionFile();
	if (file === undefined) return false;
	return basename(dirname(file)) === "tasks";
}

const NAME_SYSTEM_PROMPT =
	"Generate a short title (2-5 words) for the coding task in the user's message. " +
	"Reply with only the title — no quotes, no punctuation, no explanation.";

/** Join the text blocks of a model response. */
export function responseText(content: Array<{ type: string; text?: string }>): string {
	return content
		.filter((c) => c.type === "text")
		.map((c) => c.text ?? "")
		.join(" ")
		.trim();
}

/** Text of a user message's content, which may be a string or content blocks. */
export function userMessageText(content: string | Array<{ type: string; text?: string }>): string {
	if (typeof content === "string") return content.trim();
	return responseText(content);
}

/** Text of the session's first user message, or undefined if there is none. */
export function firstUserMessageText(sessionManager: any): string | undefined {
	const entries = sessionManager?.getBranch?.() ?? [];
	for (const entry of entries) {
		if (entry?.type === "message" && entry.message?.role === "user") {
			const text = userMessageText(entry.message.content);
			if (text !== "") return text;
		}
	}
	return undefined;
}

/** Ask the active model for a short session title. Returns undefined on any failure. */
export async function generateSessionName(ctx: ExtensionContext, prompt: string): Promise<string | undefined> {
	if (!ctx.model) return undefined;
	const response = await ctx.modelRegistry.complete(ctx.model, {
		systemPrompt: NAME_SYSTEM_PROMPT,
		messages: [{ role: "user", content: [{ type: "text", text: prompt }], timestamp: Date.now() }],
	});
	if (response.stopReason === "aborted") return undefined;
	const text = responseText(response.content ?? []);
	return text === "" ? undefined : sanitize(text);
}

function defaultWrite(chunk: string): void {
	process.stdout.write(chunk);
}

export default function (pi: ExtensionAPI, write: (chunk: string) => void = defaultWrite): void {
	// agent_settled fires when the whole run is done (retries, compaction,
	// and queued follow-ups included). agent_end alone is not final.
	pi.on("agent_settled", async (_event, ctx) => {
		// Subagent runs settle in their own child sessions; only the root
		// session's runs should notify.
		if (isSubagentSession(ctx)) return;
		const project = projectName(ctx.cwd);
		const sessionName = pi.getSessionName();
		const body = sessionName
			? `${project} agent finished: "${sessionName}"`
			: `${project} agent finished`;
		write(notification("Pi", body));
	});

	// Name the session deterministically on the first user turn. This runs as
	// code, not as a request to the LLM, so it happens every time. Awaited so
	// the name is set before the run settles and the first notification carries it.
	pi.on("before_agent_start", async (event, ctx) => {
		if (event.messageType !== "user") return;
		if (pi.getSessionName()) return;
		try {
			// Prefer the session's first user message (the original task) so
			// resumed sessions are named for what they're about, not the new turn.
			const prompt = firstUserMessageText(ctx.sessionManager) ?? event.prompt;
			const title = await generateSessionName(ctx, prompt);
			if (title) pi.setSessionName(title);
		} catch {
			// A naming failure must never break the run.
		}
	});
}
