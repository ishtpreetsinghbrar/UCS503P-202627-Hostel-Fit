import { z } from 'zod';

export const emailSchema = z.string().max(320).trim().pipe(z.email().max(254));
export const passwordSchema = z
  .string()
  .max(256)
  .refine((value) => {
    const length = Array.from(value).length;
    return (
      !/[\uD800-\uDFFF]/u.test(value) &&
      length >= 15 &&
      length <= 128 &&
      new TextEncoder().encode(value).length <= 512
    );
  }, 'Password must contain 15–128 characters and at most 512 UTF-8 bytes');
export const registerRequestSchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
});
export const loginRequestSchema = registerRequestSchema;
export const changePasswordRequestSchema = z.strictObject({
  currentPassword: passwordSchema,
  newPassword: passwordSchema,
});
export const emptyAuthRequestSchema = z.strictObject({});
export const identitySchema = z.strictObject({
  id: z.uuid(),
  email: z.email(),
  role: z.enum(['STUDENT', 'ADMIN']),
});
export const sessionResponseSchema = z.strictObject({ user: identitySchema });
export const csrfResponseSchema = z.strictObject({
  csrfToken: z.string().regex(/^[a-f0-9]{64}$/),
});
export const authSuccessSchema = z.strictObject({ ok: z.literal(true) });
export type AuthIdentity = z.infer<typeof identitySchema>;
