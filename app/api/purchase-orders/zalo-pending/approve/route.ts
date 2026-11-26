import { NextRequest, NextResponse } from "next/server";
import { approveZaloPendingItems, ZaloPendingError, type ApproveItemInput } from "@/lib/zalo-pending-imports";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const { items, purchaseOrderId } = await request.json() as {
      items: ApproveItemInput[]; purchaseOrderId?: number;
    };
    if (!Array.isArray(items) || items.length === 0 || items.some((item) =>
      !item || !Number.isSafeInteger(item.id) || item.id <= 0 ||
      !Number.isSafeInteger(item.productId) || item.productId! <= 0 ||
      (item.isUserSelected !== undefined && typeof item.isUserSelected !== "boolean"))) {
      throw new ZaloPendingError("Danh sách duyệt không hợp lệ");
    }
    const result = await approveZaloPendingItems(items, purchaseOrderId);
    return NextResponse.json({ success: true, message: `Đã duyệt ${result.count} mặt hàng thành công`, ...result });
  } catch (error) {
    console.error("Lỗi duyệt hàng Zalo:", error);
    return NextResponse.json({ success: false, message: error instanceof Error ? error.message : "Lỗi server khi duyệt hàng" },
      { status: error instanceof ZaloPendingError ? error.status : 500 });
  }
}
