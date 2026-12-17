import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { es } from './es';
import { VIEW_IDS } from '../state';
import { TOOL_NAMES } from '../assistant/tools';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function resolve(path: string): unknown {
  let cur: unknown = es;
  for (const k of path.split('.')) {
    if (cur === null || typeof cur !== 'object' || !(k in (cur as object))) return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

function leaves(o: unknown, prefix = ''): [string, unknown][] {
  if (typeof o === 'string' || typeof o === 'function') return [[prefix, o]];
  return Object.entries(o as object).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

describe('Spanish dictionary', () => {
  const root = join(__dirname, '..');
  const files = walk(root).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.ts$/.test(f) && !f.endsWith(join('i18n', 'es.ts')));
  // only modules that can hold the dictionary: the i18n folder and files importing from it. A local `t` elsewhere
  // (a parameter or loop variable in rendering code) is not a dictionary reference.
  const importsDictionary = /from '(?:\.\.?\/)+(?:[\w-]+\/)*i18n(?:\/(?:index|es|dict))?'/;
  const inI18n = join(root, 'i18n');

  // Components read the dictionary of the current language as `t` (useT) or import `es` directly. Both are
  // checked against the Spanish reference: the English dictionary shares its keys (en.test.ts).
  it('defines every key referenced as es.* or t.* in the source', () => {
    const missing: string[] = [];
    let found = 0;
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      if (!f.startsWith(inI18n) && !importsDictionary.test(src)) continue;
      for (const m of src.matchAll(/(?<![.\w])(es|t)\.([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*)/g)) {
        found++;
        const path = m[2] as string;
        if (resolve(path) === undefined) missing.push(`${f.replace(root, '')}: ${m[1]}.${path}`);
      }
    }
    expect(found).toBeGreaterThan(100);
    expect(missing).toEqual([]);
  });

  it('has no empty strings', () => {
    const empty = leaves(es)
      .filter(([, v]) => typeof v === 'string' && v.trim() === '')
      .map(([k]) => k);
    expect(empty).toEqual([]);
  });

  it('covers every tab and every assistant tool', () => {
    for (const t of VIEW_IDS) expect(typeof es.tabs[t]).toBe('string');
    for (const t of TOOL_NAMES) {
      expect(typeof es.assistant.toolLabels[t]).toBe('string');
      expect(typeof es.assistant.toolHelp[t]).toBe('string');
    }
  });

  it('keeps the mandated wording', () => {
    expect(es.stats.meanLabel).toBe('Media ponderada por área del SPI-3 de las celdas');
    expect(es.banner.synthetic).toBe('DATOS SINTÉTICOS — valores artificiales para desarrollo; no representan condiciones reales');
    expect(es.common.partialYear(2026)).toBe('2026 (parcial)');
    expect(es.assistant.aiNotConfigured).toContain('IA no configurada en esta versión');
  });
});
