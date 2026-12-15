// Lints whatever unit files exist. While the pack is partial, references to constructions of units that are
// not written yet (ids from docs/SYLLABUS.md) and the global topic mix are tolerated; the full pack is strict.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadPack } from './data';
import { lintContent, lintErrors, validateShape } from '.';

const syllabus = readFileSync('docs/SYLLABUS.md', 'utf8').split('\n')
  .map((l) => l.split('|')[2]?.trim()).filter((x): x is string => !!x && /^[a-z0-9-]+$/.test(x) && x !== 'id');

describe('authored pack', () => {
  const pack = loadPack();
  const have = new Set(pack.constructions.map((c) => c.id));
  const missing = syllabus.filter((id) => !have.has(id));
  const partial = missing.length > 0;
  it('has only syllabus constructions', () => {
    for (const c of pack.constructions) expect(syllabus, c.id).toContain(c.id);
  });
  it('passes schema', () => {
    expect(validateShape(pack)).toEqual([]);
  });
  it('passes lint', () => {
    let errs = lintErrors(lintContent(pack, { requireAllUnits: false, minExamplesForMix: partial ? 1e9 : 20 }));
    if (partial) errs = errs.filter((e) => !(['prereq-missing', 'confused-missing'].includes(e.code) && missing.some((m) => e.message.includes(m))));
    expect(errs.map((e) => `${e.code} ${e.id ?? ''} ${e.message}`)).toEqual([]);
  });
  it('is complete when all units exist', () => {
    if (partial) return;
    expect(pack.constructions.length).toBe(60);
    expect(pack.examples.length).toBeGreaterThanOrEqual(300);
  });
});
