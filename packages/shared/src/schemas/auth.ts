/**
 * Sign-in and password-change bodies (old `schemas/auth.py`).
 * The new password has length limits, can't be only spaces and must differ from the current one.
 */
import { z } from "zod";
import { email } from "./fields.js";

/** Long enough for any passphrase, short enough that hashing it can't be used to slow the host down. */
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_MIN_LENGTH = 8;

export const loginSchema = z.strictObject({
  email: email(),
  // Never trimmed: spaces are part of a password.
  password: z
    .string({ error: "Required." })
    .min(1, { error: "Required." })
    .max(PASSWORD_MAX_LENGTH, { error: `At most ${PASSWORD_MAX_LENGTH} characters.` }),
});
export type LoginBody = z.output<typeof loginSchema>;

/** Changing one's own password. Signs the user out everywhere else. */
export const changePasswordSchema = z
  .strictObject({
    currentPassword: z
      .string({ error: "Required." })
      .min(1, { error: "Required." })
      .max(PASSWORD_MAX_LENGTH, { error: `At most ${PASSWORD_MAX_LENGTH} characters.` }),
    newPassword: z.lazy(() => newPassword()),
  })
  .refine((body) => body.newPassword !== body.currentPassword, {
    error: "Choose a password different from the current one.",
    path: ["newPassword"],
  });
export type ChangePasswordBody = z.output<typeof changePasswordSchema>;

/** Rule for every new password (setup wizard, password change, reset). */
export const newPassword = () =>
  z
    .string({ error: "Required." })
    .min(PASSWORD_MIN_LENGTH, { error: `At least ${PASSWORD_MIN_LENGTH} characters.` })
    .max(PASSWORD_MAX_LENGTH, { error: `At most ${PASSWORD_MAX_LENGTH} characters.` })
    .refine((password) => password.trim() !== "", { error: "Must not be only spaces." });
