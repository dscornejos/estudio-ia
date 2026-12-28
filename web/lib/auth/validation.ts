import { z } from "zod";

const email = z.email("Escribe un correo válido.").max(254);
const password = z
  .string()
  .min(10, "La contraseña debe tener al menos 10 caracteres.")
  .max(72, "La contraseña puede tener como máximo 72 caracteres.")
  .regex(/[A-Za-z]/, "La contraseña debe tener al menos una letra.")
  .regex(/\d/, "La contraseña debe tener al menos un número.");

const checked = (v: FormDataEntryValue | null) => v === "on" || v === "true";

export const signupSchema = z.object({
  email,
  password,
  display_name: z.string().trim().min(1, "Escribe cómo quieres que te llamemos.").max(60),
  age: z.enum(["16_o_mas", "menor_16"], { error: "Indica si tienes 16 años o más." }),
  accept_terms: z.literal(true, { error: "Debes aceptar los términos y la política de privacidad." }),
  product_emails: z.boolean(),
});
export type SignupInput = z.infer<typeof signupSchema>;

export function parseSignup(form: FormData) {
  return signupSchema.safeParse({
    email: form.get("email"),
    password: form.get("password"),
    display_name: form.get("display_name"),
    age: form.get("age"),
    accept_terms: checked(form.get("accept_terms")),
    product_emails: checked(form.get("product_emails")),
  });
}

export const loginSchema = z.object({ email, password: z.string().min(1, "Escribe tu contraseña.").max(72) });
export const resetRequestSchema = z.object({ email });
export const newPasswordSchema = z
  .object({ password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "Las contraseñas no coinciden.", path: ["confirm"] });
export const profileSchema = z.object({ display_name: z.string().trim().min(1, "Escribe un nombre.").max(60) });

/** Primer mensaje de error de cada campo, para mostrarlo junto al campo. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

/** Solo rutas internas, para no permitir redirecciones abiertas. */
export function safeNext(next: string | null | undefined, fallback = "/cuenta"): string {
  // Los navegadores borran tabuladores y saltos de línea de una URL: "/<tab>/otro.com" acaba en "//otro.com".
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\\\u0000-\u001f]/.test(next)) return fallback;
  return next;
}
