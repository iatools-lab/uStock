import {
  randomBytes,
  scrypt as callbackScrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(callbackScrypt);
export class AuthError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export const digest = (token) =>
  createHash("sha256").update(token).digest("hex");
export const secret = () => randomBytes(32).toString("base64url");
export function gmail(value) {
  const email = String(value || "")
    .trim()
    .toLowerCase();
  if (
    email.length > 254 ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/.test(
      email,
    )
  )
    throw new AuthError("Saisissez une adresse e-mail valide.");
  return email;
}
export function password(value) {
  if (typeof value !== "string" || value.length < 12 || value.length > 256)
    throw new AuthError(
      "Le mot de passe doit contenir entre 12 et 256 caractères.",
    );
  return value;
}
export async function hashPassword(value) {
  password(value);
  const salt = randomBytes(16).toString("hex");
  const key = await scrypt(value, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$32768$8$1$${salt}$${key.toString("hex")}`;
}
export async function verifyPassword(value, hash) {
  if (typeof value !== "string" || value.length > 256 || !hash) return false;
  const [type, n, r, p, salt, expected] = hash.split("$");
  if (
    type !== "scrypt" ||
    n !== "32768" ||
    r !== "8" ||
    p !== "1" ||
    !/^[a-f0-9]{32}$/.test(salt) ||
    !/^[a-f0-9]{128}$/.test(expected)
  )
    return false;
  const key = await scrypt(value, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return timingSafeEqual(key, Buffer.from(expected, "hex"));
}
export const safeUser = (r) => ({
  id: r.id,
  name: r.name,
  email: r.email,
  role: r.role,
  managerId: r.manager_id,
  active: r.active,
  mustChangePassword: r.must_change_password,
  version: r.version,
  googleConnected: Boolean(r.google_sub),
  passwordEnabled: Boolean(r.password_hash),
  createdAt: r.created_at,
  lastLoginAt: r.last_login_at,
});
