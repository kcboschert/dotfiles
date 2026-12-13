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

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { basename } from "node:path";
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

function defaultWrite(chunk: string): void {
	process.stdout.write(chunk);
}

export default function (pi: ExtensionAPI, write: (chunk: string) => void = defaultWrite): void {
	// agent_settled fires when the whole run is done (retries, compaction,
	// and queued follow-ups included). agent_end alone is not final.
	pi.on("agent_settled", async (_event, ctx) => {
		const project = projectName(ctx.cwd);
		const sessionName = pi.getSessionName();
		const body = sessionName
			? `${project} agent finished: "${sessionName}"`
			: `${project} agent finished`;
		write(notification("Pi", body));
	});
}