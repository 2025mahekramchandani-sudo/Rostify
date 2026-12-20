/* eslint-env vitest */
const { monthDates, weekday } = require('../src/utils/dates');
const { runScheduler, buildRequirements, shiftOverlap } = require('../src/services/scheduler.service');
const { validate, summarize } = require('../src/services/validation.service');
const { buildCoverage } = require('../src/services/coverage.service');
const { buildCtx, workingFor, processOf, oid } = require('./helpers/ctx');

const MONTH = '2027-03';
const DATES = monthDates(MONTH);
const MON_SAT = [1, 2, 3, 4, 5, 6];
const MON_FRI = [1, 2, 3, 4, 5];
const ALL = [0, 1, 2, 3, 4, 5, 6];
const SUNDAYS = DATES.filter((date) => weekday(date) === 0);
const WEEKDAYS = DATES.filter((date) => weekday(date) >= 1 && weekday(date) <= 5);

const entriesFor = (result, employeeKeyOrId, ctx) => {
  const employee = ctx._keys.employeeByKey.get(employeeKeyOrId);
  const id = employee ? String(employee._id) : employeeKeyOrId;
  return result.entries.filter((entry) => String(entry.employee) === id);
};

describe('Scheduling engine scenarios', () => {
  describe('Scenario 1 — single-resource brand', () => {
    const ctx = buildCtx({
      month: MONTH,
      brands: [{ key: 'B1', code: 'B-SAF', operatingDays: MON_SAT, closedOnPublicHolidays: true }],
      processes: [{ key: 'CS', brand: 'B1', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 }],
      employees: [{ key: 'E1', empId: 'EMP-001', name: 'Aditya Kulkarni', skills: ['CS'], weeklyOffDays: [0] }],
      allocations: [{ employee: 'E1', process: 'CS' }],
    });
    const target = processOf(ctx, 'CS');

    it('starts from a clean, deterministic set of requirements (Mon–Sat only)', () => {
      const requirements = buildRequirements(ctx, DATES);
      const expected = DATES.filter((date) => weekday(date) !== 0);
      expect(requirements.map((req) => req.date)).toEqual(expected);
      expect(requirements.every((req) => req.required === 1)).toBe(true);
      expect(requirements.some((req) => req.date === '2027-03-07')).toBe(false); // Sunday
    });

    it('covers every operating day with the single allocated owner and leaves Sundays as weekly off', () => {
      const result = runScheduler(ctx);
      expect(result.unsatisfied).toEqual([]);
      expect(result.notes).toEqual([]);

      const working = result.entries.filter((entry) => entry.status === 'working');
      expect(working).toHaveLength(27); // 31 days - 4 Sundays
      for (const entry of working) {
        expect(String(entry.process)).toBe(String(target._id));
        expect(entry.workloadUnits).toBe(4);
        expect(entry.source).toBe('engine');
      }
      for (const sunday of SUNDAYS) {
        const entry = entriesFor(result, 'E1', ctx).find((row) => row.date === sunday);
        expect(entry.status).toBe('weekly_off');
      }
    });

    it('produces a fully covered roster with no critical conflicts', () => {
      const result = runScheduler(ctx);
      const coverage = buildCoverage(ctx, result.entries, DATES);
      expect(coverage.summary.pct).toBe(100);
      expect(coverage.summary.gaps).toBe(0);
      const conflicts = validate(ctx, result.entries);
      expect(conflicts.filter((item) => item.severity === 'critical')).toEqual([]);
    });

    it('is deterministic: identical input produces identical output', () => {
      const a = runScheduler(ctx);
      const b = runScheduler(ctx);
      expect(a.entries).toEqual(b.entries);
      expect(a.unsatisfied).toEqual(b.unsatisfied);
      expect(a.notes).toEqual(b.notes);
    });

    it('when the owner is on approved leave, those days are reported as unsatisfied and flagged critical', () => {
      const leaveCtx = buildCtx({
        month: MONTH,
        brands: [{ key: 'B1', code: 'B-SAF', operatingDays: MON_SAT, closedOnPublicHolidays: true }],
        processes: [{ key: 'CS', brand: 'B1', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 }],
        employees: [{ key: 'E1', empId: 'EMP-001', name: 'Aditya Kulkarni', skills: ['CS'], weeklyOffDays: [0] }],
        allocations: [{ employee: 'E1', process: 'CS' }],
        leaves: [{ employee: 'E1', startDate: '2027-03-10', endDate: '2027-03-11' }],
      });
      const result = runScheduler(leaveCtx);
      expect(result.unsatisfied).toHaveLength(2);
      expect(result.unsatisfied.map((item) => item.date)).toEqual(['2027-03-10', '2027-03-11']);
      expect(result.unsatisfied.every((item) => item.missing === 1 && item.processCode === 'CS')).toBe(true);
      expect(result.unsatisfied[0].blockers).toEqual([]); // no other allocated resource exists

      for (const date of ['2027-03-10', '2027-03-11']) {
        const entry = entriesFor(result, 'E1', leaveCtx).find((row) => row.date === date);
        expect(entry.status).toBe('leave');
        expect(workingFor(leaveCtx, result, 'E1', date)).toEqual([]);
      }

      const conflicts = validate(leaveCtx, result.entries);
      const critical = conflicts.filter((item) => item.severity === 'critical');
      expect(critical).toHaveLength(2);
      expect(critical.every((item) => item.type === 'no_coverage')).toBe(true);
      expect(critical[0].message).toContain('No coverage for CS');
      expect(critical[0].suggestion).toContain('No allocated backup');
    });

    it('uses an allocated backup when the owner is on leave, and suggests that backup when a gap is manual', () => {
      const backupCtx = buildCtx({
        month: MONTH,
        brands: [{ key: 'B1', code: 'B-SAF', operatingDays: MON_SAT, closedOnPublicHolidays: true }],
        processes: [{ key: 'CS', brand: 'B1', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 }],
        employees: [
          { key: 'E1', empId: 'EMP-001', name: 'Aditya Kulkarni', skills: ['CS'], weeklyOffDays: [0] },
          { key: 'E2', empId: 'EMP-002', name: 'Riya Sharma', skills: ['CS'], weeklyOffDays: [0] },
        ],
        allocations: [
          { employee: 'E1', process: 'CS' },
          { employee: 'E2', process: 'CS' },
        ],
        leaves: [{ employee: 'E1', startDate: '2027-03-10', endDate: '2027-03-10' }],
      });
      const result = runScheduler(backupCtx);
      expect(result.unsatisfied).toEqual([]);
      const cover = workingFor(backupCtx, result, 'E2', '2027-03-10');
      expect(cover).toHaveLength(1);
      expect(result.entries.filter((entry) => entry.date === '2027-03-10' && entry.status === 'working')).toHaveLength(1);

      // Weekly offs stay jointly safe: on days the brand operates, E1 and E2 are never both off.
      // (Both are marked weekly_off on Sundays because the brand is closed and Sunday is their preferred off.)
      const e1 = entriesFor(result, 'E1', backupCtx);
      const e2 = entriesFor(result, 'E2', backupCtx);
      const bothOff = e1
        .filter((entry) => entry.status === 'weekly_off' && e2.find((row) => row.date === entry.date)?.status === 'weekly_off')
        .map((entry) => entry.date);
      expect(bothOff.filter((date) => weekday(date) !== 0)).toEqual([]);
      expect(bothOff).toEqual(SUNDAYS); // all four Sundays are common rest days (brand closed)
      expect(validate(backupCtx, result.entries).filter((item) => item.severity === 'critical')).toEqual([]);

      // Remove the backup's assignment manually: validation should name E2 as the eligible backup.
      const gapEntries = result.entries
        .filter((entry) => !(String(entry.employee) === String(backupCtx._keys.employeeByKey.get('E2')._id) && entry.date === '2027-03-10'))
        .concat([{ date: '2027-03-10', employee: String(backupCtx._keys.employeeByKey.get('E2')._id), status: 'unassigned', process: null, brand: null, workloadUnits: 0 }]);
      const gapConflicts = validate(backupCtx, gapEntries);
      const gap = gapConflicts.find((item) => item.type === 'no_coverage');
      expect(gap).toBeTruthy();
      expect(gap.suggestion).toContain('Riya Sharma');
      expect(gap.suggestion).toContain('8 units free');
      expect(summarize(gapConflicts).critical).toBe(1);
    });
  });

  describe('Scenario 2 — multi-resource brand with shared processes', () => {
    const ctx = buildCtx({
      month: MONTH,
      brands: [{ key: 'B2', code: 'B-POO', operatingDays: MON_FRI, closedOnPublicHolidays: false, resourceModel: 'multi' }],
      processes: [{ key: 'CS', brand: 'B2', code: 'CS', skillsRequired: ['CS'], minStaffing: 2, workloadUnits: 4 }],
      employees: [
        { key: 'E1', empId: 'EMP-001', name: 'Meera Joshi', skills: ['CS'], weeklyOffDays: [0] },
        { key: 'E2', empId: 'EMP-002', name: 'Tanvi Shah', skills: ['CS'], weeklyOffDays: [0] },
        { key: 'E3', empId: 'EMP-003', name: 'Dev Malhotra', skills: ['CS'], weeklyOffDays: [0] },
      ],
      allocations: [
        { employee: 'E1', process: 'CS' },
        { employee: 'E2', process: 'CS' },
        { employee: 'E3', process: 'CS' },
      ],
    });

    it('assigns exactly the required two people each operating day without double counting anyone', () => {
      const result = runScheduler(ctx);
      expect(result.unsatisfied).toEqual([]);
      expect(result.requirements).toHaveLength(WEEKDAYS.length);

      for (const date of WEEKDAYS) {
        const working = result.entries.filter((entry) => entry.date === date && entry.status === 'working');
        expect(working).toHaveLength(2);
        const distinct = new Set(working.map((entry) => String(entry.employee)));
        expect(distinct.size).toBe(2);
      }
      expect(result.entries.filter((entry) => entry.status === 'working')).toHaveLength(WEEKDAYS.length * 2);
    });

    it('places one weekly off per employee per week (closed-day Sundays count as rest; operating days never lose coverage)', () => {
      const result = runScheduler(ctx);
      // Each employee rests on all four Sundays (closed days); there are no full weeks without one.
      for (const key of ['E1', 'E2', 'E3']) {
        const rows = entriesFor(result, key, ctx);
        expect(rows.filter((entry) => entry.status === 'weekly_off')).toHaveLength(4);
        expect(rows.filter((entry) => entry.status === 'weekly_off').map((entry) => entry.date)).toEqual(SUNDAYS);
        for (const date of WEEKDAYS) {
          const status = rows.find((entry) => entry.date === date).status;
          expect(['working', 'unassigned']).toContain(status);
        }
      }
      // Sundays: brand is closed, everyone is off.
      for (const sunday of SUNDAYS) {
        const rows = result.entries.filter((entry) => entry.date === sunday);
        expect(rows).toHaveLength(3);
        expect(rows.every((entry) => entry.status === 'weekly_off')).toBe(true);
        expect(rows.some((entry) => entry.status === 'working')).toBe(false);
      }
      // Operating days: nobody is given a planned off, so two people always work and the third is unassigned.
      expect(result.entries.filter((row) => row.status === 'weekly_off' && weekday(row.date) !== 0)).toEqual([]);
      expect(result.entries.filter((row) => row.status === 'working')).toHaveLength(WEEKDAYS.length * 2);
      // 23 weekday surplus slots (one of three people idle each weekday) + 4 closed Saturdays × 3 people.
      expect(result.entries.filter((row) => row.status === 'unassigned')).toHaveLength(WEEKDAYS.length + 12);
      const conflicts = validate(ctx, result.entries);
      expect(conflicts.filter((item) => item.severity === 'critical')).toEqual([]);
      expect(conflicts.filter((item) => item.type === 'weekly_off_gap')).toEqual([]);
    });

    it('balances total assignments across the three specialists', () => {
      const result = runScheduler(ctx);
      const counts = ['E1', 'E2', 'E3'].map(
        (key) => entriesFor(result, key, ctx).filter((entry) => entry.status === 'working').length
      );
      const total = counts.reduce((sum, count) => sum + count, 0);
      expect(total).toBe(WEEKDAYS.length * 2);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(2);
    });

    it('scales coverage when minimum staffing is raised beyond the available pool', () => {
      const tight = buildCtx({
        month: MONTH,
        brands: [{ key: 'B2', code: 'B-POO', operatingDays: MON_FRI, closedOnPublicHolidays: false }],
        processes: [{ key: 'CS', brand: 'B2', code: 'CS', skillsRequired: ['CS'], minStaffing: 3, workloadUnits: 4 }],
        employees: [
          { key: 'E1', empId: 'EMP-001', name: 'Meera Joshi', skills: ['CS'], weeklyOffDays: [0] },
          { key: 'E2', empId: 'EMP-002', name: 'Tanvi Shah', skills: ['CS'], weeklyOffDays: [0] },
        ],
        allocations: [
          { employee: 'E1', process: 'CS' },
          { employee: 'E2', process: 'CS' },
        ],
        leaves: [{ employee: 'E2', startDate: '2027-03-09', endDate: '2027-03-09' }],
      });
      const result = runScheduler(tight);
      // Every weekday is short by one (3 needed, 2 employed); 9 March is short by two when E2 is on leave.
      expect(result.unsatisfied).toHaveLength(WEEKDAYS.length);
      const shortfall = result.unsatisfied.filter((item) => item.date === '2027-03-09');
      expect(shortfall).toHaveLength(1);
      expect(shortfall[0]).toMatchObject({ required: 3, assigned: 1, missing: 2 });
      expect(shortfall[0].blockers).toEqual([]); // the only other person (E2) is unavailable, so nobody is an eligible blocker
      // Nobody can be spared on an operating day: 0 weekly offs Monday–Friday, every day is short by one.
      expect(result.entries.filter((entry) => entry.status === 'weekly_off' && weekday(entry.date) !== 0)).toHaveLength(0);
      const offDates = result.entries.filter((entry) => entry.status === 'weekly_off').map((entry) => entry.date);
      expect(offDates).toHaveLength(SUNDAYS.length * 2); // both people rest on all four Sundays
      expect([...new Set(offDates)]).toEqual(SUNDAYS);
      expect(result.unsatisfied).toHaveLength(WEEKDAYS.length);
      const conflicts = validate(tight, result.entries);
      expect(conflicts.filter((item) => item.type === 'coverage_gap')).toHaveLength(WEEKDAYS.length);
      const shortDay = conflicts.find((item) => item.type === 'coverage_gap' && item.date === '2027-03-09');
      expect(shortDay.message).toContain('on 2027-03-09: 1/3');
      expect(conflicts.some((item) => item.type === 'weekly_off_gap')).toBe(false); // Sundays still count as the weekly rest day
    });
  });

  describe('Scenario 3 — one employee, several processes (no double counting, capacity respected)', () => {
    const baseFixture = {
      month: MONTH,
      brands: [{ key: 'B3', operatingDays: ALL, closedOnPublicHolidays: false }],
      processes: [
        { key: 'CS', brand: 'B3', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 },
        { key: 'ACC', brand: 'B3', code: 'ACC', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 },
        { key: 'RET', brand: 'B3', code: 'RET', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 },
      ],
      employees: [
        { key: 'E1', empId: 'EMP-001', name: 'Mohit Agarwal', skills: ['CS'], weeklyOffDays: [], maxDailyWorkload: 8 },
        { key: 'E2', empId: 'EMP-002', name: 'Riya Sharma', skills: ['CS'], weeklyOffDays: [], maxDailyWorkload: 8 },
      ],
      allocations: [
        { employee: 'E1', process: 'CS' },
        { employee: 'E1', process: 'ACC' },
        { employee: 'E1', process: 'RET' },
        { employee: 'E2', process: 'RET' },
      ],
      rules: { minWeeklyOffs: 0, allowMultipleProcessesPerDay: true, defaultMaxDailyWorkload: 8 },
    };

    it('never assigns the same employee twice to one process on one day and keeps each day within capacity', () => {
      const ctx = buildCtx(baseFixture);
      const result = runScheduler(ctx);
      expect(result.unsatisfied).toEqual([]);

      const seen = new Set();
      const unitsByEmployeeDate = new Map();
      for (const entry of result.entries.filter((row) => row.status === 'working')) {
        const slot = `${entry.employee}|${entry.process}|${entry.date}`;
        expect(seen.has(slot)).toBe(false);
        seen.add(slot);
        const key = `${entry.employee}|${entry.date}`;
        unitsByEmployeeDate.set(key, (unitsByEmployeeDate.get(key) || 0) + entry.workloadUnits);
      }
      for (const units of unitsByEmployeeDate.values()) expect(units).toBeLessThanOrEqual(8);

      // E1 is the only person allocated to CS and ACC (2 x 4 = 8 units), E2 covers RET (E1 is full).
      const e1 = ctx._keys.employeeByKey.get('E1');
      const e2 = ctx._keys.employeeByKey.get('E2');
      const ret = processOf(ctx, 'RET');
      for (const date of DATES) {
        expect(workingFor(ctx, result, 'E1', date)).toHaveLength(2);
        expect(workingFor(ctx, result, 'E2', date)).toHaveLength(1);
        expect(String(workingFor(ctx, result, 'E2', date)[0].process)).toBe(String(ret._id));
      }
      for (const date of DATES) {
        for (const key of [e1._id, e2._id]) {
          const daily = result.entries.filter((row) => row.status === 'working' && String(row.employee) === String(key) && row.date === date);
          const units = daily.reduce((sum, row) => sum + row.workloadUnits, 0);
          expect(units).toBeLessThanOrEqual(8);
        }
      }
      expect(result.entries.filter((row) => row.status === 'working')).toHaveLength(DATES.length * 3);
      expect(validate(ctx, result.entries).filter((item) => item.severity === 'critical')).toEqual([]);
    });

    it('reports a capacity block instead of over-allocating when there is no second resource', () => {
      const ctx = buildCtx({
        ...baseFixture,
        allocations: [
          { employee: 'E1', process: 'CS' },
          { employee: 'E1', process: 'ACC' },
          { employee: 'E1', process: 'RET' },
        ],
      });
      const result = runScheduler(ctx);
      expect(result.unsatisfied).toHaveLength(DATES.length);
      for (const unmet of result.unsatisfied) {
        expect(unmet.missing).toBe(1);
        expect(unmet.blockers).toHaveLength(1);
        expect(unmet.blockers[0].reason).toMatch(/daily capacity reached \(8\/8 units\)/);
      }
      // Two assignments (8 units) per day at most, never three (12 units).
      for (const date of DATES) {
        const rows = workingFor(ctx, result, 'E1', date);
        expect(rows).toHaveLength(2);
        expect(rows.reduce((sum, row) => sum + row.workloadUnits, 0)).toBe(8);
      }
      const conflicts = validate(ctx, result.entries);
      expect(conflicts.some((item) => item.type === 'capacity_exceeded')).toBe(false);
      expect(conflicts.filter((item) => item.type === 'no_coverage')).toHaveLength(DATES.length);
    });

    it('honours the single-process-per-day rule when multiple processes per day are disabled', () => {
      const ctx = buildCtx({
        ...baseFixture,
        rules: { minWeeklyOffs: 0, allowMultipleProcessesPerDay: false, defaultMaxDailyWorkload: 8 },
      });
      const result = runScheduler(ctx);
      // E1 only has one CS skill set, so CS can never be covered on a day where E1 already took ACC.
      for (const date of DATES) {
        expect(workingFor(ctx, result, 'E1', date)).toHaveLength(1);
      }
      const csShortfalls = result.unsatisfied.filter((item) => item.processCode === 'CS');
      expect(csShortfalls).toHaveLength(DATES.length);
      expect(
        csShortfalls.every((item) => item.blockers.some((blocker) => blocker.reason === 'already scheduled to another process today'))
      ).toBe(true);
      // E2 still covers RET on every day E2 is not on a weekly off.
      const e2Working = workingFor(ctx, result, 'E1', DATES[0]); // sanity: E1 assigned once
      expect(e2Working).toHaveLength(1);
      const ret = processOf(ctx, 'RET');
      const e2OffDates = new Set(
        entriesFor(result, 'E2', ctx)
          .filter((entry) => entry.status === 'weekly_off')
          .map((entry) => entry.date)
      );
      for (const date of DATES) {
        const rows = workingFor(ctx, result, 'E2', date);
        if (e2OffDates.has(date)) expect(rows).toEqual([]);
        else {
          expect(rows).toHaveLength(1);
          expect(String(rows[0].process)).toBe(String(ret._id));
        }
      }
    });

    it('ignores overlapping shifts when processes define shift windows that collide', () => {
      const ctx = buildCtx({
        ...baseFixture,
        rules: { minWeeklyOffs: 0, allowMultipleProcessesPerDay: true, defaultMaxDailyWorkload: 8 },
        allocations: [
          { employee: 'E1', process: 'CS' },
          { employee: 'E1', process: 'ACC' },
        ],
      });
      const morning = { ...processOf(ctx, 'CS'), shiftStart: '09:00', shiftEnd: '13:00' };
      const overlapping = { ...processOf(ctx, 'ACC'), shiftStart: '12:00', shiftEnd: '16:00' };
      const adjacent = { ...processOf(ctx, 'ACC'), shiftStart: '13:00', shiftEnd: '17:00' };
      expect(shiftOverlap(morning, overlapping)).toBe(true);
      expect(shiftOverlap(morning, adjacent)).toBe(false);
      expect(shiftOverlap(morning, { shiftStart: '', shiftEnd: '' })).toBe(false);
    });
  });

  describe('Scenario 4 — Sunday and holiday operations', () => {
    const alwaysOn = { key: 'B4', code: 'B-NIM', operatingDays: ALL, closedOnPublicHolidays: false, resourceModel: 'multi' };

    it('covers Sundays when the brand operates 7 days; offs land on each person’s preferred day', () => {
      const ctx = buildCtx({
        month: MONTH,
        brands: [alwaysOn],
        processes: [{ key: 'CS', brand: 'B4', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 }],
        employees: [
          { key: 'E1', empId: 'EMP-017', name: 'Priya Nair', skills: ['CS'], weeklyOffDays: [0] }, // Sunday
          { key: 'E2', empId: 'EMP-018', name: 'Neha Kulkarni', skills: ['CS'], weeklyOffDays: [3] }, // Wednesday
        ],
        allocations: [
          { employee: 'E1', process: 'CS' },
          { employee: 'E2', process: 'CS' },
        ],
      });
      const requirements = buildRequirements(ctx, DATES);
      expect(requirements).toHaveLength(31);
      expect(requirements.filter((req) => weekday(req.date) === 0)).toHaveLength(4);

      const result = runScheduler(ctx);
      expect(result.unsatisfied).toEqual([]);
      expect(result.notes).toEqual([]);

      // Every calendar day is covered by exactly one person.
      for (const date of DATES) {
        const working = result.entries.filter((entry) => entry.date === date && entry.status === 'working');
        expect(working).toHaveLength(1);
      }
      // E1 rests on Sundays, E2 covers them; E2 rests on Wednesdays, E1 covers them.
      for (const sunday of SUNDAYS) {
        expect(entriesFor(result, 'E1', ctx).find((entry) => entry.date === sunday).status).toBe('weekly_off');
        expect(workingFor(ctx, result, 'E2', sunday)).toHaveLength(1);
      }
      const wednesdays = DATES.filter((date) => weekday(date) === 3);
      for (const wednesday of wednesdays) {
        expect(entriesFor(result, 'E2', ctx).find((entry) => entry.date === wednesday).status).toBe('weekly_off');
        expect(workingFor(ctx, result, 'E1', wednesday)).toHaveLength(1);
      }
      const coverage = buildCoverage(ctx, result.entries, DATES);
      expect(coverage.summary.pct).toBe(100);
      const conflicts = validate(ctx, result.entries);
      expect(conflicts.filter((item) => item.severity === 'critical')).toEqual([]);
      expect(conflicts.filter((item) => item.type === 'weekly_off_gap')).toEqual([]);
    });

    it('protects coverage over weekly offs when only one person is available on a 7-day brand', () => {
      const ctx = buildCtx({
        month: MONTH,
        brands: [alwaysOn],
        processes: [{ key: 'CS', brand: 'B4', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 }],
        employees: [{ key: 'E1', empId: 'EMP-017', name: 'Priya Nair', skills: ['CS'], weeklyOffDays: [0] }],
        allocations: [{ employee: 'E1', process: 'CS' }],
      });
      const result = runScheduler(ctx);
      expect(result.unsatisfied).toEqual([]);
      expect(result.entries.filter((entry) => entry.status === 'working')).toHaveLength(31);
      expect(result.entries.filter((entry) => entry.status === 'weekly_off')).toHaveLength(0);
      expect(result.notes.some((note) => note.includes('weekly off not scheduled in week'))).toBe(true);

      const conflicts = validate(ctx, result.entries);
      expect(conflicts.filter((item) => item.severity === 'critical')).toEqual([]);
      const offGaps = conflicts.filter((item) => item.type === 'weekly_off_gap');
      expect(offGaps).toHaveLength(4); // full ISO weeks in March 2027 (W09–W12)
      expect(offGaps.every((item) => item.severity === 'warning')).toBe(true);
    });

    it('does not staff a brand closed on public holidays, and marks employees on holiday', () => {
      const holiday = { date: '2027-03-15', name: 'Regional Foundation Day', scope: 'global' };
      const ctx = buildCtx({
        month: MONTH,
        brands: [{ ...alwaysOn, closedOnPublicHolidays: true }],
        processes: [{ key: 'CS', brand: 'B4', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 }],
        employees: [
          { key: 'E1', empId: 'EMP-017', name: 'Priya Nair', skills: ['CS'], weeklyOffDays: [0] },
          { key: 'E2', empId: 'EMP-018', name: 'Neha Kulkarni', skills: ['CS'], weeklyOffDays: [3] },
        ],
        allocations: [
          { employee: 'E1', process: 'CS' },
          { employee: 'E2', process: 'CS' },
        ],
        holidays: [holiday],
      });
      const requirements = buildRequirements(ctx, DATES);
      expect(requirements).toHaveLength(30);
      expect(requirements.some((req) => req.date === '2027-03-15')).toBe(false);

      const result = runScheduler(ctx);
      expect(result.unsatisfied).toEqual([]);
      expect(result.entries.some((entry) => entry.date === '2027-03-15' && entry.status === 'working')).toBe(false);
      for (const key of ['E1', 'E2']) {
        const entry = entriesFor(result, key, ctx).find((row) => row.date === '2027-03-15');
        expect(entry.status).toBe('holiday');
        expect(entry.note).toBe('Regional Foundation Day');
      }
      expect(validate(ctx, result.entries).filter((item) => item.severity === 'critical')).toEqual([]);
    });

    it('keeps operating on a public holiday when the brand is configured open on holidays', () => {
      const holiday = { date: '2027-03-15', name: 'Regional Foundation Day', scope: 'global' };
      const openCtx = buildCtx({
        month: MONTH,
        brands: [alwaysOn], // closedOnPublicHolidays: false
        processes: [{ key: 'CS', brand: 'B4', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 }],
        employees: [{ key: 'E1', empId: 'EMP-017', name: 'Priya Nair', skills: ['CS'], weeklyOffDays: [0] }],
        allocations: [{ employee: 'E1', process: 'CS' }],
        holidays: [holiday],
      });
      const requirements = buildRequirements(openCtx, DATES);
      expect(requirements).toHaveLength(31);
      expect(requirements.some((req) => req.date === '2027-03-15')).toBe(true);

      // A process-level holiday on a single day still closes that process even if the brand is open.
      const processHolidayCtx = buildCtx({
        month: MONTH,
        brands: [alwaysOn],
        processes: [{ key: 'CS', brand: 'B4', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4, closedOnPublicHolidays: true }],
        employees: [{ key: 'E1', empId: 'EMP-017', name: 'Priya Nair', skills: ['CS'], weeklyOffDays: [0] }],
        allocations: [{ employee: 'E1', process: 'CS' }],
        holidays: [holiday],
      });
      const scoped = buildRequirements(processHolidayCtx, DATES);
      expect(scoped).toHaveLength(30);
      expect(scoped.some((req) => req.date === '2027-03-15')).toBe(false);
    });

    it('uses day-specific minimum staffing overrides (Sunday needs fewer people)', () => {
      const ctx = buildCtx({
        month: MONTH,
        brands: [alwaysOn],
        processes: [
          {
            key: 'CS',
            brand: 'B4',
            code: 'CS',
            skillsRequired: ['CS'],
            minStaffing: 2,
            minStaffingByDay: { 0: 1 },
            workloadUnits: 4,
            closedOnPublicHolidays: false,
          },
        ],
        employees: [
          { key: 'E1', empId: 'EMP-027', name: 'Ananya Iyer', skills: ['CS'], weeklyOffDays: [1] },
          { key: 'E2', empId: 'EMP-028', name: 'Vikram Rao', skills: ['CS'], weeklyOffDays: [2] },
          { key: 'E3', empId: 'EMP-029', name: 'Sneha Patil', skills: ['CS'], weeklyOffDays: [3] },
        ],
        allocations: [
          { employee: 'E1', process: 'CS' },
          { employee: 'E2', process: 'CS' },
          { employee: 'E3', process: 'CS' },
        ],
      });
      const requirements = buildRequirements(ctx, DATES);
      expect(requirements.filter((req) => weekday(req.date) === 0).every((req) => req.required === 1)).toBe(true);
      expect(requirements.filter((req) => weekday(req.date) !== 0).every((req) => req.required === 2)).toBe(true);

      const result = runScheduler(ctx);
      expect(result.unsatisfied).toEqual([]);
      for (const sunday of SUNDAYS) {
        expect(result.entries.filter((entry) => entry.date === sunday && entry.status === 'working')).toHaveLength(1);
      }
      for (const date of DATES.filter((d) => weekday(d) !== 0)) {
        expect(result.entries.filter((entry) => entry.date === date && entry.status === 'working')).toHaveLength(2);
      }
    });
  });

  describe('Scenario 5 — one person works across two brands on the same day', () => {
    const baseFixture = {
      month: MONTH,
      brands: [
        { key: 'B6', code: 'B-DES', operatingDays: MON_FRI, closedOnPublicHolidays: false },
        { key: 'B7', code: 'B-CHA', operatingDays: MON_FRI, closedOnPublicHolidays: false },
      ],
      processes: [
        { key: 'P6', brand: 'B6', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 },
        { key: 'P7', brand: 'B7', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 },
      ],
      employees: [{ key: 'E1', empId: 'EMP-004', name: 'Sneha Deshmukh', skills: ['CS'], weeklyOffDays: [0], maxDailyWorkload: 8 }],
      allocations: [
        { employee: 'E1', process: 'P6' },
        { employee: 'E1', process: 'P7' },
      ],
    };

    it('combines units from both brands against one daily capacity (8 units → both brands)', () => {
      const ctx = buildCtx(baseFixture);
      const result = runScheduler(ctx);
      expect(result.unsatisfied).toEqual([]);
      expect(result.requirements).toHaveLength(WEEKDAYS.length * 2);

      for (const date of WEEKDAYS) {
        const rows = workingFor(ctx, result, 'E1', date);
        expect(rows).toHaveLength(2);
        const brands = new Set(rows.map((row) => String(row.brand)));
        expect(brands.size).toBe(2); // one assignment per brand, not two on the same brand
        expect(rows.reduce((sum, row) => sum + row.workloadUnits, 0)).toBe(8);
      }
      for (const date of DATES.filter((d) => weekday(d) === 0 || weekday(d) === 6)) {
        expect(workingFor(ctx, result, 'E1', date)).toEqual([]);
      }
      const conflicts = validate(ctx, result.entries);
      expect(conflicts.filter((item) => item.severity === 'critical')).toEqual([]);
      expect(conflicts.filter((item) => item.type === 'capacity_exceeded')).toEqual([]);
      // Mon–Fri never exceeds 5 consecutive working days, so the 6-day rule is not triggered.
      expect(conflicts.some((item) => item.type === 'consecutive_days')).toBe(false);
      // Sunday is a closed day for both brands and counts as the weekly rest day: no weekly-off warnings.
      expect(conflicts.filter((item) => item.type === 'weekly_off_gap')).toEqual([]);
      for (const sunday of SUNDAYS) {
        expect(entriesFor(result, 'E1', ctx).find((row) => row.date === sunday).status).toBe('weekly_off');
      }
    });

    it('caps combined cross-brand load at a smaller daily capacity (4 units → one brand per day)', () => {
      const ctx = buildCtx({
        ...baseFixture,
        employees: [{ key: 'E1', empId: 'EMP-004', name: 'Sneha Deshmukh', skills: ['CS'], weeklyOffDays: [0], maxDailyWorkload: 4 }],
      });
      const result = runScheduler(ctx);
      expect(result.unsatisfied).toHaveLength(WEEKDAYS.length);
      for (const date of WEEKDAYS) {
        expect(workingFor(ctx, result, 'E1', date)).toHaveLength(1);
      }
      expect(result.unsatisfied.every((item) => /daily capacity reached \(4\/4 units\)/.test(item.blockers[0]?.reason || ''))).toBe(true);
      const critical = validate(ctx, result.entries).filter((item) => item.severity === 'critical');
      expect(critical).toHaveLength(WEEKDAYS.length);
      expect(critical.every((item) => item.type === 'no_coverage')).toBe(true);
    });

    it('treats capacity and availability changes per date without touching other dates', () => {
      const ctx = buildCtx({
        ...baseFixture,
        availability: [{ employee: 'E1', date: '2027-03-10', available: false, reason: 'Training' }],
      });
      const result = runScheduler(ctx);
      expect(result.unsatisfied).toHaveLength(2); // both brands on 10 March
      expect(result.unsatisfied.every((item) => item.date === '2027-03-10')).toBe(true);
      expect(result.unsatisfied.every((item) => item.blockers.length === 0)).toBe(true); // the only allocated person is unavailable
      const entry = entriesFor(result, 'E1', ctx).find((row) => row.date === '2027-03-10');
      expect(entry.status).toBe('leave');
      expect(entry.note).toContain('Training');
      expect(result.entries.filter((row) => row.status === 'working')).toHaveLength((WEEKDAYS.length - 1) * 2);
    });
  });

  describe('Scenario 6 — validation catches tampered rosters', () => {
    const ctx = buildCtx({
      month: MONTH,
      brands: [{ key: 'B8', code: 'B-KUM', operatingDays: MON_SAT, closedOnPublicHolidays: true }],
      processes: [
        { key: 'CS', brand: 'B8', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 },
        { key: 'RET', brand: 'B8', code: 'RET', skillsRequired: ['CRM'], minStaffing: 1, workloadUnits: 4 },
      ],
      employees: [
        { key: 'E1', empId: 'EMP-005', name: 'Riya Sharma', skills: ['CS', 'CRM'], weeklyOffDays: [0], maxDailyWorkload: 8 },
      ],
      allocations: [
        { employee: 'E1', process: 'CS' },
        { employee: 'E1', process: 'RET' },
      ],
    });

    it('passes a clean engine roster', () => {
      const result = runScheduler(ctx);
      expect(result.unsatisfied).toEqual([]);
      const conflicts = validate(ctx, result.entries);
      expect(conflicts.filter((item) => item.severity === 'critical')).toEqual([]);
    });

    it('flags leave conflict, duplicate, capacity, missing allocation, skill, calendar and inactive employee issues', () => {
      const clean = runScheduler(ctx).entries;
      const employeeId = String(ctx._keys.employeeByKey.get('E1')._id);
      const cs = processOf(ctx, 'CS');
      const ret = processOf(ctx, 'RET');
      const firstWork = clean.find((entry) => entry.status === 'working');
      const tampered = clean.map((entry) => ({ ...entry }));

      // 1. duplicate + capacity: add two extra CS copies and one RET copy on the same date (20 units total)
      const dup = { date: firstWork.date, employee: employeeId, status: 'working', brand: String(cs.brand), process: String(cs._id), workloadUnits: 4 };
      tampered.push({ ...dup }, { ...dup }, { ...dup, process: String(ret._id), workloadUnits: 4 });

      // 2. calendar conflict: schedule on a Sunday (brand closed)
      tampered.push({ date: '2027-03-07', employee: employeeId, status: 'working', brand: String(cs.brand), process: String(cs._id), workloadUnits: 4 });

      const conflicts = validate(ctx, tampered);
      const types = new Set(conflicts.map((item) => item.type));
      expect(types.has('duplicate_assignment')).toBe(true);
      expect(types.has('capacity_exceeded')).toBe(true);
      expect(types.has('calendar_conflict')).toBe(true);
      const duplicate = conflicts.find((item) => item.type === 'duplicate_assignment');
      expect(duplicate.severity).toBe('critical');
      expect(duplicate.message).toContain('assigned 3 times to CS');
      const capacity = conflicts.find((item) => item.type === 'capacity_exceeded');
      expect(capacity.severity).toBe('critical');
      expect(capacity.message).toContain('20 workload units');
      expect(capacity.message).toContain('capacity 8');
      expect(conflicts.some((item) => item.type === 'calendar_conflict' && item.date === '2027-03-07')).toBe(true);
      expect(conflicts.find((item) => item.type === 'calendar_conflict').message).toContain('does not operate on 2027-03-07');
    });

    it('detects missing allocation, skill mismatch, approved leave and unavailable overrides on manual entries', () => {
      const local = buildCtx({
        month: MONTH,
        dates: ['2027-03-01', '2027-03-02'],
        brands: [{ key: 'B9', operatingDays: ALL, closedOnPublicHolidays: false }],
        processes: [{ key: 'CS', brand: 'B9', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 }],
        employees: [
          { key: 'E1', empId: 'EMP-001', name: 'Right Skill', skills: ['CS'], weeklyOffDays: [] },
          { key: 'E2', empId: 'EMP-002', name: 'Wrong Skill', skills: ['CRM'], weeklyOffDays: [] },
          { key: 'E3', empId: 'EMP-003', name: 'On Leave', skills: ['CS'], weeklyOffDays: [] },
          { key: 'E4', empId: 'EMP-004', name: 'At Training', skills: ['CS'], weeklyOffDays: [] },
          { key: 'E6', empId: 'EMP-006', name: 'Not Allocated', skills: ['CS'], weeklyOffDays: [] },
        ],
        allocations: [
          { employee: 'E1', process: 'CS' },
          { employee: 'E2', process: 'CS' },
          { employee: 'E3', process: 'CS' },
          { employee: 'E4', process: 'CS' },
        ],
        leaves: [{ employee: 'E3', startDate: '2027-03-01', endDate: '2027-03-01', leaveType: 'Sick Leave' }],
        availability: [{ employee: 'E4', date: '2027-03-01', available: false, reason: 'Training' }],
        rules: { minWeeklyOffs: 0 },
      });
      const proc = processOf(local, 'CS');
      const brand = local._keys.brandByKey.get('B9');
      const id = (key) => String(local._keys.employeeByKey.get(key)._id);
      const entries = [
        { date: '2027-03-01', employee: id('E1'), status: 'working', brand: String(brand._id), process: String(proc._id), workloadUnits: 4 },
        { date: '2027-03-01', employee: id('E2'), status: 'working', brand: String(brand._id), process: String(proc._id), workloadUnits: 4 },
        { date: '2027-03-01', employee: id('E3'), status: 'working', brand: String(brand._id), process: String(proc._id), workloadUnits: 4 },
        { date: '2027-03-01', employee: id('E4'), status: 'working', brand: String(brand._id), process: String(proc._id), workloadUnits: 4 },
        { date: '2027-03-02', employee: id('E6'), status: 'working', brand: String(brand._id), process: String(proc._id), workloadUnits: 4 },
        { date: '2027-03-02', employee: oid(), status: 'working', brand: String(brand._id), process: String(proc._id), workloadUnits: 4 },
      ];
      const conflicts = validate(local, entries);
      expect(conflicts.find((item) => item.type === 'skill_mismatch').message).toContain('Wrong Skill is missing required skill(s) for CS: CS');
      expect(conflicts.find((item) => item.type === 'skill_mismatch').severity).toBe('warning');
      expect(conflicts.find((item) => item.type === 'leave_conflict').severity).toBe('critical');
      expect(conflicts.find((item) => item.type === 'unavailable_conflict').message).toContain('At Training is marked unavailable on 2027-03-01 (Training)');
      expect(conflicts.find((item) => item.type === 'missing_allocation').message).toContain('Not Allocated has no active allocation');
      expect(conflicts.find((item) => item.type === 'inactive_employee')).toBeTruthy();
      const summary = summarize(conflicts);
      expect(summary.critical).toBe(5); // leave, unavailability, missing allocation, inactive employee, uncovered day
      expect(summary.warnings).toBe(1); // skill mismatch
      // On 2 March both scheduled people are ineligible (no allocation / unknown), so coverage is zero.
      const uncovered = conflicts.find((item) => item.type === 'no_coverage');
      expect(uncovered.date).toBe('2027-03-02');
      expect(uncovered.message).toContain('1 required');
    });
  });

  describe('Scenario 7 — engine inputs for simulation (before/after without mutating real data)', () => {
    it('re-scheduling only the affected dates keeps the rest of the roster intact', () => {
      const ctx = buildCtx({
        month: MONTH,
        brands: [{ key: 'B1', code: 'B-SAF', operatingDays: MON_SAT, closedOnPublicHolidays: true }],
        processes: [{ key: 'CS', brand: 'B1', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 }],
        employees: [{ key: 'E1', empId: 'EMP-001', name: 'Owner', skills: ['CS'], weeklyOffDays: [0] }],
        allocations: [{ employee: 'E1', process: 'CS' }],
      });
      const base = runScheduler(ctx);
      // Simulate: mark the owner unavailable on 2027-03-10 only, re-run just that date.
      const simCtx = buildCtx({
        month: MONTH,
        brands: [{ key: 'B1', code: 'B-SAF', operatingDays: MON_SAT, closedOnPublicHolidays: true }],
        processes: [{ key: 'CS', brand: 'B1', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 }],
        employees: [{ key: 'E1', empId: 'EMP-001', name: 'Owner', skills: ['CS'], weeklyOffDays: [0] }],
        allocations: [{ employee: 'E1', process: 'CS' }],
        availability: [{ employee: 'E1', date: '2027-03-10', available: false, reason: 'Scenario: unavailable' }],
      });
      const priorEntries = base.entries.map((entry) => ({
        ...entry,
        employee: String(entry.employee),
        brand: entry.brand ? String(entry.brand) : null,
        process: entry.process ? String(entry.process) : null,
      }));
      const simulated = runScheduler(simCtx, { dates: ['2027-03-10'], priorEntries });
      expect(simulated.entries).toHaveLength(base.entries.length);
      expect(simulated.unsatisfied).toHaveLength(1);
      expect(simulated.unsatisfied[0].date).toBe('2027-03-10');
      // Every date other than 2027-03-10 is byte-for-byte the same as the base roster.
      const baseOthers = base.entries.filter((entry) => entry.date !== '2027-03-10');
      const simOthers = simulated.entries.filter((entry) => entry.date !== '2027-03-10');
      expect(simOthers).toEqual(baseOthers);
      // The simulated day is no longer working.
      const simulatedDay = simulated.entries.filter((entry) => entry.date === '2027-03-10');
      expect(simulatedDay).toHaveLength(1);
      expect(simulatedDay[0].status).toBe('leave');
    });

    it('mid-month simulation still balances weekly offs that already exist earlier in the month', () => {
      const fixture = {
        month: MONTH,
        brands: [{ key: 'B4', operatingDays: ALL, closedOnPublicHolidays: false }],
        processes: [{ key: 'CS', brand: 'B4', code: 'CS', skillsRequired: ['CS'], minStaffing: 1, workloadUnits: 4 }],
        employees: [
          { key: 'E1', empId: 'EMP-017', name: 'Priya Nair', skills: ['CS'], weeklyOffDays: [0] },
          { key: 'E2', empId: 'EMP-018', name: 'Neha Kulkarni', skills: ['CS'], weeklyOffDays: [3] },
        ],
        allocations: [
          { employee: 'E1', process: 'CS' },
          { employee: 'E2', process: 'CS' },
        ],
      };
      const ctx = buildCtx(fixture);
      const base = runScheduler(ctx);
      const priorEntries = base.entries.map((entry) => ({
        ...entry,
        employee: String(entry.employee),
        brand: entry.brand ? String(entry.brand) : null,
        process: entry.process ? String(entry.process) : null,
      }));
      const simCtx = buildCtx({
        ...fixture,
        availability: [{ employee: 'E2', date: '2027-03-11', available: false, reason: 'Scenario: unavailable' }],
      });
      const simulated = runScheduler(simCtx, { dates: ['2027-03-10', '2027-03-11'], priorEntries });
      expect(simulated.unsatisfied).toEqual([]);
      // 11 March: E2 unavailable, so E1 must cover it even though E1 was off the day before... engine re-plans both days.
      const covered11 = simulated.entries.filter((entry) => entry.date === '2027-03-11' && entry.status === 'working');
      expect(covered11).toHaveLength(1);
      expect(String(covered11[0].employee)).toBe(String(simCtx._keys.employeeByKey.get('E1')._id));
      // Earlier dates are preserved exactly.
      expect(simulated.entries.filter((entry) => !['2027-03-10', '2027-03-11'].includes(entry.date))).toEqual(
        base.entries.filter((entry) => !['2027-03-10', '2027-03-11'].includes(entry.date))
      );
    });
  });
});
