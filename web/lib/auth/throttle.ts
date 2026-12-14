import { createHmac } from "node:crypto";

/**
 * Claves del límite de intentos de inicio de sesión (REQ-005). Se guardan solo resúmenes HMAC
 * con un secreto del servidor, así la base nunca ve la IP ni el correo y nadie puede fabricar
 * la clave de otra persona.
 */
export function throttleKeys(secret: string, ip: string, email: string): { pair: string; ip: string } {
  const h = (v: string) => createHmac("sha256", secret).update(v).digest("hex");
  const normalizedIp = ip.trim() || "desconocida";
  return { pair: h(`pair|${normalizedIp}|${email.trim().toLowerCase()}`), ip: h(`ip|${normalizedIp}`) };
}

/** Primera IP de X-Forwarded-For (la que puso el proxy de la plataforma). */
export function clientIp(forwardedFor: string | null, realIp: string | null): string {
  return forwardedFor?.split(",")[0]?.trim() || realIp?.trim() || "";
}

export function retryMessage(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `Demasiados intentos. Vuelve a probar en ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`;
}
