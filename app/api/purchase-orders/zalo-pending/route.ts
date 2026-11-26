import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  activePendingWhere, buildLookupKey, getLearnedSuggestions, markZaloPendingItems,
  recallZaloSource, saveZaloPendingImports, ZaloPendingError,
  type PendingImportBody, type RecallSourceBody,
} from "@/lib/zalo-pending-imports";

export const dynamic = "force-dynamic";

function errorResponse(error: unknown) {
  console.error("Lỗi xử lý hàng Zalo chờ duyệt:", error);
  return NextResponse.json({ success: false, message: error instanceof Error ? error.message : "Lỗi server" },
    { status: error instanceof ZaloPendingError ? error.status : 500 });
}

export async function GET() {
  try {
    const pendingItems = await prisma.zaloPendingImport.findMany({
      where: activePendingWhere,
      include: { source: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });

    const learnedMap = await getLearnedSuggestions(
      pendingItems.map((item) => ({
        lookupKey: item.lookupKey,
        threadId: item.source?.threadId || item.threadId,
        rawItemName: item.rawItemName,
        unit: item.unit,
      }))
    );

    return NextResponse.json({
      success: true, total: pendingItems.length,
      items: pendingItems.map((item) => {
        const threadId = item.source?.threadId || item.threadId;
        const key = item.lookupKey || buildLookupKey(threadId, item.rawItemName, item.unit) || "";
        const learned = key ? (learnedMap.get(key) || null) : null;
        return {
          id: item.id, senderName: item.senderName || "Nhân viên", senderId: item.senderId || "",
          threadId: item.threadId || "", rawMessage: item.rawMessage || "", rawItemName: item.rawItemName,
          quantity: Number(item.quantity), unit: item.unit || "chưa rõ", status: item.status,
          matchedCode: item.matchedCode || "", matchedName: item.matchedName || "", candidates: item.candidates || [],
          receivedDate: item.receivedDate || "", receivedTime: item.receivedTime || "",
          createdAt: item.createdAt.toISOString(), sourceAccountId: item.source?.accountId || "",
          sourceMessageId: item.source?.msgId || "",
          lookupKey: item.lookupKey || key,
          learnedSuggestion: learned,
        };
      }),
    });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: NextRequest) {
  try {
    const result = await saveZaloPendingImports(await request.json() as PendingImportBody);
    return NextResponse.json({ success: true, message: `Đã ghi nhận ${result.count} mặt hàng hợp lệ`, ...result });
  } catch (error) { return errorResponse(error); }
}

async function targets(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const body = await request.json().catch(() => ({}));
  const candidates = [Number(searchParams.get("id")), body.id, ...(Array.isArray(body.ids) ? body.ids : [])];
  const ids = [...new Set<number>(candidates.filter((n): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0))];
  return { body, ids, action: body.action || body.status || searchParams.get("action") };
}

export async function PATCH(request: NextRequest) {
  try {
    const { body, ids, action } = await targets(request);
    if (action === "RECALL_SOURCE") {
      const result = await recallZaloSource(body as RecallSourceBody);
      return NextResponse.json({ success: true, ...result, message: "Đã vô hiệu hóa gợi ý còn chờ từ tin bị thu hồi" });
    }
    if (ids.length === 0) throw new ZaloPendingError("Thiếu ID mặt hàng cần cập nhật");
    const status = action === "dismiss" ? "DISMISSED" : action;
    if (status !== "DISMISSED" && status !== "ALREADY_IMPORTED") {
      throw new ZaloPendingError("Thao tác cập nhật gợi ý Zalo không hợp lệ");
    }
    const result = await markZaloPendingItems(ids, status);
    const label = status === "ALREADY_IMPORTED" ? "Đã nhập" : "Bỏ qua";
    return NextResponse.json({ success: true, action: status, count: result.count,
      message: `Đã đánh dấu ${result.count} mặt hàng là "${label}"` });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: NextRequest) {
  try {
    const { ids } = await targets(request);
    if (ids.length === 0) throw new ZaloPendingError("Thiếu ID mặt hàng cần bỏ qua");
    const result = await markZaloPendingItems(ids, "DISMISSED");
    return NextResponse.json({ success: true, count: result.count,
      message: `Đã loại bỏ ${result.count} mặt hàng khỏi danh sách chờ duyệt` });
  } catch (error) { return errorResponse(error); }
}
