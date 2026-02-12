import { BadRequestException } from './exceptions';

const DECIMAL_STRING_REGEX = /^-?\d+(\.\d+)?$/;
const MAX_PRECISION = 30;
const MAX_SCALE = 12;

export const parseDecimalString = (value: string): string => {
  if (!DECIMAL_STRING_REGEX.test(value)) {
    throw new BadRequestException(`Invalid decimal string: ${value}`, 'INVALID_CONVERSION_RATE');
  }
  return value;
};

export const isValidDecimalString = (value: string): boolean => {
  return DECIMAL_STRING_REGEX.test(value);
};

export const isPositiveDecimalString = (value: string): boolean => {
  if (!DECIMAL_STRING_REGEX.test(value)) {
    return false;
  }
  const num = Number(value);
  return num > 0 && Number.isFinite(num);
};

export const validateConversionRate = (rate: string): void => {
  if (!isValidDecimalString(rate)) {
    throw new BadRequestException(
      'Conversion rate must be a valid decimal number',
      'INVALID_CONVERSION_RATE'
    );
  }

  if (!isPositiveDecimalString(rate)) {
    throw new BadRequestException(
      'Conversion rate must be greater than zero',
      'INVALID_CONVERSION_RATE'
    );
  }

  const parts = rate.split('.');
  const integerPart = parts[0] ?? '0';
  const decimalPart = parts[1] ?? '';

  if (integerPart.replace('-', '').length + decimalPart.length > MAX_PRECISION) {
    throw new BadRequestException(
      `Conversion rate exceeds maximum precision of ${MAX_PRECISION} digits`,
      'INVALID_CONVERSION_RATE'
    );
  }

  if (decimalPart.length > MAX_SCALE) {
    throw new BadRequestException(
      `Conversion rate exceeds maximum scale of ${MAX_SCALE} decimal places`,
      'INVALID_CONVERSION_RATE'
    );
  }
};

export const toDecimalString = (value: string | number | null | undefined): string => {
  if (value === null || value === undefined) {
    return '0';
  }
  const str = String(value);
  if (str.includes('.')) {
    const trimmed = str.replace(/\.?0+$/, '');
    return trimmed === '' || trimmed === '-' ? '0' : trimmed;
  }
  return str;
};

/**
 * Normalize a PostgreSQL numeric value by stripping trailing zeros.
 * Converts "12799.000000000000" → "12799" and "10.500000000000" → "10.5".
 * Returns a number type for JSON responses.
 */
export const normalizeNumeric = (value: string | number | null | undefined): number => {
  if (value === null || value === undefined) {
    return 0;
  }
  return parseFloat(String(value));
};

export const decimalStringSchema = {
  regex: DECIMAL_STRING_REGEX,
  message: 'Must be a valid decimal number string',
};
