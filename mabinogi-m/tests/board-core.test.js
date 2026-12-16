// 執行：node --test mabinogi-m/tests/
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const core = require("../assets/board-core.js");

const t = (iso) => Date.parse(iso);

test("週一 05:59（台北）仍屬上一週期", () => {
  assert.equal(core.periodStart(t("2026-12-14T05:59:59.999+08:00")), t("2026-12-07T06:00:00+08:00"));
  assert.equal(core.periodStart(t("2026-12-14T05:59:00+08:00")), t("2026-12-07T06:00:00+08:00"));
});

test("週一 06:00（台北）進入新週期", () => {
  assert.equal(core.periodStart(t("2026-12-14T06:00:00+08:00")), t("2026-12-14T06:00:00+08:00"));
  assert.equal(core.periodStart(t("2026-12-14T06:00:01+08:00")), t("2026-12-14T06:00:00+08:00"));
});

test("週期內各時間點都對應同一個起點", () => {
  const start = t("2026-12-14T06:00:00+08:00");
  for (const iso of [
    "2026-12-15T00:00:00+08:00",
    "2026-12-17T12:34:00+08:00",
    "2026-12-20T23:59:59+08:00", // 週日深夜
    "2026-12-21T05:59:59+08:00"
  ]) assert.equal(core.periodStart(t(iso)), start, iso);
  assert.equal(core.nextReset(t("2026-12-15T10:00:00+08:00")), t("2026-12-21T06:00:00+08:00"));
});

test("跨年：2027-01-01 屬於 2026-12-28 開始的週期", () => {
  assert.equal(core.periodStart(t("2027-01-01T12:00:00+08:00")), t("2026-12-28T06:00:00+08:00"));
  assert.equal(core.periodStart(t("2027-01-04T05:59:00+08:00")), t("2026-12-28T06:00:00+08:00"));
  assert.equal(core.periodStart(t("2027-01-04T06:00:00+08:00")), t("2027-01-04T06:00:00+08:00"));
  // 週一 06:00 台北 = 週日 22:00 UTC，跨年在 UTC 端也正確
  assert.equal(core.periodStart(t("2026-12-31T23:30:00Z")), t("2026-12-28T06:00:00+08:00"));
});

test("以 UTC 表示的時間點：週日 21:59Z 與 22:00Z 分屬兩週期", () => {
  assert.equal(core.periodStart(t("2026-12-13T21:59:59Z")), t("2026-12-07T06:00:00+08:00"));
  assert.equal(core.periodStart(t("2026-12-13T22:00:00Z")), t("2026-12-14T06:00:00+08:00"));
});

test("1970 年前（負時間戳）也正確", () => {
  assert.equal(core.periodStart(t("1969-12-31T12:00:00+08:00")), t("1969-12-29T06:00:00+08:00"));
});

test("不依使用者電腦時區：在不同 TZ 下計算結果相同", () => {
  const script = [
    "const c=require(" + JSON.stringify(path.join(__dirname, "../assets/board-core.js")) + ");",
    "const xs=['2026-12-14T05:59:00+08:00','2026-12-14T06:00:00+08:00','2027-01-01T00:30:00+08:00','2026-03-08T10:00:00Z','2026-11-01T09:00:00Z'];",
    "process.stdout.write(JSON.stringify({off:new Date(Date.parse('2026-07-01T00:00:00Z')).getTimezoneOffset(),r:xs.map(x=>[c.periodStart(Date.parse(x)),c.formatTaipei(c.nextReset(Date.parse(x)))])}));"
  ].join("");
  const run = (tz) => JSON.parse(execFileSync(process.execPath, ["-e", script], { env: { ...process.env, TZ: tz } }).toString());
  const utc = run("UTC");
  const la = run("America/Los_Angeles"); // UTC-7/-8，含日光節約
  const kiri = run("Pacific/Kiritimati"); // UTC+14
  assert.notEqual(utc.off, la.off, "TZ 環境變數應生效");
  assert.notEqual(utc.off, kiri.off, "TZ 環境變數應生效");
  assert.deepEqual(la.r, utc.r);
  assert.deepEqual(kiri.r, utc.r);
  assert.equal(utc.r[0][1], "2026-12-14（一）06:00");
  assert.equal(utc.r[1][1], "2026-12-21（一）06:00");
});

