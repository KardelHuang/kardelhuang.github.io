"""驗證 mabinogi-m/data 下的職業資料與任務卷軸資料。

用法（需先 `pip install jsonschema`）：
    python mabinogi-m/tools/validate.py

檢查項目：
1. data/classes/index.json 通過 data/index.schema.json
2. 每個 data/classes/<id>.json 通過 data/schema.json
3. 交叉檢查：檔名 = id；index 與職業檔一一對應、名稱與系別一致；
   category 存在於 index.categories；id 不重複
4. data/quest-scrolls.json 通過 data/quest-scrolls.schema.json；
   地區與卷軸 id 不重複；卷軸的 region 存在於 regions
全部通過時 exit 0，否則列出錯誤並 exit 1。
"""

import json
import sys
from pathlib import Path

from jsonschema import Draft202012Validator

DATA = Path(__file__).resolve().parent.parent / "data"
CLASSES = DATA / "classes"
QUEST_SCROLLS = DATA / "quest-scrolls.json"


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def schema_errors(validator, doc, label):
    return [
        f"{label}: {'/'.join(str(p) for p in e.absolute_path) or '(root)'}: {e.message}"
        for e in sorted(validator.iter_errors(doc), key=lambda e: list(e.absolute_path))
    ]


def main():
    fmt = Draft202012Validator.FORMAT_CHECKER
    class_v = Draft202012Validator(load(DATA / "schema.json"), format_checker=fmt)
    index_v = Draft202012Validator(load(DATA / "index.schema.json"), format_checker=fmt)
    errors = []

    index = load(CLASSES / "index.json")
    errors += schema_errors(index_v, index, "index.json")

    category_ids = [c.get("id") for c in index.get("categories", [])]
    if len(category_ids) != len(set(category_ids)):
        errors.append("index.json: categories 有重複的 id")
    listed = {}
    for c in index.get("classes", []):
        cid = c.get("id")
        if cid in listed:
            errors.append(f"index.json: classes 有重複的 id「{cid}」")
        listed[cid] = c
        if c.get("category") is not None and c["category"] not in category_ids:
            errors.append(f"index.json: {cid} 的 category「{c['category']}」不在 categories 中")

    files = sorted(p for p in CLASSES.glob("*.json") if p.name != "index.json")
    for path in files:
        label = f"classes/{path.name}"
        doc = load(path)
        errors += schema_errors(class_v, doc, label)
        cid = doc.get("id")
        if cid != path.stem:
            errors.append(f"{label}: id「{cid}」與檔名不符")
        entry = listed.pop(path.stem, None)
        if entry is None:
            errors.append(f"{label}: 未列在 index.json 的 classes 中")
            continue
        if entry.get("name") != doc.get("name"):
            errors.append(f"{label}: name 與 index.json 不一致")
        if entry.get("category") != doc.get("category"):
            errors.append(f"{label}: category 與 index.json 不一致")

    for cid in listed:
        errors.append(f"index.json: 列出的職業「{cid}」找不到 classes/{cid}.json")

    scroll_count = 0
    if QUEST_SCROLLS.exists():
        scroll_v = Draft202012Validator(load(DATA / "quest-scrolls.schema.json"), format_checker=fmt)
        qs = load(QUEST_SCROLLS)
        errors += schema_errors(scroll_v, qs, "quest-scrolls.json")
        region_ids = [r.get("id") for r in qs.get("regions", [])]
        if len(region_ids) != len(set(region_ids)):
            errors.append("quest-scrolls.json: regions 有重複的 id")
        seen = set()
        for s in qs.get("scrolls", []):
            sid = s.get("id")
            if sid in seen:
                errors.append(f"quest-scrolls.json: scrolls 有重複的 id「{sid}」")
            seen.add(sid)
            if s.get("region") not in region_ids:
                errors.append(f"quest-scrolls.json: {sid} 的 region「{s.get('region')}」不在 regions 中")
        scroll_count = len(qs.get("scrolls", []))
    else:
        errors.append("找不到 data/quest-scrolls.json")

    if errors:
        print("\n".join(errors))
        print(f"\n驗證失敗：{len(errors)} 個錯誤")
        return 1
    print(f"驗證通過：index.json + {len(files)} 個職業檔 + quest-scrolls.json（{scroll_count} 張卷軸）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
