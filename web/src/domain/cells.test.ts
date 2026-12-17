import { describe, expect, it } from 'vitest';
import { classesFor } from './cells';
import { tinyPackage } from '../__fixtures__/tiny';

describe('map classes', () => {
  it('uses the classes computed by the engine, not the display-rounded values', async () => {
    const pkg = await tinyPackage();
    const date = pkg.values.spc03.dates[0] as string;
    // A display value of -1.000 could come from -0.9996 (near normal) or -1.0004 (drier): only the engine knows.
    pkg.values.spc03.values[0] = [-1.0, -1.0];
    pkg.values.spc03.classes[0] = [3, 2];
    expect(Array.from(classesFor(pkg, 'spc03', date))).toEqual([3, 2]);
  });

  it('marks missing cells and unknown dates as no data (-1), never as a class', async () => {
    const pkg = await tinyPackage();
    const d1 = pkg.values.spc03.dates[1] as string;
    expect(classesFor(pkg, 'spc03', d1)[0]).toBe(-1);
    expect(Array.from(classesFor(pkg, 'spc03', '1900-01-01'))).toEqual([-1, -1]);
  });
});
