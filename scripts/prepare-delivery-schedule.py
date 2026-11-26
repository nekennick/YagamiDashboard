"""Stage the approved route update and an audited, concurrency-checked SQL transaction."""

import copy
import csv
import io
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "scratch/lich-xe-preview-20261124"
BACKUP = WORK / "before-update"
STAGE = WORK / "staged"
DATE = "2026-11-24"
EXCEPTIONS = {"KH000221": "CAO_LANH", "KH000222": "CAO_LANH"}
FIELDS = ["warehouse", "day", "sourceCell", "rawName", "canonicalName",
          "customerCode", "status", "routeType", "notes"]
SOURCE = {
    "url": "https://docs.google.com/spreadsheets/d/1p_9oLkuHmX2BdEdNZc_1cqG1_3U6JkLN/edit?gid=952742246",
    "sheet": "CHUYẾN XE 🚚", "range": "B1:I31", "approvedAt": DATE,
}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def prepare_rows():
    routes = read_json(WORK / "proposed-comparison.json")
    previous = read_json(BACKUP / "branches.json")
    customers = {c["code"]: c for c in read_json(BACKUP / "customers.json")}
    by_code = {b["customerCode"]: b for b in previous if b["customerCode"]}
    assert len(routes) == len({r["code"] for r in routes}) == 148
    rows = []
    for route in routes:
        code = route["code"]
        customer = customers[code]
        old = by_code.get(code)
        branch = {key: old.get(key) if old else None for key in FIELDS}
        branch.update({
            "customerCode": code,
            "canonicalName": old["canonicalName"] if old else customer["name"],
            "rawName": route["name"], "day": route["day"], "sourceCell": route["cell"],
            "warehouse": "BINH_DUONG" if code in EXCEPTIONS else "CAO_LANH",
            "routeType": "EXTERNAL_VEHICLE" if route["day"] == "GỬI XE NGOÀI" else "SCHEDULED_TRUCK",
            "status": "ACTIVE",
        })
        if code in EXCEPTIONS:
            note = "Kho phụ trách Bình Dương; xe Cao Lãnh giao thứ 3 (anh Khoa xác nhận 24/11/2026)."
            if note not in (branch["notes"] or ""):
                branch["notes"] = " ".join(filter(None, [branch["notes"], note]))
        rows.append({"branch": branch, "kvCustomerId": customer["kvCustomerId"], "expectedOld": old})
    return rows


