import { describe, expect, it } from 'vitest';
import { isIdle } from './useIdleSignOut';

describe('isIdle', () => {
  const min = 60_000;
  it('signs out only once the limit has passed', () => {
    expect(isIdle(0, 15, 15 * min)).toBe(false);
    expect(isIdle(0, 15, 15 * min + 1)).toBe(true);
  });
  it('never signs out when turned off or with no activity recorded yet', () => {
    expect(isIdle(0, 0, 999 * min)).toBe(false);
    expect(isIdle(null, 15, 999 * min)).toBe(false);
  });
});
