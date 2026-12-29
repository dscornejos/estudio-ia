/** iPhone o iPad. El iPad se presenta como un Mac de escritorio; lo delata la pantalla táctil. */
export const isIos = (userAgent: string, maxTouchPoints: number) =>
  /iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && maxTouchPoints > 1);
