# Delivery route exceptions

The production report script lives in the Quản lý Kim group workspace on GoClaw. `goclaw-delivery-routes.patch` records the minimal change to that script; `delivery_routes.py` must be deployed beside it.

The authoritative branch JSON stores owning stock warehouses in `warehouse`. `rules.deliveryWarehouseOverrides` maps customer codes to delivery warehouses for the scheduled-orders and missing-branches sections only. Inventory demand continues to use the warehouse on each order.

On 2026-11-24, the user confirmed that KH000221 and KH000222 belong to Bình Dương but take the Cao Lãnh Tuesday delivery. Source: CHUYẾN XE 🚚, B1:I31 in the spreadsheet URL stored in `deliveryScheduleSource`. The two inter-warehouse transfer instructions are excluded from branch counts.

`test_delivery_routes.py` checks the resolution rule. `verify_scheduled_report.py SCRIPT KNOWLEDGE_JSON` runs the real report builder with isolated fixtures and generates a temporary stock image; it does not synchronize business data or send messages.

The report uses Pillow from `scripts/.python-libs` in the persistent GoClaw workspace. Install the pinned version from `requirements.txt` there when restoring that workspace. Keep the existing report assets/fonts directory.
