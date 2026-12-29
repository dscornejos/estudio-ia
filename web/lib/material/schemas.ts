import { z } from "zod";
import { stripInvisible } from "../text/invisible";
import { KINDS_REQUIRING_RIGHTS, UPLOAD_KINDS } from "./kinds";

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024 // 50 MB en plan gratuito de Supabase; 100 MB (REQ-011) al pasar a Pro;

export const createCourseSchema = z.object({
  name: z.string().trim().min(1).max(120),
  language: z.string().regex(/^[a-z]{2}$/).optional(),
  exam_date: z.iso.date().optional(),
});

export const updateCourseSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    subject_area: z.string().trim().min(1).max(60).nullable().optional(),
    exam_date: z.iso.date().nullable().optional(),
  })
  .refine((v) => v.name !== undefined || v.subject_area !== undefined || v.exam_date !== undefined, { message: "nada que cambiar" });

/** Reserva de subida (REQ-010..012, 030). El tamaño real se vuelve a comprobar en el worker. */
export const createUploadSchema = z
  .object({
    file_name: z
      .string()
      // Sin marcas de dirección: "tarea\u202Efdp.exe" se vería como "tareaexe.pdf".
      .transform(stripInvisible)
      .pipe(z.string().trim().min(1).max(255))
      .refine((n) => !/[\u0000-\u001f/\\]/.test(n), "nombre inválido"),
    bytes: z.number().int().min(1),
    kind: z.enum(UPLOAD_KINDS),
    rights_accepted: z.boolean().optional().default(false),
  })
  .refine((v) => !KINDS_REQUIRING_RIGHTS.includes(v.kind) || v.rights_accepted, {
    message: "falta la declaración de acceso legítimo",
    path: ["rights_accepted"],
  });

export const searchSchema = z.object({ q: z.string().trim().min(2).max(200) });

export function fieldErrors(error: z.ZodError): string {
  return [...new Set(error.issues.map((i) => i.path.join(".") || "body"))].join(", ");
}
