import { describe, expect, it } from 'vitest';
import { inkOver, nameLines, veiled } from './labelText';

describe('map label text', () => {
  it('breaks long names into two balanced lines and leaves short ones alone', () => {
    expect(nameLines('Valle')).toEqual(['Valle']);
    expect(nameLines('Choluteca')).toEqual(['Choluteca']);
    expect(nameLines('Francisco Morazán')).toEqual(['Francisco', 'Morazán']);
    expect(nameLines('Gracias a Dios')).toEqual(['Gracias', 'a Dios']);
    expect(nameLines('Islas de la Bahía')).toEqual(['Islas de', 'la Bahía']);
    expect(nameLines('Departamentolargo')).toEqual(['Departamentolargo']);
  });

  it('chooses the ink that contrasts with the colour under the name', () => {
    expect(inkOver('#e0dbcf')).toBe('dark');
    expect(inkOver('#d6a058')).toBe('dark');
    expect(inkOver('#6a2810')).toBe('light');
    expect(inkOver('#1c4a85')).toBe('light');
  });

  it('takes the veil of a department out of focus into account', () => {
    expect(veiled('#ffffff', '#000000', 0)).toBe('#ffffff');
    expect(veiled('#ffffff', '#000000', 0.5)).toBe('#808080');
    expect(veiled('#102030', '#ffffff', 1)).toBe('#ffffff');
    expect(inkOver(veiled('#d6a058', '#07101a', 0.7))).toBe('light');
  });
});
