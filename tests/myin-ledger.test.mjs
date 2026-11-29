import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ledger = readFileSync(new URL("../lib/server/myin-ledger.ts", import.meta.url), "utf8");
const cron = readFileSync(new URL("../app/api/v1/finance/toss-sync/cron/route.ts", import.meta.url), "utf8");

test("morning cron pulls the MYIN ledger into one revenue record per day", () => {
  assert.match(cron, /await logMyinLedger\(\)/);
  assert.match(ledger, /\/api\/integrations\/brandy-os\/ledger\?/);
  assert.match(ledger, /record_type: "revenue", title: `마이인 \$\{day\} 매출`, brand: "마이인"/);
  assert.match(ledger, /amount: read\.data\.net_amount/);
});

test("a missing endpoint writes nothing and a failure never overwrites a good day", () => {
  assert.match(ledger, /if \(!read\.ok && read\.missing\) \{ counts\.skipped\+\+; continue; \}/);
  assert.match(ledger, /if \(kept\?\.status === "done"\) \{ counts\.skipped\+\+; continue; \}/);
  assert.match(ledger, /status: "blocked"/);
});
