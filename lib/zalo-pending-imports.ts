import { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { canApplyZaloQuantity } from "@/lib/zalo-import-units";

export class ZaloPendingError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

type SourceIdentity = { sourceAccountId: string; threadId: string; sourceMessageId: string };
type PendingItem = Partial<SourceIdentity> & {
  sourceCliMsgId?: string;
  rawItemName: string;
  quantity: number;
  unit?: string;
  status?: "READY" | "AMBIGUOUS" | "UNMATCHED";
  matchedCode?: string;
  matchedName?: string;
  candidates?: unknown[];
  sentAt?: string;
  receivedDate?: string;
  receivedTime?: string;
  rawMessage?: string;
  senderName?: string;
  senderId?: string;
};
export type PendingImportBody = Partial<SourceIdentity> & {
  senderName?: string; senderId?: string; rawMessage?: string; items: PendingItem[];
};
export type RecallSourceBody = SourceIdentity & { recalledAt?: string };

export const activePendingWhere: Prisma.ZaloPendingImportWhereInput = {
  importStatus: "PENDING",
  OR: [{ sourceId: null }, { source: { is: { recalledAt: null } } }],
};

async function transaction<T>(client: PrismaClient, run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await client.$transaction(run, { isolationLevel: "Serializable", timeout: 10_000 });
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (attempt >= 2 || (code !== "P2034" && code !== "P2002")) throw error;
    }
  }
}

function identity(item: Partial<SourceIdentity>, body: Partial<SourceIdentity>): SourceIdentity | null {
  const sourceAccountId = item.sourceAccountId || body.sourceAccountId;
  const threadId = item.threadId || body.threadId;
  const sourceMessageId = item.sourceMessageId || body.sourceMessageId;
  if (!sourceAccountId && !sourceMessageId) return null; // Bản ghi cũ chưa có mã nguồn.
  if (!sourceAccountId || !threadId || !sourceMessageId) {
    throw new ZaloPendingError("Thiếu mã tài khoản, nhóm hoặc tin nhắn nguồn");
  }
  return { sourceAccountId, threadId, sourceMessageId };
}

function sourceWhere(key: SourceIdentity) {
  return { accountId_threadId_msgId: {
    accountId: key.sourceAccountId, threadId: key.threadId, msgId: key.sourceMessageId,
  } };
}

function itemData(item: PendingItem, body: PendingImportBody): Prisma.ZaloPendingImportUncheckedCreateInput {
  const sentAt = item.sentAt ? new Date(item.sentAt) : new Date();
  if (Number.isNaN(sentAt.getTime())) throw new ZaloPendingError("Giờ tin nhắn không hợp lệ");
  const threadId = item.threadId || body.threadId || "";
  const unit = item.unit?.trim() || "chưa rõ";
  const lookupKey = buildLookupKey(threadId, item.rawItemName, unit);
  return {
    senderName: item.senderName || body.senderName || "Nhân viên",
    senderId: item.senderId || body.senderId || "",
    threadId,
    rawMessage: item.rawMessage || body.rawMessage || "",
    rawItemName: item.rawItemName,
    quantity: item.quantity,
    unit,
    status: item.status || "READY",
    matchedCode: item.matchedCode || null,
    matchedName: item.matchedName || null,
    candidates: (item.candidates || []) as Prisma.InputJsonValue,
    receivedDate: item.receivedDate || sentAt.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
    receivedTime: item.receivedTime || sentAt.toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false }),
    createdAt: sentAt,
    lookupKey,
  };
}

export const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

export function buildLookupKey(threadId?: string | null, rawItemName?: string | null, unit?: string | null): string | null {
  if (!threadId || !rawItemName) return null;
  const t = normalize(threadId);
  const item = normalize(rawItemName);
  const u = unit ? normalize(unit) : "";
  if (!t || !item) return null;
  return `${t}:${item}:${u}`;
}

