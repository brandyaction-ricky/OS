// 제작 「최종 썸네일」 상세 수정: the shape a saved edit takes, checked where it is rendered and where 제작 stores it.
import { z } from "zod";
import { THUMB_FRAMES } from "./thumb-style.ts";

export const thumbCopySchema = z.object({ text: z.string().trim().min(1).max(60), accent: z.string().trim().max(20).default("") }).strict();
const lineTune = z.object({ size: z.number().optional(), weight: z.union([z.literal(300), z.literal(400), z.literal(500), z.literal(600), z.literal(900)]).optional(),
  tracking: z.number().optional(), width: z.number().optional(), endGap: z.number().optional() }).strict().optional();
export const thumbEditSchema = z.object({
  frame: z.enum(THUMB_FRAMES).optional(), flip: z.boolean().optional(),
  size: z.number().min(56).max(220).optional(),
  photo: z.object({ scale: z.number(), x: z.number(), y: z.number(), brightness: z.number() }).strict().optional(),
  extras: z.array(z.object({ id: z.string().max(40), text: z.string().trim().min(1).max(20), color: z.enum(["ink", "accent", "red", "white", "tag"]),
    size: z.number(), x: z.number(), y: z.number() }).strict()).max(4).optional(),
  // 콜라주형 다듬기 (썸네일 요청 2026-12-01): the two lines moved and scaled together, the 한마디 apart, each line tuned. Ranges: cleanThumbEdit.
  block: z.object({ x: z.number(), y: z.number(), scale: z.number() }).strict().optional(),
  kickerAt: z.object({ x: z.number(), y: z.number() }).strict().optional(),
  tune: z.object({ kicker: lineTune, sub: lineTune, main: lineTune }).strict().optional(),
}).strict();
/** What 제작 keeps with a slot: the picture it was made from (a candidate or the PD's own photo), the copy, the edits, and whether a
 *  finished thumbnail was put in by hand over it (full — 「우리 틀로 돌아가기」 renders the edit again). */
export const thumbSavedEditSchema = thumbEditSchema.extend({
  candidate: z.string().uuid().optional(), image: z.string().max(200).optional(), copy: thumbCopySchema, full: z.boolean().optional(),
}).strict();
export type ThumbSavedEdit = z.infer<typeof thumbSavedEditSchema>;
