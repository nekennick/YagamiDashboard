import unittest

from delivery_routes import delivery_warehouse


class DeliveryRouteTests(unittest.TestCase):
    def test_cross_warehouse_orders_and_missing_branches_share_the_route(self):
        knowledge = {"rules": {"deliveryWarehouseOverrides": {
            "KH000221": "CAO_LANH", "KH000222": "CAO_LANH",
        }}}
        for code in ("KH000221", "KH000222"):
            with self.subTest(code=code):
                branch = {"customerCode": code, "warehouse": "BINH_DUONG"}
                self.assertEqual(delivery_warehouse(knowledge, branch), "Tổng kho YAGAMI")
                self.assertEqual(
                    delivery_warehouse(knowledge, branch, "KHO YAGAMI BÌNH DƯƠNG"),
                    "Tổng kho YAGAMI",
                )
                self.assertEqual(branch["warehouse"], "BINH_DUONG")

    def test_regular_orders_keep_the_stock_warehouse_from_the_order(self):
        branch = {"customerCode": "KH000001", "warehouse": "CAO_LANH"}
        self.assertEqual(
            delivery_warehouse({}, branch, "KHO YAGAMI BÌNH DƯƠNG"),
            "KHO YAGAMI BÌNH DƯƠNG",
        )

    def test_regular_missing_branches_use_the_owning_warehouse(self):
        branch = {"customerCode": "KH000001", "warehouse": "CAO_LANH"}
        self.assertEqual(delivery_warehouse({}, branch), "Tổng kho YAGAMI")

    def test_invalid_override_is_visible(self):
        branch = {"customerCode": "KH000221", "warehouse": "BINH_DUONG"}
        with self.assertRaises(KeyError):
            delivery_warehouse({"rules": {"deliveryWarehouseOverrides": {
                "KH000221": "UNKNOWN",
            }}}, branch)


if __name__ == "__main__":
    unittest.main()
