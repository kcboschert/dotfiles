/**
 * Pi Session Name
 *
 * Registers the set_session_name tool so the agent can give the current
 * session a short descriptive name (2-5 words). The name shows in the
 * session selector and in desktop notifications.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { sanitize } from "../_shared/sanitize.ts";

export default function (pi: ExtensionAPI): void {
	pi.registerTool({
		name: "set_session_name",
		label: "Set session name",
		description:
			"Set a short, descriptive name for the current session (2-5 words). " +
			"The name appears in the session selector and in desktop notifications.",
		promptGuidelines: [
			"Use set_session_name at the start of a task to give the session a short descriptive name (2-5 words).",
		],
		parameters: {
			type: "object",
			properties: {
				name: {
					type: "string",
					description: "Short task name, 2-5 words (e.g. 'fix desktop notifications')",
				},
			},
			required: ["name"],
		},
		async execute(_toolCallId, params) {
			const name = sanitize(params.name);
			pi.setSessionName(name);
			return { content: [{ type: "text", text: `Session named: ${name}` }] };
		},
	});
}