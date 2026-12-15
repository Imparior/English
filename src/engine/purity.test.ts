import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Layer rules (docs/ARCHITECTURE.md): engine is pure (no DOM, no clock, no Math.random) and imports only content types.
const dir = __dirname;
const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));

describe('engine purity', () => {
  for (const f of files) {
    const src = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    it(`${f} has no clock, randomness or DOM`, () => {
      expect(src).not.toMatch(/Date\.now\(|new Date\(\)|Math\.random|performance\.now|(?<![.\w])window\.|(?<![.\w])document\.|localStorage|indexedDB|navigator\./);
    });
    it(`${f} imports only engine files and content types`, () => {
      const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1] as string);
      for (const i of imports) expect(i.startsWith('./') || i === '../content/types', `${f}: ${i}`).toBe(true);
    });
  }
});
