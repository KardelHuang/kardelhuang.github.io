---
title: 瑪奇M 資料格式
nav_exclude: true
search_exclude: true
---

# 瑪奇M 職業資料格式（SCHEMA）

本網站為純靜態網站，所有內容來自 `mabinogi-m/data/classes/` 下的 JSON。
新增或更新職業只需修改 JSON，不用改 HTML／JS。

- 機器可讀格式：
  - 職業檔：[`schema.json`](schema.json)（JSON Schema draft 2020-12）
  - 職業清單：[`index.schema.json`](index.schema.json)
- 驗證：`pip install jsonschema` 後執行 `python mabinogi-m/tools/validate.py`，必須顯示「驗證通過」。

## 檔案配置

```
mabinogi-m/data/
├── schema.json            # 職業檔 schema
├── index.schema.json      # 職業清單 schema
├── SCHEMA.md              # 本文件
└── classes/
    ├── index.json         # 職業清單（首頁依此分組顯示）
    └── <class-id>.json    # 一職業一檔，檔名 = id
```

## 共通規則

- 檔案編碼 UTF-8，文字一律使用**台服繁體中文譯名**。
- 日期格式 `YYYY-MM-DD`。
- `id` 為 kebab-case 英數（`^[a-z0-9]+(-[a-z0-9]+)*$`），例如 `great-sword-warrior`，上線後不要再改（會影響網址 `class.html?id=<id>`）。
- 只收錄**台服已實裝**的內容；韓服獨有內容不要放進資料檔。
- 每筆推薦都必須有理由與至少一個來源，不可捏造。
- 不允許未定義的欄位（`additionalProperties: false`），需要新欄位請先改 schema。

## `classes/index.json`：職業清單

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `region` | `"TW"` | ✔ | 資料基準伺服器，固定 `TW` |
| `updatedAt` | date | ✔ | 整體資料最後更新日期，顯示在首頁 |
| `categories` | array | ✔ | 系別清單，依顯示順序排列 |
| `categories[].id` | string | ✔ | 系別 id（kebab-case） |
| `categories[].name` | string | ✔ | 系別顯示名稱，例如「戰士系」 |
| `classes` | array | ✔ | 職業清單，依顯示順序排列 |
| `classes[].id` | string | ✔ | 職業 id，需有對應的 `<id>.json` |
| `classes[].name` | string | ✔ | 台服中文職業名，需與職業檔一致 |
| `classes[].category` | string | | 系別 id，需存在於 `categories`；未填或找不到的職業歸到「其他」 |

範例：

```json
{
  "region": "TW",
  "updatedAt": "2026-12-12",
  "categories": [
    { "id": "warrior", "name": "戰士系" }
  ],
  "classes": [
    { "id": "sample-warrior", "name": "示範戰士", "category": "warrior" }
  ]
}
```

## `classes/<class-id>.json`：職業資料

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `id` | string | ✔ | 職業 id，須等於檔名 |
| `name` | string | ✔ | 台服中文職業名 |
| `category` | string | | 系別 id，須與 `index.json` 一致 |
| `region` | `"TW"` | ✔ | 固定 `TW` |
| `gameVersion` | string | ✔ | 資料對應的台服版本／改版名稱（例如「2026-12 改版」） |
| `updatedAt` | date | ✔ | 本職業資料最後更新日期 |
| `summary` | string | | 職業定位一句話說明 |
| `isSample` | boolean | | `true` 表示示範用假資料，頁面會顯示警示；正式資料請省略 |
| `runes` | array\<Rune\> | ✔ | 推薦符文，依顯示順序排列（可為空陣列） |
| `skillEnhancements` | array\<SkillEnhancement\> | ✔ | 技能強化推薦（可為空陣列），頁面依 `priority` 排序 |

### Rune（推薦符文）

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `slot` | string | ✔ | 部位／槽位，例如「武器」「防具」「飾品」，用台服遊戲內名稱 |
| `name` | string | ✔ | 符文名稱（台服譯名） |
| `reason` | string | ✔ | 推薦理由 |
| `alternatives` | array | | 替代選項：`{ "name": string, "note"?: string }`，`note` 說明何時改用 |
| `sources` | array\<Source\> | ✔ | 至少一筆 |

### SkillEnhancement（技能強化）

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `skill` | string | ✔ | 技能名稱（台服譯名） |
| `priority` | integer ≥ 1 | ✔ | 強化優先順序，1 最優先；可同值 |
| `items` | array\<string\> | ✔ | 強化項目，依建議點法順序排列，至少一項 |
| `reason` | string | ✔ | 推薦理由 |
| `sources` | array\<Source\> | ✔ | 至少一筆 |

### Source（來源）

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `title` | string | ✔ | 來源標題，例如「巴哈姆特 — XXX 攻略」 |
| `url` | string | ✔ | `http://` 或 `https://` 開頭的網址 |
| `accessedAt` | date | ✔ | 查詢（存取）日期 |

範例：

```json
{
  "id": "sample-warrior",
  "name": "示範戰士",
  "category": "warrior",
  "region": "TW",
  "gameVersion": "示範版本",
  "updatedAt": "2026-12-12",
  "runes": [
    {
      "slot": "武器",
      "name": "示範符文 A",
      "reason": "提高主要輸出技能傷害。",
      "alternatives": [{ "name": "示範符文 B", "note": "尚未取得 A 時的過渡選擇" }],
      "sources": [
        { "title": "示範來源", "url": "https://example.com/", "accessedAt": "2026-12-12" }
      ]
    }
  ],
  "skillEnhancements": [
    {
      "skill": "示範技能一",
      "priority": 1,
      "items": ["傷害提升", "冷卻縮短"],
      "reason": "主要輸出來源，優先強化。",
      "sources": [
        { "title": "示範來源", "url": "https://example.com/", "accessedAt": "2026-12-12" }
      ]
    }
  ]
}
```

## 新增一個職業的步驟

1. 在 `classes/` 新增 `<class-id>.json`（可複製現有職業檔，例如 `swordsman.json` 改寫；正式資料不要加 `isSample`）。
2. 在 `classes/index.json` 的 `classes` 加上同 `id`、`name`、`category` 的一筆；若是新系別，同時加到 `categories`。
3. 更新 `index.json` 的 `updatedAt`。
4. 執行 `python mabinogi-m/tools/validate.py` 確認通過。
