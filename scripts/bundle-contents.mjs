// ASAR paths and the unpacked tree both use forward slashes on either platform.
export function assertBundleEntries(entries, macOS, declaresSharp) {
  const platform = macOS ? 'darwin-arm64' : 'win32-x64';
  const allowed = declaresSharp ? new Set(['sharp-' + platform, 'sharp-libvips-' + platform]) : new Set();
  const forbidden = [
    /(?:^|\/)@electron-internal(?:\/|$)/,
    /(?:^|\/)node_modules\/typescript(?:\/|$)/,
    ...(macOS
      ? [/\.dll$/i, /(?:^|\/)kit-protected-local-win32-x64(?:\/|$)/, /win32-x64.*\.node$/i, /linux-.*\.node$/i]
      : [/\.dylib$/i, /(?:^|\/)kit-protected-local-darwin-arm64(?:\/|$)/, /darwin-arm64.*\.node$/i, /linux-.*\.node$/i]),
  ];
  for (const entry of entries) {
    for (const [, name] of entry.matchAll(/(?:^|\/)@img\/(sharp-[^/]*)/g)) {
      if (!allowed.has(name)) throw new Error('Unexpected Sharp package in Electron bundle: ' + entry);
    }
    if (forbidden.some(pattern => pattern.test(entry))) {
      throw new Error('Unexpected contaminated payload entry in Electron bundle: ' + entry);
    }
  }
}
