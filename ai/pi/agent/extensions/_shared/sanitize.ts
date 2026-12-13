/** Strip control characters, neutralize the OSC field separator, trim. */
export function sanitize(text: string): string {
	return text
		.replace(/[\x00-\x1f\x7f]/g, "")
		.replace(/;/g, ",")
		.trim();
}