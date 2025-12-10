import { HTTPException } from 'hono/http-exception';

import { ERROR_CODES, ERROR_MESSAGES, HTTP_STATUS } from '../config/constants';

export class BaseHttpException extends HTTPException {
  public code?: string;
  public details?: unknown;

  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(status as never, { message, cause: details });
    this.code = code;
    this.details = details;
  }
}

export class BadRequestException extends BaseHttpException {
  constructor(message?: string, details?: unknown) {
    super(
      HTTP_STATUS.BAD_REQUEST,
      message || ERROR_MESSAGES.VALIDATION_FAILED,
      ERROR_CODES.BAD_REQUEST,
      details
    );
  }
}

export class UnauthorizedException extends BaseHttpException {
  constructor(message?: string, details?: unknown) {
    super(
      HTTP_STATUS.UNAUTHORIZED,
      message || ERROR_MESSAGES.INVALID_CREDENTIALS,
      ERROR_CODES.UNAUTHORIZED,
      details
    );
  }
}

export class ForbiddenException extends BaseHttpException {
  constructor(message?: string, details?: unknown) {
    super(
      HTTP_STATUS.FORBIDDEN,
      message || ERROR_MESSAGES.ACCESS_FORBIDDEN,
      ERROR_CODES.FORBIDDEN,
      details
    );
  }
}

export class NotFoundException extends BaseHttpException {
  constructor(message?: string, details?: unknown) {
    super(
      HTTP_STATUS.NOT_FOUND,
      message || ERROR_MESSAGES.USER_NOT_FOUND,
      ERROR_CODES.NOT_FOUND,
      details
    );
  }
}

export class ConflictException extends BaseHttpException {
  constructor(message?: string, details?: unknown) {
    super(
      HTTP_STATUS.CONFLICT,
      message || ERROR_MESSAGES.USER_ALREADY_EXISTS,
      ERROR_CODES.CONFLICT,
      details
    );
  }
}

export class UnprocessableEntityException extends BaseHttpException {
  constructor(message?: string, details?: unknown) {
    super(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      message || ERROR_MESSAGES.UNPROCESSABLE_ENTITY,
      ERROR_CODES.UNPROCESSABLE_ENTITY,
      details
    );
  }
}

export class TooManyRequestsException extends BaseHttpException {
  constructor(message?: string, details?: unknown) {
    super(
      HTTP_STATUS.TOO_MANY_REQUESTS,
      message || ERROR_MESSAGES.TOO_MANY_REQUESTS,
      ERROR_CODES.TOO_MANY_REQUESTS,
      details
    );
  }
}

export class InternalServerErrorException extends BaseHttpException {
  constructor(message?: string, details?: unknown) {
    super(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      message || ERROR_MESSAGES.INTERNAL_ERROR,
      ERROR_CODES.INTERNAL_SERVER_ERROR,
      details
    );
  }
}

export class ServiceUnavailableException extends BaseHttpException {
  constructor(message?: string, details?: unknown) {
    super(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      message || ERROR_MESSAGES.SERVICE_UNAVAILABLE,
      ERROR_CODES.SERVICE_UNAVAILABLE,
      details
    );
  }
}

export class ValidationException extends BadRequestException {
  constructor(message?: string, details?: unknown) {
    super(message || ERROR_MESSAGES.VALIDATION_FAILED, details);
    this.code = ERROR_CODES.VALIDATION_ERROR;
  }
}
