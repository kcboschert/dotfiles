/**
 * pi-tui-stub.mjs — Test stand-in for @earendil-works/pi-tui.
 *
 * Pi bundles its own packages; the real module is not resolvable outside the
 * harness, so index.test.ts hooks this specifier to here. The key helpers use
 * a simple convention the tests drive directly: the data string equals the key
 * name for a press, and "release" marks a key release.
 */

export function isKeyRelease(data) {
  return data === "release";
}

export function matchesKey(data, key) {
  return data === key;
}