export async function saveZaloPendingImports(body: PendingImportBody, client = prisma) {
  if (!Array.isArray(body.items) || body.items.length === 0) throw new ZaloPendingError("Danh sách sản phẩm trống");
  for (const item of body.items) {
    if (!item || typeof item.rawItemName !== "string" || !item.rawItemName.trim()
      || !Number.isFinite(item.quantity) || item.quantity <= 0) throw new ZaloPendingError("Mặt hàng hoặc số lượng không hợp lệ");
  }
  return transaction(client, async (tx) => {
    let count = 0;
    let recalledCount = 0;
    const occurrences = new Map<string, number>();
    for (const item of body.items) {
      const data = itemData(item, body);
      const key = identity(item, body);
      if (!key) { await tx.zaloPendingImport.create({ data }); count++; continue; }
      const source = await tx.zaloInventoryMessage.upsert({
        where: sourceWhere(key),
        create: { accountId: key.sourceAccountId, threadId: key.threadId, msgId: key.sourceMessageId,
          cliMsgId: item.sourceCliMsgId, senderId: data.senderId,
          rawMessage: data.rawMessage, sentAt: data.createdAt },
        update: { updatedAt: new Date() },
      });
      if (source.recalledAt) { recalledCount++; continue; }
      // Đường dự phòng có thể chưa biết đơn vị; đổi kg/cái không tạo lại cùng dòng nguồn.
      const baseKey = JSON.stringify([normalize(item.rawItemName), item.quantity]);
      const occurrenceKey = JSON.stringify([source.id, baseKey]);
      const occurrence = occurrences.get(occurrenceKey) || 0;
      occurrences.set(occurrenceKey, occurrence + 1);
      const sourceItemKey = `${baseKey}:${occurrence}`;
      await tx.zaloPendingImport.upsert({
        where: { sourceId_sourceItemKey: { sourceId: source.id, sourceItemKey } },
        create: { ...data, sourceId: source.id, sourceItemKey },
        update: {}, // Gửi lặp không mở lại mục đã duyệt, bỏ qua hoặc nhập thủ công.
      });
      count++;
    }
    return { count, recalledCount };
  });
}

export async function recallZaloSource(body: RecallSourceBody, client = prisma) {
  const key = identity(body, {});
  if (!key) throw new ZaloPendingError("Thiếu mã tin nhắn bị thu hồi");
  const recalledAt = body.recalledAt ? new Date(body.recalledAt) : new Date();
  if (Number.isNaN(recalledAt.getTime())) throw new ZaloPendingError("Giờ thu hồi không hợp lệ");
  return transaction(client, async (tx) => {
    const source = await tx.zaloInventoryMessage.upsert({
      where: sourceWhere(key),
      create: { accountId: key.sourceAccountId, threadId: key.threadId, msgId: key.sourceMessageId, recalledAt },
      update: { updatedAt: new Date() },
    });
    if (!source.recalledAt) await tx.zaloInventoryMessage.update({ where: { id: source.id }, data: { recalledAt } });
    const result = await tx.zaloPendingImport.updateMany({
      where: { sourceId: source.id, importStatus: "PENDING" },
      data: { importStatus: "RECALLED" },
    });
    return { count: result.count };
  });
}

async function requirePending(tx: Prisma.TransactionClient, ids: number[]) {
  const count = await tx.zaloPendingImport.count({ where: { ...activePendingWhere, id: { in: ids } } });
  if (count !== ids.length) throw new ZaloPendingError("Một số gợi ý đã bị thu hồi hoặc đã xử lý. Vui lòng tải lại danh sách.", 409);
}

export async function markZaloPendingItems(ids: number[], action: "ALREADY_IMPORTED" | "DISMISSED", client = prisma) {
  return transaction(client, async (tx) => {
    await requirePending(tx, ids);
    return tx.zaloPendingImport.updateMany({
      where: { ...activePendingWhere, id: { in: ids } },
      data: { importStatus: action, approvedAt: new Date() },
    });
  });
}

export type ApproveItemInput = {
  id: number;
  approvedCode: string;
  approvedName: string;
  productId?: number;
  isUserSelected?: boolean;
};

export type LearnedSuggestion = {
  productId: number;
  code: string;
  name: string;
  unit?: string;
  categoryName?: string;
  price?: number;
  confirmationCount: number;
  status: "AUTO_FILL" | "SUGGESTION" | "CONFLICT";
  hasConflict?: boolean;
};

