import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Permanent regression gate for advisories found during Phase 8. The live
// CI audit remains necessary: this floor only covers advisories already known.
const lock = readFileSync(
  new URL('../../../pnpm-lock.yaml', import.meta.url),
  'utf8',
);
const floors: Record<string, string> = {
  next: '16.4.5',
  fastify: '5.12.6',
  zod: '4.6.6',
  vitest: '4.1.12',
  '@vitest/mocker': '4.1.12',
  'brace-expansion': '5.0.12',
  'source-map-js': '1.2.2',
  sharp: '0.35.5',
  vite: '7.3.7',
  effect: '3.22.1',
  minimatch: '11.0.1',
};
describe('Phase 8 dependency security regression floors', () => {
  for (const [name, floor] of Object.entries(floors)) {
    it(`${name} cannot return to the vulnerable release range`, () => {
      const versions = [
        ...lock.matchAll(/^ {2}'?([^\s]+?)@(\d+\.\d+\.\d+)'?:$/gm),
      ]
        .filter((match) => match[1] === name)
        .map((match) => match[2]!);
      expect(versions.length).toBeGreaterThan(0);
      const minimum = floor.split('.').map(Number);
      for (const version of versions) {
        const parts = version.split('.').map(Number);
        const difference = parts.map((part, index) => part - minimum[index]!);
        expect(
          difference.find((part) => part !== 0) ?? 0,
        ).toBeGreaterThanOrEqual(0);
      }
    });
  }
});

describe.each(['web', 'admin'])('%s image matcher input boundary', (app) => {
  it('passes a trusted pattern to the embedded compiler for different URL subjects', () => {
    const load = createRequire(
      new URL('../../../apps/' + app + '/package.json', import.meta.url),
    );
    const compiler = load('next/dist/compiled/picomatch');
    const helper = load('next/dist/shared/lib/match-local-pattern');
    const calls: string[] = [];
    const original = compiler.makeRe;
    try {
      compiler.makeRe = (pattern: string, ...options: unknown[]) => {
        calls.push(pattern);
        return original(pattern, ...options);
      };
      for (const pathname of ['/photos/student.png', '/photos/second.png'])
        expect(
          helper.hasLocalMatch([{ pathname: '**', search: '' }], pathname),
        ).toBe(true);
      expect(calls).toEqual(['**', '**']);
    } finally {
      compiler.makeRe = original;
    }
  });
});
