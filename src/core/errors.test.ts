import { describe, it, expect } from 'vitest';
import {
  AppError,
  ValidationError,
  NotFoundError,
  UnauthorizedError,
  ForbiddenError,
  RateLimitError,
  ConflictError,
} from './errors';

describe('AppError', () => {
  it('defaults to 500 / INTERNAL', () => {
    const err = new AppError('boom');
    expect(err.status).toBe(500);
    expect(err.code).toBe('INTERNAL');
    expect(err.message).toBe('boom');
  });

  it('preserves the subclass name for instanceof checks', () => {
    const err = new ValidationError('bad input');
    expect(err).toBeInstanceOf(AppError);
    expect(err).toBeInstanceOf(ValidationError);
    expect(err.name).toBe('ValidationError');
  });

  it('serialises to a stable JSON shape', () => {
    const err = new ValidationError('bad', { field: 'email' });
    expect(err.toJSON()).toEqual({
      error: 'VALIDATION',
      message: 'bad',
      details: { field: 'email' },
    });
  });

  it('omits details when none provided', () => {
    expect(new NotFoundError('inquiry').toJSON()).toEqual({
      error: 'NOT_FOUND',
      message: 'inquiry not found',
    });
  });
});

describe('error subclass status codes', () => {
  it.each([
    [new ValidationError('x'), 422, 'VALIDATION'],
    [new NotFoundError('x'),   404, 'NOT_FOUND'],
    [new UnauthorizedError(),  401, 'UNAUTHORIZED'],
    [new ForbiddenError(),     403, 'FORBIDDEN'],
    [new RateLimitError(),     429, 'RATE_LIMIT'],
    [new ConflictError('x'),   409, 'CONFLICT'],
  ])('%s → status %i / code %s', (err, status, code) => {
    expect(err.status).toBe(status);
    expect(err.code).toBe(code);
  });
});
