import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { inspectMigrationBaseline } from "../tools/check-migration-baseline.mjs";
import { inspectSupabaseTooling } from "../tools/check-supabase-tooling.mjs";

test("the active chain records production assets and knowledge image links with separate approval gates", async () => {
  const result = await inspectMigrationBaseline();
  const manifest = JSON.parse(await readFile(new URL("../supabase/migration-baseline.json", import.meta.url), "utf8"));
  const lifecycle = manifest.forwardMigrations.find(entry => entry.file === "20260929025147_knowledge_attachment_lifecycle.sql");
  const teamSharing = manifest.forwardMigrations.find(entry => entry.file === "20260929062422_share_team_documents_with_all_members.sql");
  const productionAssets = manifest.forwardMigrations.find(entry => entry.file === "20260930234912_content_production_assets.sql");
  const knowledgeAssets = manifest.forwardMigrations.find(entry => entry.file === "20261001060319_knowledge_asset_links.sql");
  const legacyTeamMenus = manifest.forwardMigrations.find(entry => entry.file === "20261010111824_hr_legacy_team_menu_control.sql");
  const designatedHalfDay = manifest.forwardMigrations.find(entry => entry.file === "20261010111840_hr_designated_half_day.sql");
  const canonicalPublisherGate = manifest.forwardMigrations.find(entry => entry.file === "20261010134233_canonical_publisher_gate.sql");
  const canonicalConflictResponse = manifest.forwardMigrations.find(entry => entry.file === "20261010135038_canonical_conflict_response.sql");
  const contentAutomation = manifest.forwardMigrations.find(entry => entry.file === "20261011003653_content_automation_v07.sql");
  const atomicTopic = manifest.forwardMigrations.find(entry => entry.file === "20261011003703_content_automation_atomic_topic.sql");
  const teamMeetings = manifest.forwardMigrations.find(entry => entry.file === "20261011053002_team_meetings_v1.sql");

  assert.equal(result.status, "ready");
  assert.equal(result.decision, "apply");
  assert.equal(result.integrityValid, true);
  assert.equal(result.readyToApply, false);
  const expectedPending = ["20260922003000_telegram_team_workflow.sql", "20260923070000_youtube_voice_media.sql", "20260924010000_youtube_voice_timing.sql", "20260924090000_youtube_character_assets.sql", "20260924150000_youtube_narrated_video.sql", "20260930234912_content_production_assets.sql", "20261001060319_knowledge_asset_links.sql", "20261002152810_connection_check_evidence.sql", "20261002193500_agent_document_write_status_policy.sql", "20261002202443_personal_work_notifications.sql", "20261003044602_final_os_channel_connections.sql", "20261003054936_channel_publication_guards_and_comments.sql", "20261003122206_knowledge_page_tree.sql", "20261003143000_document_approval_assignments.sql", "20261003151000_document_change_proposals.sql", "20261003162000_appeal_candidate_comments.sql", "20261003174000_shared_agent_accounts.sql", "20261003183000_document_steward.sql", "20261003190000_audit_version_time_index.sql", "20261004040710_canonical_source_workflow.sql", "20261004131203_content_publication_approval_checkpoints.sql", "20261007085710_finance_ledger.sql", "20261008054911_finance_toss_sync.sql", "20261008063500_finance_toss_sync_store_alias.sql", "20261008081909_member_menu_access.sql", "20261008105831_member_menu_access_index.sql", "20261008180150_hr_labor.sql", "20261008180414_knowledge_workspace.sql", "20261009022419_hr_single_read_policies.sql", "20261009023548_knowledge_conflict_response.sql", "20261010012228_notification_guard_workspace_compatibility.sql", "20261010111824_hr_legacy_team_menu_control.sql", "20261010111840_hr_designated_half_day.sql", "20261010134233_canonical_publisher_gate.sql", "20261010135038_canonical_conflict_response.sql", "20261011003653_content_automation_v07.sql", "20261011003703_content_automation_atomic_topic.sql", "20261011053002_team_meetings_v1.sql", "20261011061610_team_absences_read.sql", "20261013060000_designated_approver_own_proposals.sql", "20261013093500_agent_trash_and_owner_canonical_apply.sql", "20261014031500_designated_approver_everywhere.sql", "20261015130000_youtube_process_v1.sql", "20261018100000_remove_self_approval_block.sql", "20261018120000_threads_team_review.sql", "20261020010000_youtube_voice_wav.sql", "20261022090000_document_sharing.sql", "20261025090000_toss_sync_by_business.sql", "20261025120000_team_meeting_archive.sql", "20261026090000_service_role_statement_timeout.sql", "20261027120000_render_engine_bucket.sql", "20261028090000_link_manager_utm.sql", "20261028100000_utm_content_case.sql", "20261028190000_development_comment_edit.sql", "20261029052357_threads_personal_api_publication.sql", "20261029090000_document_rls_inline.sql", "20261029100000_content_metric_window.sql", "20261029110000_audit_time_indexes.sql", "20261029120000_finance_tax_invoices.sql", "20261030090000_finance_staff_cards.sql", "20261030120000_telegram_meeting_share.sql", "20261031090000_knowledge_search_speed.sql", "20261031120000_company_files_folders.sql", "20261103100000_content_metric_snapshot_index.sql", "20261104120000_approver_agent_shared_document_edit.sql", "20261106120000_image_creative_zip_exports.sql", "20261107120000_youtube_connections_per_channel.sql", "20261107150000_meta_connections_per_account.sql", "20261108090000_note_owner_only.sql", "20261110140000_image_creative_approval_writes.sql", "20261112220000_content_metric_window_v2.sql", "20261112230000_content_metric_summary.sql", "20261113090000_content_metric_summary_reach.sql", "20261113100000_finance_purchase_invoices.sql", "20261116052725_meeting_conflict_no_retry.sql", "20261117220000_notification_voice_start.sql", "20261123070000_meeting_long_notes_one_open.sql", "20261124090000_content_metric_day_table.sql", "20261128120000_canon_review_simple.sql", "20261128130000_document_library.sql", "20261129120000_channel_metric_record_type.sql", "20261129150000_broll_clips.sql", "20261209130000_agent_write_no_limit.sql", "20261209150000_liveklass_ga_sales.sql", "20261210160000_meeting_agenda_append.sql", "20261214080000_release_notice_receipts.sql", "20261214120000_incentive_settings.sql", "20261216150000_youtube_finder.sql", "20261216220000_youtube_finder_thumbs.sql", "20261221120000_team_work_process.sql", "20261222120000_trash_edu_question.sql", "20261222180000_meeting_confirm_by_attendee.sql", "20261230140500_threads_video_review.sql", "20270102114000_kkachi_owner_schedule.sql"];
  assert.deepEqual(result.pendingApprovalMigrations, expectedPending);
  assert.equal(result.baselinePresent, true);
  assert.equal(result.activeMigrationCount, 114);
  assert.equal(result.archivedMigrationCount, 14);
  const workspace = manifest.forwardMigrations.find(entry => entry.file === "20261008180414_knowledge_workspace.sql");
  assert.equal(workspace.requiresApproval, true);
  assert.equal(workspace.developmentApprovedAt, "2026-10-09");
  assert.equal(workspace.productionApprovedAt, null);
  assert.deepEqual(workspace.appliedEnvironments, ["development"]);
  assert.deepEqual(lifecycle.appliedEnvironments, ["development", "production"]);
  assert.equal(lifecycle.requiresApproval, false);
  assert.deepEqual(teamSharing.appliedEnvironments, ["development", "production"]);
  assert.equal(teamSharing.requiresApproval, false);
  assert.deepEqual(productionAssets.appliedEnvironments, ["development", "production"]);
  assert.equal(productionAssets.developmentApprovedAt, "2026-10-01");
  assert.equal(productionAssets.productionApprovedAt, "2026-10-01");
  assert.equal(productionAssets.requiresApproval, true);
  assert.equal(knowledgeAssets.requiresApproval, true);
  assert.equal(knowledgeAssets.developmentApprovedAt, "2026-10-01");
  assert.equal(knowledgeAssets.productionApprovedAt, "2026-10-01");
  assert.deepEqual(knowledgeAssets.appliedEnvironments, ["development", "production"]);
  const hrPolicy = manifest.forwardMigrations.find(entry => entry.file === "20261009022419_hr_single_read_policies.sql");
  assert.deepEqual(hrPolicy.appliedEnvironments, ["development"]);
  assert.equal(hrPolicy.requiresApproval, true);
  for (const migration of [legacyTeamMenus, designatedHalfDay, canonicalPublisherGate, canonicalConflictResponse]) {
    assert.equal(migration.developmentApprovedAt, "2026-10-10");
    assert.equal(migration.productionApprovedAt, null);
    assert.deepEqual(migration.appliedEnvironments, ["development"]);
  }
  for (const migration of [contentAutomation, atomicTopic]) {
    assert.equal(migration.developmentApprovedAt, "2026-10-11");
    assert.equal(migration.productionApprovedAt, null);
    assert.deepEqual(migration.appliedEnvironments, ["development"]);
  }
  assert.equal(teamMeetings.developmentApprovedAt, "2026-10-11");
  assert.equal(teamMeetings.productionApprovedAt, null);
  assert.deepEqual(teamMeetings.appliedEnvironments, ["development"]);
  assert.deepEqual(result.errors, []);
});

test("Supabase local tooling is pinned and uses guarded defaults", async () => {
  const result = await inspectSupabaseTooling();

  assert.equal(result.cliVersion, "2.117.0");
  assert.equal(result.configValid, true);
  assert.deepEqual(result.errors, []);
});
