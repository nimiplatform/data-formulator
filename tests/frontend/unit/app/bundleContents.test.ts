// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { assertBundleEntries } from '../../../../scripts/bundle-contents.mjs';

describe.each([
  { mac: true, own: 'darwin-arm64', other: 'win32-x64', foreignLib: 'lib.dll' },
  { mac: false, own: 'win32-x64', other: 'darwin-arm64', foreignLib: 'lib.dylib' },
])('package contents for $own', ({ mac, own, other, foreignLib }) => {
  const binary = (name: string) => 'node_modules/@img/sharp-' + name + '/lib/sharp.node';
  const vips = (name: string) => 'node_modules/@img/sharp-libvips-' + name + '/README.md';

  it('accepts both native packages for the declared target', () => {
    expect(() => assertBundleEntries([binary(own), vips(own), 'node_modules/@img/colour/index.js'], mac, true)).not.toThrow();
  });
  it('rejects undeclared, foreign, nested, and near-match packages', () => {
    for (const path of [binary(own), vips(own)]) {
      expect(() => assertBundleEntries([path], mac, false)).toThrow();
    }
    for (const path of [binary(other), vips(other), vips(own + '-extra'), binary('linux-x64'),
      'node_modules/@img/sharp-' + own + '/' + vips(other), foreignLib, 'node_modules/typescript/index.js',
      '@electron-internal/core', 'kit-protected-local-' + other + '/binding.node']) {
      expect(() => assertBundleEntries([path], mac, true)).toThrow();
    }
  });
});
