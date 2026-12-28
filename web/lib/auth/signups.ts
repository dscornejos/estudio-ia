/** SIGNUPS=closed: la app es privada y no se crean cuentas (la base también lo impide, ver signup_allowlist). */
export function signupsClosed(env: Record<string, string | undefined> = process.env): boolean {
  return env.SIGNUPS === "closed";
}