test("formatTaipei 以台北時間顯示", () => {
  assert.equal(core.formatTaipei(t("2026-12-20T22:00:00Z")), "2026-12-21（一）06:00");
});

/* ---------- 狀態 ---------- */

const NOW = t("2026-12-15T12:00:00+08:00");
const LAST_WEEK = t("2026-12-09T12:00:00+08:00");
const scrolls = [
  { id: "a", weeklyLimit: 1 },
  { id: "b", weeklyLimit: 3 },
  { id: "c", weeklyLimit: 1 }
];

function sampleState(now) {
  let s = core.defaultState(now);
  s = core.addCharacter(s, "甲", "swordsman", "c1");
  s = core.addCharacter(s, "乙", "bard", "c2");
  s = core.setCount(s, "a", "c1", 1, 1);
  s = core.setCount(s, "b", "c1", 2, 3);
  s = core.setCount(s, "b", "c2", 3, 3);
  s = core.setHidden(s, "c", true);
  s.ui = { region: "dunbarton", onlyIncomplete: true, showHidden: false };
  return s;
}

test("跨過重置點清空勾選，保留角色、隱藏與介面設定", () => {
  const s = sampleState(LAST_WEEK);
  const r = core.applyWeeklyReset(s, NOW);
  assert.equal(r.didReset, true);
  assert.deepEqual(r.state.progress, {});
  assert.deepEqual(r.state.characters, s.characters);
  assert.deepEqual(r.state.hidden, ["c"]);
  assert.deepEqual(r.state.ui, s.ui);
  assert.equal(r.state.periodStart, t("2026-12-14T06:00:00+08:00"));
  assert.notDeepEqual(s.progress, {}, "不可修改輸入");
});

test("同一週期內不重置", () => {
  const s = sampleState(t("2026-12-14T06:00:00+08:00"));
  const r = core.applyWeeklyReset(s, NOW);
  assert.equal(r.didReset, false);
  assert.equal(r.state, s);
});

test("週一 05:59 存檔、06:00 開頁會重置；05:59 再開則不會", () => {
  const s = sampleState(t("2026-12-14T05:59:00+08:00"));
  assert.equal(core.applyWeeklyReset(s, t("2026-12-14T05:59:59+08:00")).didReset, false);
  assert.equal(core.applyWeeklyReset(s, t("2026-12-14T06:00:00+08:00")).didReset, true);
});

test("loadState：空值、壞 JSON、錯誤格式都不拋例外並回傳預設狀態", () => {
  for (const text of [null, "", "{", "null", "[]", "42", '"x"', '{"version":999}', '{"version":"1"}']) {
    const r = core.loadState(text, NOW);
    assert.deepEqual(r.state, core.defaultState(NOW), String(text));
    assert.equal(r.didReset, false);
  }
  assert.equal(core.loadState("{", NOW).corrupt, true);
  assert.equal(core.loadState(null, NOW).corrupt, false);
});

