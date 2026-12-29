// Abre una foto HEIC fuera del hilo de la página: tarda unos segundos. Lo usa lib/material/photos.ts.
/* global importScripts, libheif */
importScripts("/heif/libheif.js");
self.onmessage = async ({ data }) => {
  try {
    const lib = await libheif();
    const [image] = new lib.HeifDecoder().decode(data);
    const [width, height] = [image.get_width(), image.get_height()];
    const pixels = { data: new Uint8ClampedArray(width * height * 4), width, height };
    await new Promise((ok, fail) => image.display(pixels, (r) => (r ? ok() : fail(new Error("heic")))));
    self.postMessage({ width, height, pixels: pixels.data.buffer }, [pixels.data.buffer]);
  } catch {
    self.postMessage(null);
  }
};
