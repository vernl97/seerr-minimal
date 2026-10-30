import type { RequestHandler } from 'express';

type FieldType = 'string' | 'number' | 'boolean' | 'number[]' | 'string[]';

// A trailing '?' marks a field as optional (it may also be null)
export type BodyShape = Record<string, FieldType | `${FieldType}?`>;

const matches = (value: unknown, type: FieldType): boolean => {
  switch (type) {
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'number[]':
      return Array.isArray(value) && value.every((v) => matches(v, 'number'));
    case 'string[]':
      return Array.isArray(value) && value.every((v) => typeof v === 'string');
    default:
      return typeof value === type;
  }
};

/**
 * Checks the JSON body against `shape` and replaces it with only the listed
 * fields, so handlers never see unexpected keys or types.
 */
// Typed loosely so it fits routes with any params/body generics
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyHandler = RequestHandler<any, any, any>;

export const validateBody =
  (shape: BodyShape): AnyHandler =>
  (req, _res, next) => {
    const body: unknown = req.body ?? {};
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return next({ status: 400, message: 'Request body must be an object.' });
    }

    const clean: Record<string, unknown> = {};
    for (const [key, spec] of Object.entries(shape)) {
      const optional = spec.endsWith('?');
      const type = spec.replace('?', '') as FieldType;
      const value = (body as Record<string, unknown>)[key];

      if (value === undefined || (optional && value === null)) {
        if (!optional) {
          return next({ status: 400, message: `${key} is required.` });
        }
        if (value === null) {
          clean[key] = null;
        }
        continue;
      }
      if (!matches(value, type)) {
        return next({ status: 400, message: `${key} must be a ${type}.` });
      }
      clean[key] = value;
    }

    req.body = clean;
    next();
  };
