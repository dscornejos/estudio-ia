/** Estado que devuelven las Server Actions de los formularios de cuenta. */
export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string>;
};

export const initialState: FormState = {};
