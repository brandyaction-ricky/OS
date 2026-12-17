import assert from "node:assert/strict";
import test from "node:test";
import { currentFolder, readRoots, remapLocations, uniqueById, withLocationDefaults } from "../lib/content-locations.ts";

// 콘텐츠 저장 위치 (2026-12-16 수정 요청): a folder move or rename carries OS's own save folders with it, subpaths included.
test("a moved folder carries the save locations at or under it; the old path is still read, others stay", () => {
  const start = withLocationDefaults(null);
  assert.equal(start.folders.archive.path, "03_Content/레퍼런스");
  const { next, changed } = remapLocations(start, "03_Content", "콘텐츠");
  assert.deepEqual(changed.sort(), ["archive", "scriptDrafts", "thumbnailLog"]);
  assert.deepEqual(next.folders.scriptDrafts, { path: "콘텐츠/롱폼/스크립트/02_초안", previous: ["03_Content/롱폼/스크립트/02_초안"] });
  assert.equal(next.folders.ideaInbox.path, "01_Raw/아이디어인박스");
  // "03_Con" is not the parent of "03_Content".
  assert.deepEqual(remapLocations(start, "03_Con", "x").changed, []);
  // Renamed again: both older paths are read until the documents finish moving; moving back drops the path it returns to.
  const twice = remapLocations(next, "콘텐츠/롱폼", "콘텐츠/긴영상").next.folders.scriptDrafts;
  assert.deepEqual(readRoots(twice), ["콘텐츠/긴영상/스크립트/02_초안", "콘텐츠/롱폼/스크립트/02_초안", "03_Content/롱폼/스크립트/02_초안"]);
  const back = remapLocations(next, "콘텐츠", "03_Content").next.folders.scriptDrafts;
  assert.deepEqual(back, { path: "03_Content/롱폼/스크립트/02_초안", previous: ["콘텐츠/롱폼/스크립트/02_초안"] });
});

test("documents read from old and new paths show once, in their folder under the current path", () => {
  const location = { path: "콘텐츠/초안", previous: ["03_Content/초안"] };
  assert.equal(currentFolder(location, "03_Content/초안/영상 1"), "콘텐츠/초안/영상 1");
  assert.equal(currentFolder(location, "콘텐츠/초안/영상 1"), "콘텐츠/초안/영상 1");
  assert.equal(currentFolder(location, "03_Content/초안2/영상"), "03_Content/초안2/영상");
  assert.deepEqual(uniqueById([{ id: "a", n: 1 }, { id: "b" }, { id: "a", n: 2 }]), [{ id: "a", n: 1 }, { id: "b" }]);
});

test("a stored setting is read safely: unknown keys and non-ids are dropped, missing folders get today's path", () => {
  const read = withLocationDefaults({ folders: { archive: { path: "/새 레퍼런스/", previous: ["새 레퍼런스", 3, "옛"] }, nope: { path: "x" } },
    docs: { youtubeMap: "00000000-0000-4000-8000-0000000000a1", instagramMap: "제목", other: "00000000-0000-4000-8000-0000000000a1" } });
  assert.deepEqual(read.folders.archive, { path: "새 레퍼런스", previous: ["옛"] });
  assert.equal(read.folders.scriptDrafts.path, "03_Content/롱폼/스크립트/02_초안");
  assert.deepEqual(read.docs, { youtubeMap: "00000000-0000-4000-8000-0000000000a1" });
});
