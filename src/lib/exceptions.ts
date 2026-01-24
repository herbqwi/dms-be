import { HTTPException } from 'hono/http-exception';

import { ERROR_CODES, ERROR_MESSAGES, HTTP_STATUS } from '../config/constants';

export interface FieldErrorInfo {
  field: string;
  value?: unknown;
}

export interface ErrorDetails {
  field?: string;
  fields?: FieldErrorInfo[];
  [key: string]: unknown;
}

export class BaseHttpException extends HTTPException {
  public code: string;
  public details?: ErrorDetails;

  constructor(status: number, message: string, code: string, details?: ErrorDetails) {
    super(status as never, { message, cause: details });
    this.code = code;
    this.details = details;
  }

  static withField(
    status: number,
    message: string,
    code: string,
    field: string,
    value?: unknown
  ): BaseHttpException {
    return new BaseHttpException(status, message, code, { field, value });
  }
}

export class BadRequestException extends BaseHttpException {
  constructor(message?: string, code?: string, details?: ErrorDetails) {
    super(
      HTTP_STATUS.BAD_REQUEST,
      message || ERROR_MESSAGES.VALIDATION_FAILED,
      code || ERROR_CODES.BAD_REQUEST,
      details
    );
  }
}

export class UnauthorizedException extends BaseHttpException {
  constructor(message?: string, code?: string, details?: ErrorDetails) {
    super(
      HTTP_STATUS.UNAUTHORIZED,
      message || ERROR_MESSAGES.INVALID_CREDENTIALS,
      code || ERROR_CODES.UNAUTHORIZED,
      details
    );
  }
}

export class ForbiddenException extends BaseHttpException {
  constructor(message?: string, code?: string, details?: ErrorDetails) {
    super(
      HTTP_STATUS.FORBIDDEN,
      message || ERROR_MESSAGES.ACCESS_FORBIDDEN,
      code || ERROR_CODES.FORBIDDEN,
      details
    );
  }
}

export class NotFoundException extends BaseHttpException {
  constructor(message?: string, code?: string, details?: ErrorDetails) {
    super(
      HTTP_STATUS.NOT_FOUND,
      message || ERROR_MESSAGES.USER_NOT_FOUND,
      code || ERROR_CODES.NOT_FOUND,
      details
    );
  }
}

export class ConflictException extends BaseHttpException {
  constructor(message?: string, code?: string, details?: ErrorDetails) {
    super(
      HTTP_STATUS.CONFLICT,
      message || ERROR_MESSAGES.USER_ALREADY_EXISTS,
      code || ERROR_CODES.CONFLICT,
      details
    );
  }

  static duplicateField(field: string, message?: string): ConflictException {
    const fieldCodeMap: Record<string, string> = {
      phone: ERROR_CODES.DUPLICATE_PHONE,
      email: ERROR_CODES.DUPLICATE_EMAIL,
      name: ERROR_CODES.DUPLICATE_NAME,
      code: ERROR_CODES.DUPLICATE_CODE,
      licenseNumber: ERROR_CODES.DUPLICATE_LICENSE,
    };
    const code = fieldCodeMap[field] || ERROR_CODES.DUPLICATE_ENTRY;
    return new ConflictException(
      message || `Duplicate value for field: ${field}`,
      code,
      { field }
    );
  }
}

export class UnprocessableEntityException extends BaseHttpException {
  constructor(message?: string, code?: string, details?: ErrorDetails) {
    super(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      message || ERROR_MESSAGES.UNPROCESSABLE_ENTITY,
      code || ERROR_CODES.UNPROCESSABLE_ENTITY,
      details
    );
  }
}

export class TooManyRequestsException extends BaseHttpException {
  constructor(message?: string, code?: string, details?: ErrorDetails) {
    super(
      HTTP_STATUS.TOO_MANY_REQUESTS,
      message || ERROR_MESSAGES.TOO_MANY_REQUESTS,
      code || ERROR_CODES.TOO_MANY_REQUESTS,
      details
    );
  }
}

export class InternalServerErrorException extends BaseHttpException {
  constructor(message?: string, code?: string, details?: ErrorDetails) {
    super(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      message || ERROR_MESSAGES.INTERNAL_ERROR,
      code || ERROR_CODES.INTERNAL_SERVER_ERROR,
      details
    );
  }
}

export class ServiceUnavailableException extends BaseHttpException {
  constructor(message?: string, code?: string, details?: ErrorDetails) {
    super(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      message || ERROR_MESSAGES.SERVICE_UNAVAILABLE,
      code || ERROR_CODES.SERVICE_UNAVAILABLE,
      details
    );
  }
}

export class ValidationException extends BadRequestException {
  constructor(message?: string, details?: ErrorDetails) {
    super(message || ERROR_MESSAGES.VALIDATION_FAILED, ERROR_CODES.VALIDATION_ERROR, details);
  }
}
