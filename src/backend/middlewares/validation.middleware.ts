import { z, ZodSchema } from 'zod';
import { ValidationError } from '../errors/app-error';

/**
 * Validates data against a Zod schema.
 * Throws a formatted ValidationError if parsing fails.
 */
export function validateInput<T>(schema: ZodSchema<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues ?? [];
    const errorDetails = issues.map(err => ({
      path: err.path.join('.'),
      message: err.message,
      code: err.code,
    }));
    throw new ValidationError('Validation error on input data', errorDetails);
  }
  return result.data;
}

/**
 * Helper to safely extract and validate JSON body from a Request.
 */
export async function validateRequestBody<T>(req: Request, schema: ZodSchema<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new ValidationError('Invalid JSON body format');
  }
  return validateInput(schema, body);
}

/**
 * Helper to extract and validate URL query search parameters.
 */
export function validateQueryParams<T>(url: string, schema: ZodSchema<T>): T {
  const { searchParams } = new URL(url);
  const paramsObject: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    paramsObject[key] = value;
  });
  return validateInput(schema, paramsObject);
}
