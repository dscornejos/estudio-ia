/** Estado que devuelven las Server Actions de los formularios de cuenta. */
export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string>;
  /** Lo escrito, para no pedirlo otra vez: React vacía el formulario al terminar la acción. Nunca la contraseña. */
  values?: Record<string, string>;
};

export const initialState: FormState = {};
