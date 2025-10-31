import { describe, expect, it } from 'bun:test';

import {
  calculateOffset,
  calculateTotalPages,
  createPaginatedResponse,
  paginateArray,
} from '../../src/lib/pagination';

describe('Pagination Utilities', () => {
  describe('calculateOffset', () => {
    it('should calculate correct offset for page 1', () => {
      expect(calculateOffset(1, 10)).toBe(0);
    });

    it('should calculate correct offset for page 2', () => {
      expect(calculateOffset(2, 10)).toBe(10);
    });

    it('should calculate correct offset for page 5', () => {
      expect(calculateOffset(5, 20)).toBe(80);
    });

    it('should handle page 0 as page 1', () => {
      expect(calculateOffset(0, 10)).toBe(0);
    });

    it('should handle negative page as page 1', () => {
      expect(calculateOffset(-5, 10)).toBe(0);
    });
  });

  describe('calculateTotalPages', () => {
    it('should calculate correct total pages', () => {
      expect(calculateTotalPages(100, 10)).toBe(10);
      expect(calculateTotalPages(95, 10)).toBe(10);
      expect(calculateTotalPages(101, 10)).toBe(11);
    });

    it('should return 0 for empty results', () => {
      expect(calculateTotalPages(0, 10)).toBe(0);
    });

    it('should handle single page', () => {
      expect(calculateTotalPages(5, 10)).toBe(1);
    });
  });

  describe('createPaginatedResponse', () => {
    it('should create paginated response with correct meta', () => {
      const data = [1, 2, 3, 4, 5];
      const result = createPaginatedResponse(data, 50, 1, 10);

      expect(result).toHaveProperty('data', data);
      expect(result.meta).toMatchObject({
        total: 50,
        page: 1,
        limit: 10,
        totalPages: 5,
        hasNextPage: true,
        hasPrevPage: false,
      });
    });

    it('should indicate no next page on last page', () => {
      const data = [1, 2, 3];
      const result = createPaginatedResponse(data, 23, 3, 10);

      expect(result.meta).toMatchObject({
        page: 3,
        hasNextPage: false,
        hasPrevPage: true,
      });
    });

    it('should handle single page correctly', () => {
      const data = [1, 2, 3];
      const result = createPaginatedResponse(data, 3, 1, 10);

      expect(result.meta).toMatchObject({
        page: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      });
    });

    it('should handle empty results', () => {
      const result = createPaginatedResponse([], 0, 1, 10);

      expect(result.data).toEqual([]);
      expect(result.meta).toMatchObject({
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPrevPage: false,
      });
    });
  });

  describe('paginateArray', () => {
    const items = Array.from({ length: 55 }, (_, i) => i + 1);

    it('should paginate array correctly for page 1', () => {
      const result = paginateArray(items, 1, 10);

      expect(result.data).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(result.meta).toMatchObject({
        total: 55,
        page: 1,
        limit: 10,
        totalPages: 6,
        hasNextPage: true,
        hasPrevPage: false,
      });
    });

    it('should paginate array correctly for middle page', () => {
      const result = paginateArray(items, 3, 10);

      expect(result.data).toEqual([21, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
      expect(result.meta).toMatchObject({
        page: 3,
        hasNextPage: true,
        hasPrevPage: true,
      });
    });

    it('should paginate array correctly for last page', () => {
      const result = paginateArray(items, 6, 10);

      expect(result.data).toEqual([51, 52, 53, 54, 55]);
      expect(result.meta).toMatchObject({
        page: 6,
        totalPages: 6,
        hasNextPage: false,
        hasPrevPage: true,
      });
    });

    it('should handle page beyond total pages', () => {
      const result = paginateArray(items, 10, 10);

      expect(result.data).toEqual([]);
      expect(result.meta.page).toBe(10);
    });

    it('should handle empty array', () => {
      const result = paginateArray([], 1, 10);

      expect(result.data).toEqual([]);
      expect(result.meta.total).toBe(0);
    });
  });
});
