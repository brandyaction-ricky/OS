import { get } from "node:https";
import { json } from "node:stream/consumers";
import { ApiError } from "@/lib/http";
import { instagramHandle } from "../youtube-process/publishing-map.ts";

type Account = { id: string; username: string };
type Row = Record<string, unknown>;
type Page = { data: Row[]; paging?: { next?: string } };
const GRAPH = "https://graph.facebook.com/v27.0/";
const MEDIA_FIELDS = ["id", "username", "caption", "media_type", "media_product_type", "timestamp", "permalink"];
const LIMIT = 50;
// Never outlive the configured 60-day system user grant, even if Meta omits expires_in.
const MAX_LIFETIME_SECONDS = 60 * 24 * 60 * 60;

export function unifiedEnabled(): boolean {
  // Even a partially configured deployment must not fall back to broader legacy permissions.
  return [
    process.env.META_INSTAGRAM_UNIFIED_APP_ID, process.env.META_INSTAGRAM_UNIFIED_APP_SECRET,
    process.env.META_INSTAGRAM_UNIFIED_CONFIG_ID, process.env.META_INSTAGRAM_UNIFIED_HANDLES,
  ].some(value => value !== undefined);
}

function configurationError(): never {
  throw new ApiError(503, "META_NOT_CONFIGURED", "Instagram 통합 로그인 설정을 확인해 주세요.");
}

function invalidAccount(): never {
  throw new ApiError(400, "META_ACCOUNT_TYPE", "허용된 Instagram 계정만 선택했는지 확인해 주세요.");
}

function isId(value: unknown): value is string {
  return typeof value === "string" && /^[1-9]\d{0,29}$/.test(value);
}