export async function approveZaloPendingItems(
  items: ApproveItemInput[], purchaseOrderId?: number, client = prisma,
) {
  const ids = [...new Set(items.map((item) => item.id))];
  if (ids.length !== items.length) throw new ZaloPendingError("Danh sách duyệt có mặt hàng bị lặp");
  return transaction(client, async (tx) => {
    await requirePending(tx, ids);
    const pendingRows = await tx.zaloPendingImport.findMany({
      where: { id: { in: ids } },
      include: { source: true },
    });
    const pendingMap = new Map(pendingRows.map((r) => [r.id, r]));

    for (const item of items) {
      const pending = pendingMap.get(item.id);
      if (!pending) throw new ZaloPendingError("Mặt hàng không tồn tại", 404);

      let approvedCode = item.approvedCode;
      let approvedName = item.approvedName;
      let selectedProductId: number | null = null;

      if (item.productId) {
        const product = await tx.product.findUnique({ where: { id: item.productId } });
        if (!product?.code || !product.isActive) {
          throw new ZaloPendingError("Sản phẩm đã chọn thiếu mã hoặc đã ngừng hoạt động");
        }
        if (!canApplyZaloQuantity(pending.unit, product.unit)) {
          throw new ZaloPendingError("Đơn vị báo nhận của " + pending.rawItemName + " chưa khớp đơn vị mã " + product.code + ". Vui lòng kiểm tra lại.");
        }
        approvedCode = product.code;
        approvedName = product.name;

        const hasValidSource = pending.sourceId !== null && pending.source !== null && pending.source.recalledAt === null;
        if (item.isUserSelected === true && hasValidSource && pending.rawMessage?.trim()) {
          selectedProductId = product.id;
        }
      }

      const threadId = pending.source?.threadId || pending.threadId;
      const lookupKey = pending.lookupKey || buildLookupKey(threadId, pending.rawItemName, pending.unit);

      await tx.zaloPendingImport.update({
        where: { id: item.id },
        data: {
          importStatus: "APPROVED",
          approvedCode,
          approvedName,
          selectedProductId,
          lookupKey,
          purchaseOrderId: purchaseOrderId || null,
          approvedAt: new Date(),
        },
      });
    }
    return { count: ids.length };
  });
}

export async function getLearnedSuggestions(
  items: { lookupKey?: string | null; threadId?: string | null; rawItemName: string; unit?: string | null }[],
  client = prisma,
): Promise<Map<string, LearnedSuggestion | null>> {
  const result = new Map<string, LearnedSuggestion | null>();
  const keys = [
    ...new Set(
      items
        .map((i) => i.lookupKey || buildLookupKey(i.threadId, i.rawItemName, i.unit))
        .filter((k): k is string => Boolean(k))
    ),
  ];
  if (keys.length === 0) return result;

  const feedbacks = await client.zaloPendingImport.findMany({
    where: {
      importStatus: "APPROVED",
      lookupKey: { in: keys },
      selectedProductId: { not: null },
      sourceId: { not: null },
      source: { is: { recalledAt: null } },
    },
    select: {
      lookupKey: true,
      selectedProductId: true,
      sourceId: true,
      unit: true,
      source: { select: { msgId: true, threadId: true } },
      selectedProduct: {
        select: {
          id: true,
          code: true,
          name: true,
          unit: true,
          categoryName: true,
          basePrice: true,
          isActive: true,
        },
      },
    },
  });

  type ProductGroup = {
    product: NonNullable<(typeof feedbacks)[number]["selectedProduct"]>;
    msgIds: Set<string>;
  };
  const keyMap = new Map<string, Map<number, ProductGroup>>();

  for (const row of feedbacks) {
    if (!row.lookupKey || !row.selectedProductId || !row.selectedProduct?.code || !row.selectedProduct.isActive
      || !canApplyZaloQuantity(row.unit, row.selectedProduct.unit)) {
      continue;
    }
    let productMap = keyMap.get(row.lookupKey);
    if (!productMap) {
      productMap = new Map();
      keyMap.set(row.lookupKey, productMap);
    }
    let entry = productMap.get(row.selectedProductId);
    if (!entry) {
      entry = { product: row.selectedProduct, msgIds: new Set() };
      productMap.set(row.selectedProductId, entry);
    }
    const msgId = row.source?.msgId || String(row.sourceId);
    entry.msgIds.add(msgId);
  }

  for (const key of keys) {
    const productMap = keyMap.get(key);
    if (!productMap || productMap.size === 0) {
      result.set(key, null);
      continue;
    }

    if (productMap.size > 1) {
      let totalCount = 0;
      for (const group of productMap.values()) totalCount += group.msgIds.size;
      result.set(key, {
        productId: 0,
        code: "",
        name: "",
        confirmationCount: totalCount,
        status: "CONFLICT",
        hasConflict: true,
      });
      continue;
    }

    const [entry] = Array.from(productMap.values());
    const count = entry.msgIds.size;
    const status: "AUTO_FILL" | "SUGGESTION" = count >= 2 ? "AUTO_FILL" : "SUGGESTION";
    result.set(key, {
      productId: entry.product.id,
      code: entry.product.code || "",
      name: entry.product.name,
      unit: entry.product.unit || undefined,
      categoryName: entry.product.categoryName || undefined,
      price: Number(entry.product.basePrice || 0),
      confirmationCount: count,
      status,
      hasConflict: false,
    });
  }

  return result;
}
