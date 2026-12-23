// 제작 「최종 썸네일」 상세 수정: the shape a saved edit takes, checked where it is rendered and where 제작 stores it.
import { z } from "zod";
import { THUMB_FRAMES, THUMB_LOOK_COLORS, THUMB_LOOK_KICKERS, THUMB_LOOK_PICTURES, type ThumbLookColor, type ThumbLookKicker, type ThumbLookPicture } from "./thumb-style.ts";

export const thumbCopySchema = z.object({ text: z.string().trim().min(1).max(60), accent: z.string().trim().max(20).default("") }).strict();
const lineTune = z.object({ size: z.number().optional(), weight: z.union([z.literal(300), z.literal(400), z.literal(500), z.literal(600), z.literal(900)]).optional(),
  tracking: z.number().optional(), width: z.number().optional(), endGap: z.number().optional() }).strict().optional();
const keys = <K extends string>(record: Record<K, string>) => Object.keys(record) as [K, ...K[]];
const lookColor = z.enum(keys<ThumbLookColor>(THUMB_LOOK_COLORS)).optional();
/** 받쳐주는 라벨 (브랜디액션 규격 정본 v1.1 E). */
export const thumbLabelSchema = z.object({ big: z.string().trim().min(1).max(12), front: z.string().trim().max(8).optional(), source: z.string().trim().max(120).optional(), x: z.number().optional(), y: z.number().optional() }).strict();
/** 콜라주형 조립 설정 (대표 2026-12-17 2안) — kept with the channel card, the job, the candidate and the saved edit. */
export const thumbLookSchema = z.object({
  picture: z.enum(keys<ThumbLookPicture>(THUMB_LOOK_PICTURES)).optional(), kicker: z.enum(keys<ThumbLookKicker>(THUMB_LOOK_KICKERS)).optional(),
  colors: z.object({ kicker: lookColor, sub: lookColor, main: lookColor, accent: lookColor }).strict().optional(),
  tone: z.literal("cool").optional(), maxChars: z.number().int().min(4).max(30).optional(),
}).strict();
export const thumbEditSchema = z.object({
  frame: z.enum(THUMB_FRAMES).optional(), flip: z.boolean().optional(),
  size: z.number().min(56).max(220).optional(),
  photo: z.object({ scale: z.number(), x: z.number(), y: z.number(), brightness: z.number() }).strict().optional(),
  extras: z.array(z.object({ id: z.string().max(40), text: z.string().trim().min(1).max(20), color: z.enum(["ink", "accent", "red", "white", "tag"]),
    size: z.number(), x: z.number(), y: z.number() }).strict()).max(4).optional(),
  // 콜라주형 다듬기 (썸네일 요청 2026-12-01): the two lines moved and scaled together, the 한마디 apart, each line tuned. Ranges: cleanThumbEdit.
  block: z.object({ x: z.number(), y: z.number(), scale: z.number() }).strict().optional(),
  kickerAt: z.object({ x: z.number(), y: z.number() }).strict().optional(),
  kickerInk: z.literal("black").optional(), label: thumbLabelSchema.optional(),
  card: z.object({ image: z.string().max(200), x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive() }).strict().optional(),
  tune: z.object({ kicker: lineTune, sub: lineTune, main: lineTune }).strict().optional(),
  look: thumbLookSchema.optional(),
}).strict();
/** What 제작 keeps with a slot: the picture it was made from (a candidate or the PD's own photo), the copy, the edits, and whether a
 *  finished thumbnail was put in by hand over it (full — 「우리 틀로 돌아가기」 renders the edit again). */
export const thumbSavedEditSchema = thumbEditSchema.extend({
  candidate: z.string().uuid().optional(), image: z.string().max(200).optional(), copy: thumbCopySchema, full: z.boolean().optional(),
}).strict();
export type ThumbSavedEdit = z.infer<typeof thumbSavedEditSchema>;