test("loadState：丟掉不合法的欄位、保留合法的部分", () => {
  const raw = {
    version: 1,
    periodStart: core.periodStart(NOW),
    characters: [
      { id: "c1", name: "  甲  ", classId: "swordsman" },
      { id: "c1", name: "重複" },
      { id: "bad id!", name: "壞" },
      { id: "c2", name: "" },
      { id: "c3", name: "丙", classId: "<script>" },
      "garbage"
    ],
    progress: { a: { c1: 1, ghost: 1, c3: "x" }, "BAD ID": { c1: 1 }, b: { c3: 0 } },
    hidden: ["a", "a", 5, "Bad"],
    ui: { region: "tir-chonaill", onlyIncomplete: "yes", showHidden: true }
  };
  const r = core.loadState(JSON.stringify(raw), NOW);
  assert.deepEqual(r.state.characters, [
    { id: "c1", name: "甲", classId: "swordsman" },
    { id: "c3", name: "丙", classId: "" }
  ]);
  assert.deepEqual(r.state.progress, { a: { c1: 1 } });
  assert.deepEqual(r.state.hidden, ["a"]);
  assert.deepEqual(r.state.ui, { region: "tir-chonaill", onlyIncomplete: false, showHidden: true });
});

test("loadState：保留找不到對應卷軸的 id（資料更新後不報錯）", () => {
  const s = core.setCount(sampleState(NOW), "retired-scroll", "c1", 1, 1);
  const r = core.loadState(core.serialize(s), NOW);
  assert.equal(core.getCount(r.state, "retired-scroll", "c1"), 1);
});

test("loadState：上週存檔開頁時重置", () => {
  const r = core.loadState(core.serialize(sampleState(LAST_WEEK)), NOW);
  assert.equal(r.didReset, true);
  assert.deepEqual(r.state.progress, {});
  assert.equal(r.state.characters.length, 2);
});

test("setCount 夾在 0..weeklyLimit，0 時移除", () => {
  let s = sampleState(NOW);
  s = core.setCount(s, "b", "c1", 9, 3);
  assert.equal(core.getCount(s, "b", "c1"), 3);
  s = core.setCount(s, "b", "c1", -1, 3);
  assert.equal(core.getCount(s, "b", "c1"), 0);
  s = core.setCount(s, "a", "c1", 0, 1);
  assert.equal(s.progress.a, undefined);
});

test("remainingSummary：排除隱藏卷軸，計算剩餘次數與未完成數", () => {
  const s = sampleState(NOW);
  assert.deepEqual(core.remainingSummary(s, scrolls), [
    { charId: "c1", remainingTimes: 1, openScrolls: 1, total: 2 },
    { charId: "c2", remainingTimes: 1, openScrolls: 1, total: 2 }
  ]);
  assert.equal(core.isScrollIncomplete(s, scrolls[0]), true); // 乙未完成 a
  assert.equal(core.isScrollIncomplete(core.setCount(s, "a", "c2", 1, 1), scrolls[0]), false);
});

test("角色新增、編輯、刪除；刪除時清掉其進度；支援 6 個以上角色", () => {
  let s = core.defaultState(NOW);
  for (let i = 1; i <= 8; i++) s = core.addCharacter(s, "角色" + i, "archer", "c" + i);
  assert.equal(s.characters.length, 8);
  s = core.setCount(s, "a", "c3", 1, 1);
  s = core.updateCharacter(s, "c3", "新名字", "healer");
  assert.deepEqual(s.characters[2], { id: "c3", name: "新名字", classId: "healer" });
  s = core.removeCharacter(s, "c3");
  assert.equal(s.characters.length, 7);
  assert.deepEqual(s.progress, {});
  assert.throws(() => core.addCharacter(s, "   ", "", "cx"));
  assert.throws(() => core.updateCharacter(s, "c1", "", ""));
});

test("角色數上限", () => {
  let s = core.defaultState(NOW);
  for (let i = 0; i < core.MAX_CHARACTERS; i++) s = core.addCharacter(s, "x" + i, "", "c" + i);
  assert.throws(() => core.addCharacter(s, "多一個", "", "cz"));
});

test("newCharId 符合格式", () => {
  const id = core.newCharId(NOW, 0.5);
  assert.match(id, /^[A-Za-z0-9_-]{1,40}$/);
});

/* ---------- 匯出入 ---------- */

