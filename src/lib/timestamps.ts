import { parseISO } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

export const toUTC = (date: Date): string => {
  return toZonedTime(date, 'UTC').toISOString();
};

export const getCurrentUTC = (): string => {
  return toZonedTime(new Date(), 'UTC').toISOString();
};

export const parseUTC = (dateString: string): Date => {
  return parseISO(dateString);
};

export const addTimestamps = <T extends Record<string, unknown>>(
  data: T,
  createdAt: Date,
  updatedAt: Date
): T & { createdAt: string; updatedAt: string } => {
  return {
    ...data,
    createdAt: toUTC(createdAt),
    updatedAt: toUTC(updatedAt),
  };
};

export const updateTimestamp = <T extends Record<string, unknown>>(
  data: T,
  updatedAt: Date
): T & { updatedAt: string } => {
  return {
    ...data,
    updatedAt: toUTC(updatedAt),
  };
};
