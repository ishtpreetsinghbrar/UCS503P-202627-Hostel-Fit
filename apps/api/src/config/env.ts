import { z } from 'zod';

const originSchema = z.url().refine((value) => {
  const url = URL.parse(value);
  return (
    url !== null &&
    ['https:', 'http:'].includes(url.protocol) &&
    url.origin === value
  );
}, 'Must be an exact HTTP(S) origin without a path');

const serverEnvSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    HOSTELFIT_MEALRANK_DEMO: z.enum(['0', '1']).optional(),
    HOSTELFIT_CLOUD_LAB: z.enum(['0', '1']).optional(),
    API_HOST: z.string().min(1).default('127.0.0.1'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    CSRF_SECRET: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .refine((value) => new Set(value).size >= 8),
    SESSION_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(900)
      .max(604800)
      .default(86400),
    SESSION_COOKIE_SECURE: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) =>
        value === undefined ? undefined : value === 'true',
      ),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((value) =>
        value === '' ? [] : value.split(',').map((origin) => origin.trim()),
      )
      .pipe(z.array(originSchema)),
    DATABASE_URL: z
      .url()
      .refine((value) =>
        ['postgresql:', 'postgres:'].includes(URL.parse(value)?.protocol ?? ''),
      ),
  })
  .superRefine((env, context) => {
    if (
      env.NODE_ENV !== 'production' &&
      env.SESSION_COOKIE_SECURE !== true &&
      (!['127.0.0.1', 'localhost', '::1'].includes(env.API_HOST) ||
        env.CORS_ORIGINS.some(
          (origin) =>
            !['127.0.0.1', 'localhost', '[::1]'].includes(
              URL.parse(origin)?.hostname ?? '',
            ),
        ))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['SESSION_COOKIE_SECURE'],
        message: 'Insecure development cookies require loopback only',
      });
    }
    if (env.NODE_ENV === 'production') {
      if (
        env.SESSION_COOKIE_SECURE === false ||
        env.CORS_ORIGINS.length === 0
      ) {
        context.addIssue({
          code: 'custom',
          path: ['SESSION_COOKIE_SECURE'],
          message:
            'Production requires secure cookies and explicit browser origins',
        });
      }
      if (env.CORS_ORIGINS.some((origin) => !origin.startsWith('https://'))) {
        context.addIssue({
          code: 'custom',
          path: ['CORS_ORIGINS'],
          message: 'Production origins require HTTPS',
        });
      }
      if (['debug', 'trace'].includes(env.LOG_LEVEL)) {
        context.addIssue({
          code: 'custom',
          path: ['LOG_LEVEL'],
          message: 'Verbose production logging is prohibited',
        });
      }
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(
  input: Record<string, string | undefined>,
): ServerEnv {
  const result = serverEnvSchema.safeParse(input);
  if (!result.success) {
    // Never include supplied values, connection strings, or Zod's full error object.
    const fields = [
      ...new Set(result.error.issues.map((issue) => issue.path.join('.'))),
    ];
    throw new Error(`Invalid server configuration: ${fields.join(', ')}`);
  }
  return result.data;
}
