// Minutes to billable units. The rule belongs to the payer, not the app: the same
// 45 minutes is three units under the Medicare-style 8-minute rule and three under the
// CPT midpoint rule, but 20 minutes differs.
export type UnitRule = 'eight_minute' | 'midpoint' | 'flat';

export const UNIT_RULES: UnitRule[] = ['eight_minute', 'midpoint', 'flat'];

/**
 * eight_minute: at least 8 minutes earns one unit, 23 minutes two, 38 three,
 *   53 four, 68 five. Each unit after the first needs 15 more minutes.
 * midpoint: one unit per 15 minutes, and a leftover of 8 minutes or more earns one more.
 * flat: one unit per session, whatever the minutes.
 */
export function minutesToUnits(minutes: number | null | undefined, rule: UnitRule): number {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return 0;
  if (rule === 'flat') return 1;
  if (rule === 'eight_minute') {
    if (minutes < 8) return 0;
    return 1 + Math.floor((minutes - 8) / 15);
  }
  const whole = Math.floor(minutes / 15);
  const rest = minutes - whole * 15;
  return whole + (rest >= 8 ? 1 : 0);
}
