import { describe, expect, it } from 'vitest';
import {
  daysInMonth,
  initials,
  monthDatesList,
  monthLabel,
  parseList,
  shiftMonth,
  shortDate,
  titleCase,
  weekdayNames,
} from './format';

describe('format helpers', () => {
  it('formats month labels and shifts months across year boundaries', () => {
    expect(monthLabel('2026-12')).toBe('December 2026');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2027-03', -14)).toBe('2026-01');
  });

  it('computes month lengths including leap years', () => {
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2027-08')).toBe(31);
    expect(monthDatesList('2027-02')).toHaveLength(28);
    expect(monthDatesList('2027-02')[27]).toBe('2027-02-28');
  });

  it('formats calendar dates without local timezone parsing', () => {
    expect(shortDate('2026-12-01')).toBe('1 Dec 2026');
    expect(shortDate('bad')).toBe('bad');
  });

  it('parses lists, initials, weekday names and titles', () => {
    expect(parseList('CS, RET , CS, , Ops')).toEqual(['CS', 'RET', 'Ops']);
    expect(initials('Meera Raghavan')).toBe('MR');
    expect(initials('Aditya')).toBe('A');
    expect(weekdayNames([0, 6])).toEqual(['Sun', 'Sat']);
    expect(titleCase('weekly_off')).toBe('Weekly Off');
  });
});