test("匯出再匯入後狀態一致", () => {
  const s = sampleState(NOW);
  const text = core.exportState(s, NOW);
  const r = core.parseImport(text, NOW);
  assert.equal(r.ok, true);
  assert.equal(r.staleProgress, false);
  assert.deepEqual(r.state, s);
});

test("匯入上週的匯出檔：角色與隱藏保留，勾選依重置規則清空", () => {
  const r = core.parseImport(core.exportState(sampleState(LAST_WEEK), LAST_WEEK), NOW);
  assert.equal(r.ok, true);
  assert.equal(r.staleProgress, true);
  assert.deepEqual(r.state.progress, {});
  assert.equal(r.state.characters.length, 2);
});

test("匯入驗證：拒絕格式錯誤的檔案", () => {
  const bad = [
    "not json",
    "[]",
    JSON.stringify({ version: 2, characters: [] }),
    JSON.stringify({ version: 1 }),
    JSON.stringify({ version: 1, app: "other", characters: [] }),
    JSON.stringify({ version: 1, characters: [{ id: "c1" }] }),
    JSON.stringify({ version: 1, characters: [{ id: "c1", name: "a" }, { id: "c1", name: "b" }] }),
    JSON.stringify({ version: 1, characters: [], progress: [] }),
    JSON.stringify({ version: 1, characters: [], hidden: {} })
  ];
  for (const text of bad) {
    const r = core.parseImport(text, NOW);
    assert.equal(r.ok, false, text);
    assert.ok(r.errors.length > 0);
  }
});

test("匯入：名稱含 HTML 原樣保留為文字（由畫面以 textContent 顯示）", () => {
  const text = JSON.stringify({ version: 1, characters: [{ id: "c1", name: "<img src=x onerror=alert(1)>" }] });
  const r = core.parseImport(text, NOW);
  assert.equal(r.ok, true);
  assert.equal(r.state.characters[0].name, "<img src=x onerror=alert(1)>".slice(0, 30));
});

test("formatPrice：null 顯示「價格待確認」，不顯示 0", () => {
  assert.equal(core.formatPrice(null, "金幣"), "價格待確認");
  assert.equal(core.formatPrice(undefined, "金幣"), "價格待確認");
  assert.equal(core.formatPrice(0, "金幣"), "0 金幣");
  assert.equal(core.formatPrice(900, "金幣"), "900 金幣");
});

test("資料更新後：舊進度以 id 對應，找不到的 id 忽略不報錯（真實 quest-scrolls.json）", () => {
  const data = JSON.parse(require("node:fs").readFileSync(path.join(__dirname, "../data/quest-scrolls.json"), "utf8"));
  const scrolls = data.scrolls;
  const known = scrolls[0];
  const saved = JSON.stringify({
    version: 1,
    periodStart: core.periodStart(NOW),
    characters: [{ id: "c1", name: "角色一", classId: "" }],
    progress: {
      [known.id]: { c1: 1 },
      "removed-scroll-id": { c1: 2 } // 舊版資料有、新版已移除的卷軸
    },
    hidden: ["removed-hidden-id"],
    ui: { region: "removed-region", onlyIncomplete: false, showHidden: false }
  });
  const r = core.loadState(saved, NOW);
  assert.equal(r.corrupt, false);
  assert.equal(r.didReset, false);
  assert.equal(core.getCount(r.state, known.id, "c1"), 1);
  const visible = scrolls.length;
  const totalTimes = scrolls.reduce((n, s) => n + s.weeklyLimit, 0);
  const [summary] = core.remainingSummary(r.state, scrolls);
  assert.equal(summary.total, visible); // 未知的隱藏 id 不影響計數
  assert.equal(summary.remainingTimes, totalTimes - 1); // 未知的進度 id 不計入
  // 每個 id 唯一且合法，看板才能穩定以 id 存進度
  const ids = scrolls.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  const regionIds = new Set(data.regions.map((g) => g.id));
  for (const s of scrolls) assert.ok(regionIds.has(s.region), s.id);
});
