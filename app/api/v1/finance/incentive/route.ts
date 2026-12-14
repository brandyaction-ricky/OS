import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { authenticateRequest, type RequestActor } from "@/lib/server/auth";
import { createServiceSupabase } from "@/lib/supabase/server";
import { incentiveConfigProblem, type IncentiveConfig } from "@/lib/finance/incentive";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };

const person = z.object({ name: z.string().trim().min(1).max(40), rate: z.number().gt(0).max(100) });
const configSchema = z.object({
  edu: z.array(person).max(30),
  myin: z.array(person).max(30),
  team: z.array(z.string().trim().min(1).max(40)).max(60),
});
const putSchema = z.object({ config: configSchema, expectedVersion: z.number().int().min(1) });

/** Only members listed in os_incentive_viewers (대표 결정: 정호·리키·시아). Admin role alone is not enough. */
async function viewer(request: Request): Promise<RequestActor> {
  const actor = await authenticateRequest(request);
  if (actor.type !== "user") throw new ApiError(403, "USER_SESSION_REQUIRED", "직원 로그인으로 열어 주세요.");
  const { data, error } = await createServiceSupabase().from("os_incentive_viewers").select("member_id").eq("member_id", actor.id).maybeSingle();
  if (error) throw setupOrFail(error);
  if (!data) throw new ApiError(403, "INCENTIVE_FORBIDDEN", "인센티브 계산기는 정해진 사람만 볼 수 있어요.");
  return actor;
}
function setupOrFail(error: { code?: string }) {
  if (error.code === "42P01" || error.code === "PGRST205") return new ApiError(503, "INCENTIVE_SETUP_REQUIRED", "인센티브 계산기 준비가 아직 끝나지 않았어요.");
  return new ApiError(503, "INCENTIVE_UNAVAILABLE", "인센티브 설정을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.");
}

export async function GET(request: Request) {
  try {
    await viewer(request);
    const { data, error } = await createServiceSupabase().from("os_incentive_settings").select("config,version,updated_at").eq("id", 1).single();
    if (error) throw setupOrFail(error);
    const parsed = configSchema.safeParse(data.config);
    const config: IncentiveConfig = parsed.success ? parsed.data : { edu: [], myin: [], team: [] };
    return NextResponse.json({ config, version: data.version, updatedAt: data.updated_at }, { headers: noStore });
  } catch (error) { return apiErrorResponse(error); }
}

export async function PUT(request: Request) {
  try {
    const actor = await viewer(request);
    const input = putSchema.safeParse(await parseJson(request, 20_000));
    if (!input.success) throw new ApiError(400, "INCENTIVE_INVALID", "이름과 비율을 다시 확인해 주세요.");
    const problem = incentiveConfigProblem(input.data.config);
    if (problem) throw new ApiError(400, "INCENTIVE_INVALID", problem);
    const { data, error } = await createServiceSupabase().from("os_incentive_settings")
      .update({ config: input.data.config, version: input.data.expectedVersion + 1, updated_by: actor.id, updated_at: new Date().toISOString() })
      .eq("id", 1).eq("version", input.data.expectedVersion).select("version,updated_at").maybeSingle();
    if (error) throw setupOrFail(error);
    if (!data) throw new ApiError(409, "INCENTIVE_VERSION_CONFLICT", "다른 사람이 먼저 바꿨어요. 화면을 새로 연 뒤 다시 저장해 주세요.");
    return NextResponse.json({ version: data.version, updatedAt: data.updated_at }, { headers: noStore });
  } catch (error) { return apiErrorResponse(error); }
}
