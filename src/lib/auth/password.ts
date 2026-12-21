import "server-only";
import bcrypt from "bcryptjs";

const ROUNDS = 12;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, ROUNDS);
}

export function verifyPassword(plain: string, hash: string | null | undefined): Promise<boolean> {
  // Always run a comparison to reduce user-enumeration timing differences.
  return bcrypt.compare(plain, hash || "$2b$12$C6UzMDM.H6dfI/f/IKcEeO5ZB8Xr6Q3Q1z9nG0nY6VgYV8QJp1h1e");
}
