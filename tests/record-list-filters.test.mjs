import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const route = readFileSync(new URL("../app/api/v1/agent-records/route.ts", import.meta.url), "utf8");
const mcp = readFileSync(new URL("../lib/server/mcp.ts", import.meta.url), "utf8");

test("record list filters by brand, metadata keys and a date window", () => {
  assert.match(route, /query\.eq\("brand", filters\.brand\)/);
  assert.match(route, /\["dataSource", "dataSource"\], \["metricMode", "metricMode"\], \["channelId", "channelId"\]/);
  assert.match(route, /filters\.dateField === "day" \? "metadata->>day"/);
  assert.match(route, /T00:00:00\+09:00/);
  assert.match(route, /T23:59:59\.999\+09:00/);
  assert.match(route, /\.order\("id"/);
  assert.match(route, /sort: z\.enum\(\["updated_at", "created_at", "starts_at"\]\)\.default\("updated_at"\)/);
});

test("MCP list_records passes the filters through", () => {
  for (const name of ["brand", "data_source", "metric_mode", "channel_id", "from", "to", "date_field", "sort", "order"]) assert.match(mcp, new RegExp(`${name}: \\{ type: "string"`));
  assert.match(mcp, /\["data_source", "dataSource"\]/);
  assert.match(mcp, /\["date_field", "dateField"\]/);
});
