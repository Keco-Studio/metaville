export const TICKS_PER_SECOND = 5;
export const TICKS_PER_HOUR = 3000;
export const TICKS_PER_DAY = 72000;

/** In-game day, starting at 1. */
export const dayOf = (tick: number): number => Math.floor(tick / TICKS_PER_DAY) + 1;

/** In-game hour, 0 to 23. */
export const hourOf = (tick: number): number => Math.floor((tick % TICKS_PER_DAY) / TICKS_PER_HOUR);

export const isNight = (tick: number): boolean => {
  const h = hourOf(tick);
  return h >= 21 || h < 5;
};
