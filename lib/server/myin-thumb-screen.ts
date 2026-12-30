import { getSharp } from "next/dist/server/image-optimizer";

/** 첫 화면에 썸네일 그대로 (대표 확정 견본 2026-12-30): where the whole thumbnail stands on the 1920×1080 screen — nothing of it reaches the subtitle bar (y925). */
const PLACE = { width: 1493, height: 840, left: 214, top: 20 };

/** The confirmed thumbnail whole on one screen, its own corner colour around it. bg: which subtitle bar reads on that colour. */
export async function thumbScreen(bytes: Buffer): Promise<{ png: Buffer; bg: "white" | "black" }> {
  const sharp = getSharp(undefined), limits = { limitInputPixels: 40_000_000 };
  const flat = await sharp(bytes, limits).rotate().flatten({ background: "#ffffff" }).toColourspace("srgb").png().toBuffer();
  const [r, g, b] = await sharp(flat, limits).extract({ left: 0, top: 0, width: 8, height: 8 }).resize(1, 1).toColourspace("srgb").removeAlpha().raw().toBuffer();
  const background = { r, g, b };
  const whole = await sharp(flat, limits).resize(PLACE.width, PLACE.height, { fit: "contain", background }).png().toBuffer();
  const png = await sharp({ create: { width: 1920, height: 1080, channels: 3, background } }).composite([{ input: whole, left: PLACE.left, top: PLACE.top }]).png().toBuffer();
  return { png, bg: 0.299 * r + 0.587 * g + 0.114 * b < 128 ? "black" : "white" };
}
