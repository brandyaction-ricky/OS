import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { auditChannelAction } from "./channel-access";
import { exchangeUnifiedCode, readUnifiedMedia } from "./instagram-unified";
import { decryptMetaToken, encryptMetaToken, metaMode, metaRedirectUri, type MetaConnection } from "./meta-oauth";

const TYPE = "INSTAGRAM_UNIFIED_READ";

export async function saveUnifiedConnections(ownerId: string, code: string) {
  if (metaMode() !== "live") throw new ApiError(503, "META_MODE_NOT_LIVE", "실제 연결 모드가 아닙니다.");
  const db = createServiceSupabase();
  const profile = await db.from("os_profiles").select("id,is_active,role,must_change_password").eq("id", ownerId).maybeSingle();
  if (profile.error || !profile.data?.is_active || profile.data.role !== "admin" || profile.data.must_change_password) {
    throw new ApiError(403, "CHANNEL_ACCESS_DENIED", "활성 관리자 계정으로 다시 시작해 주세요.");
  }
  const grant = await exchangeUnifiedCode(code, metaRedirectUri());
  const existing = await db.from("os_meta_connections").select("external_account_id,account_name,account_type,connected_at")
    .eq("owner_id", ownerId).eq("platform", "instagram");
  if (existing.error || !existing.data) throw new ApiError(503, "META_SCHEMA_REQUIRED", "기존 Instagram 계정을 확인하지 못했습니다.");
  const previous = existing.data;
  for (const account of grant.accounts) {
    if (previous.some(row => {
      const sameName = row.account_name.replace(/^@/, "").toLowerCase() === account.username;
      const sameId = row.external_account_id === account.id;
      return sameName !== sameId || (sameId && row.account_type !== TYPE);
    })) throw new ApiError(409, "CHANNEL_REPLACEMENT_REQUIRED", "기존 연결과 선택한 계정이 다릅니다.");
  }
  // One consent may cover multiple accounts. Verify every feed before writing any row.
  await Promise.all(grant.accounts.map(account => readUnifiedMedia(grant.token, account)));
  const now = new Date().toISOString();
  if (Date.parse(grant.expiresAt) <= Date.now()) throw new ApiError(409, "META_TOKEN_EXPIRED", "다시 연결해 주세요.");
  const rows = grant.accounts.map(({ id, username }) => ({
    owner_id: ownerId, platform: "instagram", external_account_id: id, account_name: username, account_type: TYPE,
    scopes: ["instagram_basic"], token_expires_at: grant.expiresAt,
    encrypted_access_token: encryptMetaToken(JSON.stringify({
      version: 1, ownerId, id, username, businessId: grant.businessId, token: grant.token,
      appId: process.env.META_INSTAGRAM_UNIFIED_APP_ID, configId: process.env.META_INSTAGRAM_UNIFIED_CONFIG_ID,
    })),
    status: "connected", connected_at: previous.find(row => row.external_account_id === id)?.connected_at ?? now,
    updated_at: now, last_success_at: now, last_error_code: null,
  }));
  // One statement, no team_shared column. Inserts get the private default and renewals preserve existing preferences.
  const { data, error } = await db.from("os_meta_connections").upsert(rows, {
    onConflict: "owner_id,platform,external_account_id", defaultToNull: false,
  }).select("external_account_id");
  if (error?.code === "23505") throw new ApiError(409, "CHANNEL_ALREADY_CONNECTED", "이미 다른 OS 계정에 연결되어 있습니다.");
  if (error || data?.length !== rows.length) throw new ApiError(500, "META_CONNECTION_SAVE_FAILED", "Instagram 계정을 저장하지 못했습니다.");
  await auditChannelAction(ownerId, ownerId, "instagram", "발행 이력 조회 연결 " + rows.length + "건");
}

// The bearer token may authorize more than one account. Bind each encrypted copy to a
// single owner and account and expose only the media result, never the credential.
export async function readUnifiedHistory(connection: MetaConnection) {
  if (metaMode() !== "live" || connection.platform !== "instagram" || connection.account_type !== TYPE
    || connection.scopes?.length !== 1 || connection.scopes[0] !== "instagram_basic") {
    throw new ApiError(403, "CHANNEL_ACCESS_DENIED", "Instagram 조회용 연결을 확인해 주세요.");
  }
  if (connection.status !== "connected" || !(Date.parse(connection.token_expires_at) > Date.now())) {
    throw new ApiError(409, "META_TOKEN_EXPIRED", "내 계정에서 Instagram을 다시 연결해 주세요.");
  }
  let sealed;
  try { sealed = JSON.parse(decryptMetaToken(connection.encrypted_access_token)); }
  catch { throw new ApiError(409, "META_TOKEN_INVALID", "연결 정보를 확인할 수 없습니다."); }
  if (sealed?.version !== 1 || sealed.ownerId !== connection.owner_id || sealed.id !== connection.external_account_id
    || sealed.username !== connection.account_name || sealed.appId !== process.env.META_INSTAGRAM_UNIFIED_APP_ID
    || sealed.configId !== process.env.META_INSTAGRAM_UNIFIED_CONFIG_ID) {
    throw new ApiError(409, "META_TOKEN_INVALID", "연결한 계정과 일치하지 않습니다.");
  }
  return readUnifiedMedia(sealed.token, { id: sealed.id, username: sealed.username });
}
