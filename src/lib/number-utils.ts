export const safeParseInt = (value: unknown, defaultValue = 0): number => {
  if (value === null || value === undefined) {
    return defaultValue;
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value) : defaultValue;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') {
      return defaultValue;
    }

    const parsed = parseInt(trimmed, 10);
    return Number.isNaN(parsed) ? defaultValue : parsed;
  }

  if (typeof value === 'bigint') {
    const num = Number(value);
    return Number.isFinite(num) ? num : defaultValue;
  }

  return defaultValue;
};

export const safeSum = (values: unknown[]): number => {
  return values.reduce<number>((acc, val) => acc + safeParseInt(val, 0), 0);
};
