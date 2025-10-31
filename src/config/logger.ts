import { logger as honoLogger } from 'hono/logger';

import { getCurrentUTC } from '../lib/timestamps';
import { env } from './env';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

let cachedLogLevel: number | null = null;

const getCurrentLogLevel = (): number => {
  if (cachedLogLevel === null) {
    const logLevel = (env.LOG_LEVEL || 'info') as LogLevel;
    cachedLogLevel = LOG_LEVELS[logLevel];
  }
  return cachedLogLevel;
};

const formatLog = (level: LogLevel, ...args: unknown[]) => {
  const timestamp = getCurrentUTC();
  const prefix = `[${timestamp}] [${level.toUpperCase()}]`;
  return [prefix, ...args];
};

const shouldLog = (level: LogLevel): boolean => {
  return LOG_LEVELS[level] >= getCurrentLogLevel();
};

export const logger = {
  debug: (...args: unknown[]) => {
    if (shouldLog('debug')) {
      console.debug(...formatLog('debug', ...args));
    }
  },
  info: (...args: unknown[]) => {
    if (shouldLog('info')) {
      console.info(...formatLog('info', ...args));
    }
  },
  warn: (...args: unknown[]) => {
    if (shouldLog('warn')) {
      console.warn(...formatLog('warn', ...args));
    }
  },
  error: (...args: unknown[]) => {
    if (shouldLog('error')) {
      console.error(...formatLog('error', ...args));
    }
  },
};

export const requestLogger = honoLogger;
