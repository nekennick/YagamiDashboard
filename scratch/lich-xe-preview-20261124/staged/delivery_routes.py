"""Resolve delivery routes independently from the branch's owning warehouse."""

WAREHOUSE_NAMES = {
    "CAO_LANH": "Tổng kho YAGAMI",
    "BINH_DUONG": "KHO YAGAMI BÌNH DƯƠNG",
}


def delivery_warehouse(knowledge, branch, order_warehouse=None):
    overrides = knowledge.get("rules", {}).get("deliveryWarehouseOverrides", {})
    override = overrides.get(branch.get("customerCode"))
    if override is not None:
        return WAREHOUSE_NAMES[override]
    if order_warehouse is not None:
        return order_warehouse
    return WAREHOUSE_NAMES[branch["warehouse"]]
