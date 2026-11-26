"""Run the real report builder with isolated data; never sync or send messages."""

import contextlib
import datetime as dt
import importlib.util
import io
import json
import os
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch


def verify(script_path, knowledge_path):
    sys.path.insert(0, str(Path(script_path).resolve().parent))
    spec = importlib.util.spec_from_file_location("morning_report_under_test", script_path)
    report_module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(report_module)
    knowledge = json.loads(Path(knowledge_path).read_text(encoding="utf-8"))
    fixed = dt.datetime(2026, 11, 24, 7, 30, tzinfo=dt.timezone(dt.timedelta(hours=7)))

    class FixedDateTime(dt.datetime):
        @classmethod
        def now(cls, tz=None):
            return fixed if tz else fixed.replace(tzinfo=None)

    codes = ("KH000221", "KH000222")
    regular = next(b for b in knowledge["branches"] if b.get("warehouse") == "BINH_DUONG"
                   and b.get("status") == "ACTIVE" and b.get("day") == "THỨ 3"
                   and b.get("customerCode") not in codes)
    inventory = [{"branchName": warehouse, "productCode": code, "onHand": 100,
                  "reserved": 0, "available": 100}
                 for warehouse in report_module.WAREHOUSES for code in report_module.CODES]
    with tempfile.TemporaryDirectory(prefix="delivery-report-check-") as temp:
        root = Path(temp)
        kb_file = root / "data/yagami-knowledge-base/yagami-branch-warehouse-map.json"
        kb_file.parent.mkdir(parents=True)
        kb_file.write_text(json.dumps(knowledge, ensure_ascii=False), encoding="utf-8")
        for missing_second in (False, True):
            selected = [codes[0], regular["customerCode"]] if missing_second else [*codes, regular["customerCode"]]
            orders = [{"customerCode": code, "customerName": code,
                       "branchName": "KHO YAGAMI BÌNH DƯƠNG", "statusValue": "Phiếu tạm",
                       "purchaseDate": "2026-11-24T07:00:00", "total": 100,
                       "orderDetails": [{"productCode": "SML", "quantity": 5}]}
                      for code in selected]
            captured = {}

            def save_report(text, report):
                captured.update(report)

            with patch.object(report_module, "ROOT", root), \
                 patch.object(report_module, "dt", SimpleNamespace(datetime=FixedDateTime)), \
                 patch.object(report_module, "sync_all", return_value=(fixed.isoformat(), inventory, orders, [])), \
                 patch.object(report_module, "make_stock_image", return_value=None), \
                 patch.object(report_module, "write_report", side_effect=save_report), \
                 contextlib.redirect_stdout(io.StringIO()):
                report_module.main()
            cl, bd = captured["warehouses"]
            assert cl["scheduled"]["orders"] == (1 if missing_second else 2)
            assert bd["scheduled"]["orders"] == 1
            assert captured["metrics"]["scheduledOrders"] == len(orders)
            cl_missing = {b["code"] for b in cl["missingBranches"]}
            bd_missing = {b["code"] for b in bd["missingBranches"]}
            assert (codes[1] in cl_missing) == missing_second
            assert not set(codes) & bd_missing
            stock = captured["summary"].split("📦 4 mã siết tồn")[1]
            cl_stock, bd_stock = stock.split("🏭 KHO YAGAMI BÌNH DƯƠNG:")
            assert "• SML: cần 0 |" in cl_stock
            assert f"• SML: cần {len(orders) * 5} |" in bd_stock
        initial_directory = Path.cwd()
        try:
            os.chdir(root)
            need = {w: {c: 0 for c in report_module.CODES} for w in report_module.WAREHOUSES}
            invmap = {w: {c: {"onHand": 100, "reserved": 0, "available": 100}
                         for c in report_module.CODES} for w in report_module.WAREHOUSES}
            with patch.object(report_module, "ROOT", Path(script_path).resolve().parents[1]):
                image = report_module.make_stock_image(fixed, fixed, need, invmap, [])
            assert image.exists() and image.stat().st_size > 0
        finally:
            os.chdir(initial_directory)
    print("Report integration passed: cross-warehouse routes, missing orders, stock ownership, ordinary BD routes.")


if __name__ == "__main__":
    verify(*sys.argv[1:])
