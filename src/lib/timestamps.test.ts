import { describe, expect, it } from 'bun:test';

import {
  addTimestamps,
  getCurrentUTC,
  parseUTC,
  toUTC,
  updateTimestamp,
} from '../../src/lib/timestamps';

describe('Timestamps Utilities', () => {
  describe('getCurrentUTC', () => {
    it('should return ISO 8601 UTC string', () => {
      const timestamp = getCurrentUTC();
      expect(timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    it('should return current time', () => {
      const before = Date.now();
      const timestamp = getCurrentUTC();
      const parsed = new Date(timestamp).getTime();
      const after = Date.now();

      expect(parsed).toBeGreaterThanOrEqual(before - 1000);
      expect(parsed).toBeLessThanOrEqual(after + 1000);
    });
  });

  describe('toUTC', () => {
    it('should convert Date to ISO UTC string', () => {
      const date = new Date('2024-10-18T12:00:00.000Z');
      const result = toUTC(date);
      expect(result).toBe('2024-10-18T12:00:00.000Z');
    });

    it('should handle different timezones', () => {
      const date = new Date('2024-10-18T12:00:00+05:00');
      const result = toUTC(date);
      expect(result).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });
  });

  describe('parseUTC', () => {
    it('should parse ISO UTC string to Date', () => {
      const isoString = '2024-10-18T12:00:00.000Z';
      const result = parseUTC(isoString);
      expect(result).toBeInstanceOf(Date);
      expect(result.toISOString()).toBe(isoString);
    });

    it('should handle different date formats', () => {
      const result = parseUTC('2024-10-18');
      expect(result).toBeInstanceOf(Date);
      expect(result.getFullYear()).toBe(2024);
      expect(result.getMonth()).toBe(9);
      expect(result.getDate()).toBe(18);
    });
  });

  describe('addTimestamps', () => {
    it('should add UTC timestamps to object', () => {
      const obj = { name: 'Test' };
      const now = new Date();
      const result = addTimestamps(obj, now, now);

      expect(result).toHaveProperty('name', 'Test');
      expect(result).toHaveProperty('createdAt');
      expect(result).toHaveProperty('updatedAt');
      expect(result.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      expect(result.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    it('should use provided timestamps', () => {
      const obj = { name: 'Test' };
      const createdAt = new Date('2024-01-01T00:00:00.000Z');
      const updatedAt = new Date('2024-12-31T23:59:59.000Z');

      const result = addTimestamps(obj, createdAt, updatedAt);

      expect(result.createdAt).toBe('2024-01-01T00:00:00.000Z');
      expect(result.updatedAt).toBe('2024-12-31T23:59:59.000Z');
    });
  });

  describe('updateTimestamp', () => {
    it('should add updatedAt timestamp to object', () => {
      const obj = { name: 'Test' };
      const now = new Date();
      const result = updateTimestamp(obj, now);

      expect(result).toHaveProperty('name', 'Test');
      expect(result).toHaveProperty('updatedAt');
      expect(result.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    it('should use provided updatedAt', () => {
      const obj = { name: 'Test' };
      const updatedAt = new Date('2024-12-31T23:59:59.000Z');

      const result = updateTimestamp(obj, updatedAt);

      expect(result.updatedAt).toBe('2024-12-31T23:59:59.000Z');
    });
  });
});