def stage_knowledge(baseline, rows, destination):
    original = read_json(baseline / "yagami-branch-warehouse-map.json")
    knowledge = copy.deepcopy(original)
    updates = {r["branch"]["customerCode"]: r["branch"] for r in rows}
    seen = set()
    for branch in knowledge["branches"]:
        code = branch.get("customerCode")
        if code in updates:
            previous_notes = branch.get("notes")
            branch.update(updates[code])
            if previous_notes and previous_notes not in (branch.get("notes") or ""):
                branch["notes"] = " ".join(filter(None, [previous_notes, branch.get("notes")]))
            seen.add(code)
    knowledge["branches"].extend(copy.deepcopy(b) for c, b in updates.items() if c not in seen)
    knowledge["version"] = int(knowledge.get("version", 0)) + 1
    knowledge["verifiedAt"] = DATE
    knowledge["deliveryScheduleSource"] = SOURCE
    knowledge.setdefault("rules", {}).setdefault("deliveryWarehouseOverrides", {}).update(EXCEPTIONS)
    knowledge.setdefault("changeLog", []).append({
        "version": knowledge["version"], "date": DATE,
        "change": "Áp dụng 148 mục lịch xe Cao Lãnh B1:I31 đã duyệt. KH000221/KH000222 giữ kho phụ trách Bình Dương, xe Cao Lãnh giao thứ 3; quy tắc tuyến giao không đổi kho tồn.",
    })
    branches = knowledge["branches"]
    knowledge["counts"] = {
        "totalRouteEntries": len(branches),
        "caoLanh": sum(b.get("warehouse") == "CAO_LANH" for b in branches),
        "binhDuong": sum(b.get("warehouse") == "BINH_DUONG" for b in branches),
        "activeWithKiotVietCode": sum(b.get("status") == "ACTIVE" and bool(b.get("customerCode")) for b in branches),
        "plannedWithoutKiotVietCode": sum(str(b.get("status", "")).startswith("PLANNED") and not b.get("customerCode") for b in branches),
    }
    for old in original["branches"]:
        if old.get("customerCode") not in updates:
            assert old in branches, f"Unrelated branch changed: {old}"
    assert knowledge.get("excludedEntries") == original.get("excludedEntries")
    write_json(destination / "yagami-branch-warehouse-map.json", knowledge)
    manifest = read_json(baseline / "KNOWLEDGE_MANIFEST.json")
    manifest.update({"version": knowledge["version"], "verifiedAt": DATE})
    write_json(destination / "KNOWLEDGE_MANIFEST.json", manifest)
    guide = (baseline / "README.md").read_text(encoding="utf-8")
    guide += "\n\n## Delivery warehouse exceptions (2026-11-24)\n\n"
    guide += "`warehouse` remains the owning warehouse. Resolve delivery grouping from `rules.deliveryWarehouseOverrides[customerCode]` when present. This rule applies to scheduled deliveries and missing branches, not inventory ownership.\n\n"
    guide += "KH000221 and KH000222 belong to BINH_DUONG and are delivered by CAO_LANH on THỨ 3. Keep stock demand with the warehouse on the order. The approved route source is `deliveryScheduleSource` (B1:I31 only).\n"
    (destination / "README.md").write_text(guide, encoding="utf-8")
    csv_text = io.StringIO(newline="")
    writer = csv.DictWriter(csv_text, fieldnames=FIELDS, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(branches)
    (destination / "yagami-branches.csv").write_text(csv_text.getvalue(), encoding="utf-8", newline="")
    (destination / "yagami-branches.jsonl").write_text("".join(
        json.dumps({"knowledge": "yagami-branch-warehouse-map", "version": knowledge["version"],
                    "verifiedAt": DATE, **b}, ensure_ascii=False) + "\n" for b in branches
    ), encoding="utf-8")
    lines = ["# Yagami Branch and Warehouse Map", "", f"Verified: {DATE}",
             f"Knowledge version: {knowledge['version']}", "", f"Source: {SOURCE['url']} (B1:I31)", "",
             "warehouse là kho phụ trách; rules.deliveryWarehouseOverrides chỉ đổi tuyến xe giao, không đổi kho tồn.", ""]
    for warehouse in ("CAO_LANH", "BINH_DUONG"):
        lines.extend([f"## {warehouse}", ""])
        for b in branches:
            if b.get("warehouse") != warehouse:
                continue
            override = knowledge["rules"]["deliveryWarehouseOverrides"].get(b.get("customerCode"))
            route = f" | Xe {override}" if override else ""
            lines.append(f"- {b['canonicalName']} | {b.get('customerCode') or 'Chưa có mã'} | {b.get('status')} | {b.get('day') or 'Chưa có lịch'} | {b.get('routeType')}{route}")
        lines.append("")
    (destination / "yagami-branch-warehouse-map.md").write_text("\n".join(lines), encoding="utf-8")


def stage_sql(rows):
    payload = json.dumps(rows, ensure_ascii=False)
    assert "$routes$" not in payload
    sql = r'''\set ON_ERROR_STOP on
BEGIN;
LOCK TABLE "BranchDirectory" IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE route_update AS SELECT value AS item FROM jsonb_array_elements($routes$PAYLOAD$routes$::jsonb);
DO $$
BEGIN
 IF (SELECT count(*) FROM route_update) <> 148 THEN RAISE EXCEPTION 'Expected 148 routes'; END IF;
 IF EXISTS (SELECT 1 FROM route_update r LEFT JOIN "BranchDirectory" b ON b."customerCode"=r.item->'branch'->>'customerCode'
            WHERE coalesce(to_jsonb(b),'null'::jsonb) IS DISTINCT FROM r.item->'expectedOld') THEN
  RAISE EXCEPTION 'Branch data changed since backup; refresh before applying';
 END IF;
 IF EXISTS (SELECT 1 FROM route_update r LEFT JOIN "Customer" c ON c.code=r.item->'branch'->>'customerCode'
            WHERE c."kvCustomerId" IS DISTINCT FROM (r.item->>'kvCustomerId')::int) THEN
  RAISE EXCEPTION 'Customer mapping changed since backup';
 END IF;
END $$;
CREATE TEMP TABLE changed_routes AS
SELECT r.item FROM route_update r LEFT JOIN "BranchDirectory" b ON b."customerCode"=r.item->'branch'->>'customerCode'
WHERE b.id IS NULL OR (to_jsonb(b) - ARRAY['id','createdAt','updatedAt','confirmedAt','source','kvCustomerId']) IS DISTINCT FROM r.item->'branch'
 OR b."kvCustomerId" IS DISTINCT FROM (r.item->>'kvCustomerId')::int;
INSERT INTO "BranchDirectory" ("customerCode","kvCustomerId","canonicalName","rawName",warehouse,status,"routeType",day,"sourceCell",notes,source,"confirmedAt","createdAt","updatedAt")
SELECT item->'branch'->>'customerCode',(item->>'kvCustomerId')::int,item->'branch'->>'canonicalName',item->'branch'->>'rawName',
 item->'branch'->>'warehouse',item->'branch'->>'status',item->'branch'->>'routeType',item->'branch'->>'day',item->'branch'->>'sourceCell',item->'branch'->>'notes',
 'GOOGLE_DRIVE_SCHEDULE_2026_11_24',now(),now(),now() FROM changed_routes
ON CONFLICT ("customerCode") DO UPDATE SET "kvCustomerId"=EXCLUDED."kvCustomerId","rawName"=EXCLUDED."rawName",day=EXCLUDED.day,
 "sourceCell"=EXCLUDED."sourceCell",warehouse=EXCLUDED.warehouse,"routeType"=EXCLUDED."routeType",status=EXCLUDED.status,notes=EXCLUDED.notes,
 "canonicalName"=EXCLUDED."canonicalName",source=EXCLUDED.source,"confirmedAt"=EXCLUDED."confirmedAt","updatedAt"=now();
INSERT INTO "BranchDirectoryAudit" ("branchDirectoryId",action,"previousJson","nextJson",actor,"createdAt")
SELECT b.id,'UPDATE_SCHEDULE_2026_11_24',nullif(r.item->'expectedOld','null'::jsonb)::text,to_jsonb(b)::text,'admin-approved-chat',now()
FROM changed_routes r JOIN "BranchDirectory" b ON b."customerCode"=r.item->'branch'->>'customerCode';
SELECT count(*) AS updated_routes FROM changed_routes;
COMMIT;
'''.replace('PAYLOAD', payload)
    (STAGE / "apply.sql").write_text(sql, encoding="utf-8")


def main():
    rows = prepare_rows()
    STAGE.mkdir(parents=True, exist_ok=True)
    write_json(STAGE / "rows.json", rows)
    stage_knowledge(ROOT / "docs/knowledge", rows, STAGE / "local-knowledge")
    stage_knowledge(BACKUP / "dashboard-knowledge", rows, STAGE / "dashboard-knowledge")
    stage_knowledge(BACKUP / "goclaw-knowledge", rows, STAGE / "goclaw-knowledge")
    stage_sql(rows)
    original = (BACKUP / "kv_morning_report.py").read_text(encoding="utf-8")
    edits = {
        "from pathlib import Path": "from pathlib import Path\nimport sys\nsys.path.insert(0, str(Path(__file__).resolve().parent / '.python-libs'))\nfrom delivery_routes import delivery_warehouse",
        "  if o.get('branchName') in by_wh: by_wh[o.get('branchName')].append(o)": "  w=delivery_warehouse(kb,sc[o['customerCode']],o.get('branchName'))\n  if w in by_wh: by_wh[w].append(o)",
        " for b in miss: miss_wh[wh_display(b.get('warehouse'))].append(b)": " for b in miss: miss_wh[delivery_warehouse(kb,b)].append(b)",
    }
    patched = original
    for old, new in edits.items():
        assert patched.count(old) == 1, f"Expected one patch target: {old}"
        patched = patched.replace(old, new)
    (STAGE / "kv_morning_report.py").write_text(patched, encoding="utf-8")
    print(f"Staged {len(rows)} approved routes; two delivery overrides; unrelated entries preserved.")


if __name__ == "__main__":
    main()
