/** Where a photo sits in its frame. `x` and `y` are in widths of the frame, so the same values
 *  give the same picture on the screen and in the saved file. */
export type Crop = { zoom: number; x: number; y: number; turns: number };

export const START_CROP: Crop = { zoom: 1, x: 0, y: 0, turns: 0 };
export const MAX_ZOOM = 5;

type Size = { width: number; height: number };

/** Size of the photo, in widths of the frame. At zoom 1 it just covers the frame. */
function shown(photo: Size, aspect: number, { zoom, turns }: Crop) {
  const [w, h] = turns % 2 ? [photo.height, photo.width] : [photo.width, photo.height];
  const cover = Math.max(1 / w, 1 / aspect / h) * zoom;
  return { w: w * cover, h: h * cover };
}

/** The zoom at which the whole photo is visible, with room left around it. */
export function wholeZoom(photo: Size, aspect: number, turns: number) {
  const { w, h } = shown(photo, aspect, { ...START_CROP, turns });
  return Math.min(1, 1 / w, 1 / aspect / h);
}

/** Keeps the photo over the frame, and in its middle on a side where it is smaller. */
export function keepInFrame(photo: Size, aspect: number, crop: Crop): Crop {
  const zoom = Math.min(MAX_ZOOM, Math.max(wholeZoom(photo, aspect, crop.turns), crop.zoom));
  const { w, h } = shown(photo, aspect, { ...crop, zoom });
  const limit = (v: number, room: number) => Math.min(room, Math.max(-room, v)) + 0;
  return {
    ...crop,
    zoom,
    x: limit(crop.x, Math.max(0, (w - 1) / 2)),
    y: limit(crop.y, Math.max(0, (h - 1 / aspect) / 2)),
  };
}

/** Draws the frame: on the screen while choosing, then once more in the saved file. */
export function drawCrop(
  canvas: HTMLCanvasElement,
  photo: Size & CanvasImageSource,
  aspect: number,
  crop: Crop,
) {
  const ctx = canvas.getContext("2d")!;
  const unit = canvas.width;
  const { w, h } = shown(photo, aspect, crop);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.save();
  ctx.translate((0.5 + crop.x) * unit, (0.5 / aspect + crop.y) * unit);
  ctx.rotate((crop.turns * Math.PI) / 2);
  const [dw, dh] = crop.turns % 2 ? [h, w] : [w, h];
  ctx.drawImage(photo, (-dw / 2) * unit, (-dh / 2) * unit, dw * unit, dh * unit);
  ctx.restore();
}
