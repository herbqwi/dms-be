import { parseISO } from 'date-fns';

export const toUTC = (date: Date): string => {
  return date.toISOString();
};

export const getCurrentUTC = (): string => {
  return new Date().toISOString();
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