function isRow(value: unknown): value is Row {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isToken(value: unknown): value is string {
  return typeof value === "string" && /^[!-~]+$/.test(value);
}

function allowedHandles() {
  const handles = new Set<string>();
  for (const raw of (process.env.META_INSTAGRAM_UNIFIED_HANDLES ?? "").split(",")) {
    const handle = instagramHandle(raw);
    if (!handle || !/^@?[a-zA-Z0-9_.]+$/.test(raw) || handles.has(handle)) configurationError();
    handles.add(handle);
  }
  return handles;
}

function configuration() {
  const clientId = process.env.META_INSTAGRAM_UNIFIED_APP_ID;
  const secret = process.env.META_INSTAGRAM_UNIFIED_APP_SECRET;
  const configId = process.env.META_INSTAGRAM_UNIFIED_CONFIG_ID;
  if (!isId(clientId) || !isId(configId) || !secret || /\s/.test(secret)) configurationError();
  return { clientId, secret, configId, allowed: allowedHandles() };
}

function settings(redirectUri: string) {
  if (!/^https:\/\/[^/?#]+/i.test(redirectUri) || /[\s?#\\]/.test(redirectUri) || !URL.canParse(redirectUri)) configurationError();
  const url = new URL(redirectUri);
  if (url.protocol !== "https:" || url.username || url.password) configurationError();
  return configuration();
}

export function unifiedReady(redirectUri: string): boolean {
  try {
    settings(redirectUri);
    return true;
  } catch {
    return false;
  }
}

export function unifiedAuthorizationUrl(state: string, redirectUri: string): string {
  const { clientId, configId } = settings(redirectUri);
  if (!state.trim()) throw new ApiError(400, "META_STATE_INVALID", "연결 요청을 다시 시작해 주세요.");
  // The permissions are fixed in the Meta configuration, never added by the caller.
  const query = new URLSearchParams({
    client_id: clientId, config_id: configId, display: "popup", override_default_response_type: "true",
    redirect_uri: redirectUri, response_type: "code", prompt: "login", state,
  });
  return `https://www.facebook.com/dialog/oauth?${query}`;
}

// Next fetch traces full URLs. Use TLS directly for the credential-bearing exchange,
// never follow redirects, and discard network errors and provider messages.
async function graph(path: string, params: Record<string, string>, token?: string): Promise<Row> {
  const stage = token ? "profile" : "short_token";
  let status: number | undefined;
  try {
    const url = GRAPH + path + "?" + new URLSearchParams(params);
    const body = await new Promise<unknown>((resolve, reject) => {
      const headers = token ? { authorization: "Bearer " + token } : {};
      get(url, { headers, signal: AbortSignal.timeout(15_000) }, reply => {
        status = reply.statusCode;
        json(reply).then(resolve, reject);
      }).once("error", reject);
    });
    if (status === 200 && isRow(body) && !("error" in body)) return body;
  } catch { /* Do not propagate the request URL or response body. */ }
  throw new ApiError(status === 401 || status === 403 ? 403 : 502, "META_CONNECTION_FAILED",
    "Meta 요청을 확인하지 못했습니다. 연결 설정과 권한을 확인해 주세요.", { stage, httpStatus: status });
}

function checkAccount(row: Row, allowed: Set<string>): Account {
  if (!isId(row.id) || typeof row.username !== "string" || !/^[a-zA-Z0-9_.]+$/.test(row.username)
    || !allowed.has(instagramHandle(row.username))) invalidAccount();
  return { id: row.id, username: row.username.toLowerCase() };
}

function hasNext(page: Row) {
  if (page.paging === undefined) return false;
  if (!isRow(page.paging)) invalidAccount();
  if (page.paging.next === undefined) return false;
  if (typeof page.paging.next !== "string" || !page.paging.next.trim()) invalidAccount();
  return true;
}

export async function exchangeUnifiedCode(code: string, redirectUri: string): Promise<{
  token: string; expiresAt: string; accounts: Account[]; businessId: string;
}> {
  const { clientId, secret, allowed } = settings(redirectUri);
  if (!code.trim()) throw new ApiError(400, "META_CODE_REQUIRED", "Meta 연결 코드가 없습니다.");
  const startedAt = Date.now();
  const { access_token: token, expires_in: seconds = 0 } = await graph("oauth/access_token", {
    client_id: clientId, client_secret: secret, redirect_uri: redirectUri, code,
  });
  if (!isToken(token) || typeof seconds !== "number" || !Number.isSafeInteger(seconds) || seconds < 0) {
    throw new ApiError(502, "META_TOKEN_MISSING", "유효한 Meta 인증 정보를 받지 못했습니다.", { stage: "short_token" });
  }
  const lifetime = Math.min(seconds || MAX_LIFETIME_SECONDS, MAX_LIFETIME_SECONDS);
  const expiresAt = new Date(startedAt + lifetime * 1000).toISOString();
  // /me is the business integration system user, not the Instagram account.
  const { client_business_id: businessId } = await graph("me", { fields: "client_business_id" }, token);
  if (!isId(businessId)) invalidAccount();
  const page = await graph("me/assigned_instagram_accounts", { fields: "id,username" }, token);
  if (!Array.isArray(page.data) || !page.data.length || page.data.length > allowed.size || hasNext(page)
    || (isRow(page.paging) && "previous" in page.paging)
    || (isRow(page.summary) && "total_count" in page.summary && page.summary.total_count !== page.data.length)) invalidAccount();
  const ids = new Set<string>();
  const accounts = page.data.map(row => {
    if (!isRow(row)) invalidAccount();
    const account = checkAccount(row, allowed);
    if (ids.has(account.id)) invalidAccount();
    ids.add(account.id);
    allowed.delete("@" + account.username);
    return account;
  });
  return { token, expiresAt, accounts, businessId };
}

export async function readUnifiedMedia(token: string, account: Account): Promise<Page> {
  const { allowed } = configuration();
  if (!isToken(token)) invalidAccount();
  const { id, username } = checkAccount(account, allowed);
  const page = await graph(id + "/media", { fields: MEDIA_FIELDS.join(","), limit: String(LIMIT) }, token);
  if (!Array.isArray(page.data)) invalidAccount();
  const data = page.data.slice(0, LIMIT).map(row => {
    if (!isRow(row) || typeof row.username !== "string" || row.username.toLowerCase() !== username) invalidAccount();
    return Object.fromEntries(MEDIA_FIELDS.filter(key => typeof row[key] === "string").map(key => [key, row[key]]));
  });
  // A provider paging URL can contain a token. Only the truncation flag may leave this module.
  return hasNext(page) || page.data.length > LIMIT ? { data, paging: { next: "more" } } : { data };
}
