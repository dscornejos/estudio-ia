/** Tema elegido en este dispositivo: "light", "dark" o, si no hay nada guardado, el del sistema. */
export const THEME_KEY = "estudiora-tema";

export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
