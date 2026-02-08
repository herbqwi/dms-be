import { describe, expect, it } from 'bun:test';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
  TooManyRequestsException,
  UnauthorizedException,
  ValidationException,
} from '../../src/lib/exceptions';

describe('Exception Classes', () => {
  describe('BadRequestException', () => {
    it('should create exception with default message', () => {
      const error = new BadRequestException();
      expect(error.message).toBeDefined();
      expect(error.status).toBe(400);
      expect(error.code).toBe('BAD_REQUEST');
    });

    it('should create exception with custom message', () => {
      const error = new BadRequestException('Invalid input');
      expect(error.message).toBe('Invalid input');
    });
  });

  describe('UnauthorizedException', () => {
    it('should create exception with default message', () => {
      const error = new UnauthorizedException();
      expect(error.message).toBeDefined();
      expect(error.status).toBe(401);
      expect(error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('ForbiddenException', () => {
    it('should create exception with default message', () => {
      const error = new ForbiddenException();
      expect(error.message).toBe('Access forbidden');
      expect(error.status).toBe(403);
      expect(error.code).toBe('FORBIDDEN');
    });
  });

  describe('NotFoundException', () => {
    it('should create exception with default message', () => {
      const error = new NotFoundException();
      expect(error.message).toBeDefined();
      expect(error.status).toBe(404);
      expect(error.code).toBe('NOT_FOUND');
    });

    it('should create exception for specific resource', () => {
      const error = new NotFoundException('Clinic not found');
      expect(error.message).toBe('Clinic not found');
    });
  });

  describe('ConflictException', () => {
    it('should create exception with default message', () => {
      const error = new ConflictException();
      expect(error.message).toBeDefined();
      expect(error.status).toBe(409);
      expect(error.code).toBe('CONFLICT');
    });

    it('should create exception for duplicate', () => {
      const error = new ConflictException('Clinic name already exists');
      expect(error.message).toBe('Clinic name already exists');
    });
  });

  describe('TooManyRequestsException', () => {
    it('should create exception with default message', () => {
      const error = new TooManyRequestsException();
      expect(error.message).toBe('Too many requests');
      expect(error.status).toBe(429);
      expect(error.code).toBe('TOO_MANY_REQUESTS');
    });
  });

  describe('InternalServerErrorException', () => {
    it('should create exception with default message', () => {
      const error = new InternalServerErrorException();
      expect(error.message).toBeDefined();
      expect(error.status).toBe(500);
      expect(error.code).toBe('INTERNAL_SERVER_ERROR');
    });

    it('should preserve stack trace', () => {
      const error = new InternalServerErrorException();
      expect(error.stack).toBeDefined();
    });
  });

  describe('ValidationException', () => {
    it('should extend BadRequestException', () => {
      const error = new ValidationException();
      expect(error.message).toBeDefined();
      expect(error.status).toBe(400);
      expect(error.code).toBe('VALIDATION_ERROR');
    });

    it('should accept custom message', () => {
      const error = new ValidationException('Invalid email format');
      expect(error.message).toBe('Invalid email format');
    });
  });
});
