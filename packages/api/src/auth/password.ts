/**
 * Argon2id password hashing (ADR 0005): 19 MiB, 2 passes, 1 lane.
 * Unlike the old bcrypt, every byte of a long password counts. `burnPasswordCheck` evens out timing.
 *
 * Those are OWASP's baseline parameters, about 20–40 ms on an office PC. bcrypt silently ignored
 * everything after the 72nd byte of a password.
 */
import { hash, verify, type Options } from "@node-rs/argon2";

/** The algorithm is left at the library default, Argon2id (its `const enum` can't be imported here). */
const OPTIONS: Options = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

/** Never throws: a malformed stored hash counts as a wrong password. */
export async function verifyPassword(storedHash: string, password: string): Promise<boolean> {
  try {
    return await verify(storedHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | null = null;

/**
 * Spends the same time as a real check, so "no such account" and "wrong password" can't be told
 * apart by timing (the old app learnt this the hard way).
 */
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword("not-a-real-password-just-for-timing");
  await verifyPassword(await dummyHash, password);
}
