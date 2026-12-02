// Ambient types for @joplin/turndown-plugin-gfm, which ships without its own
// declarations. The plugin is an array of turndown rules passed to `use()`.
declare module "@joplin/turndown-plugin-gfm" {
  const gfm: import("turndown").TurndownService.Plugin;
  export { gfm };
}
