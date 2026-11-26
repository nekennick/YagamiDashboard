import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import {
  activePendingWhere, approveZaloPendingItems, buildLookupKey, getLearnedSuggestions,
  markZaloPendingItems, recallZaloSource, saveZaloPendingImports, type PendingImportBody,
} from "@/lib/zalo-pending-imports";

const databaseUrl = process.env.ZALO_PENDING_TEST_DATABASE_URL;
let client: PrismaClient;
const source = { sourceAccountId: "test-account", threadId: "warehouse", sourceMessageId: "old-message" };
const item = { rawItemName: "bò mỹ lát", quantity: 324.5, unit: "kg", matchedCode: "BM", sentAt: "2026-11-21T11:13:07.000Z" };
const body = (overrides: Partial<PendingImportBody> = {}): PendingImportBody => ({
  ...source, items: [item], rawMessage: "Nhận 324,5kg bò mỹ lát", ...overrides,
});

describe.skipIf(!databaseUrl)("Zalo pending source lifecycle (PostgreSQL riêng)", () => {
  beforeAll(() => {
    if (!new URL(databaseUrl!).pathname.startsWith("/codex_zalo_recall_test_")) {
      throw new Error("Integration tests chỉ chạy với database codex_zalo_recall_test_*");
    }
    client = new PrismaClient({ datasourceUrl: databaseUrl });
  });
  beforeEach(async () => {
    await client.zaloPendingImport.deleteMany();
    await client.zaloInventoryMessage.deleteMany();
  });
  afterAll(async () => { await client?.$disconnect(); });

  it("thu hồi tin cũ, gửi danh sách mới: chỉ còn một gợi ý 324,5 kg", async () => {
    await saveZaloPendingImports(body(), client);
    await recallZaloSource(source, client);
    await saveZaloPendingImports(body({ sourceMessageId: "new-message", items: [item,
      { ...item, rawItemName: "heo xay", quantity: 108, matchedCode: "HX" }] }), client);
    const pending = await client.zaloPendingImport.findMany({ where: activePendingWhere });
    expect(pending).toHaveLength(2);
    expect(pending.filter((row) => row.rawItemName === "bò mỹ lát")).toHaveLength(1);
    expect(Number(pending.find((row) => row.rawItemName === "bò mỹ lát")!.quantity)).toBe(324.5);
    expect(await client.zaloPendingImport.count({ where: { importStatus: "RECALLED" } })).toBe(1);
  });

  it("thu hồi tới trước kết quả AI: giữ dấu thu hồi và từ chối tạo gợi ý muộn", async () => {
    await recallZaloSource(source, client);
    expect(await saveZaloPendingImports(body(), client)).toEqual({ count: 0, recalledCount: 1 });
    expect(await client.zaloPendingImport.count()).toBe(0);
  });

  it("gửi lặp một tin không nhân đôi; hai tin thật giống nhau vẫn được giữ riêng", async () => {
    await saveZaloPendingImports(body(), client);
    await saveZaloPendingImports(body(), client);
    await saveZaloPendingImports(body({ items: [{ ...item, unit: "cái", status: "UNMATCHED" }] }), client);
    expect(await client.zaloPendingImport.count()).toBe(1);
    await saveZaloPendingImports(body({ sourceMessageId: "second-delivery" }), client);
    expect(await client.zaloPendingImport.count()).toBe(2);
  });

  it("thu hồi chỉ tác động đúng tài khoản và nhóm của tin nguồn", async () => {
    await saveZaloPendingImports(body(), client);
    await saveZaloPendingImports(body({ sourceAccountId: "another-account" }), client);
    await saveZaloPendingImports(body({ threadId: "another-group" }), client);
    await recallZaloSource(source, client);
    expect(await client.zaloPendingImport.count({ where: activePendingWhere })).toBe(2);
  });

  it("giữ nguyên xác nhận nhập thủ công; thu hồi và gửi lặp không mở lại mục đó", async () => {
    await saveZaloPendingImports(body(), client);
    const row = await client.zaloPendingImport.findFirstOrThrow();
    await markZaloPendingItems([row.id], "ALREADY_IMPORTED", client);
    const confirmed = await client.zaloPendingImport.findUniqueOrThrow({ where: { id: row.id } });
    await recallZaloSource(source, client);
    await saveZaloPendingImports(body(), client);
    const after = await client.zaloPendingImport.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.importStatus).toBe("ALREADY_IMPORTED");
    expect(after.approvedAt).toEqual(confirmed.approvedAt);
    expect(await client.zaloPendingImport.count()).toBe(1);
  });

  it("giữ lịch sử mục đã duyệt và đã bỏ qua khi thu hồi", async () => {
    await saveZaloPendingImports(body(), client);
    let row = await client.zaloPendingImport.findFirstOrThrow();
    await approveZaloPendingItems([{ id: row.id, approvedCode: "BM", approvedName: "Bò Mỹ lát" }], undefined, client);
    await recallZaloSource(source, client);
    expect((await client.zaloPendingImport.findUniqueOrThrow({ where: { id: row.id } })).importStatus).toBe("APPROVED");
    await saveZaloPendingImports(body({ sourceMessageId: "dismissed" }), client);
    row = await client.zaloPendingImport.findFirstOrThrow({ where: { importStatus: "PENDING" } });
    await markZaloPendingItems([row.id], "DISMISSED", client);
    await recallZaloSource({ ...source, sourceMessageId: "dismissed" }, client);
    expect((await client.zaloPendingImport.findUniqueOrThrow({ where: { id: row.id } })).importStatus).toBe("DISMISSED");
  });

  it("chặn duyệt từ màn hình cũ, không duyệt một phần của danh sách có tin thu hồi", async () => {
    await saveZaloPendingImports(body(), client);
    await saveZaloPendingImports(body({ sourceMessageId: "valid" }), client);
    const rows = await client.zaloPendingImport.findMany();
    await recallZaloSource(source, client);
    await expect(approveZaloPendingItems(rows.map((row) => ({ id: row.id, approvedCode: "BM", approvedName: "Bò Mỹ lát" })),
      undefined, client)).rejects.toMatchObject({ status: 409 });
    expect(await client.zaloPendingImport.count({ where: { importStatus: "APPROVED" } })).toBe(0);
  });

  it("nút nhập thủ công không thể ghi đè một gợi ý đã thu hồi", async () => {
    await saveZaloPendingImports(body(), client);
    const row = await client.zaloPendingImport.findFirstOrThrow();
    await recallZaloSource(source, client);
    await expect(markZaloPendingItems([row.id], "ALREADY_IMPORTED", client)).rejects.toMatchObject({ status: 409 });
    expect((await client.zaloPendingImport.findUniqueOrThrow({ where: { id: row.id } })).importStatus).toBe("RECALLED");
  });

  it("POST và thu hồi đồng thời không để lại mục còn chờ", async () => {
    await Promise.all([saveZaloPendingImports(body(), client), recallZaloSource(source, client)]);
    expect(await client.zaloPendingImport.count({ where: activePendingWhere })).toBe(0);
    const state = await client.zaloInventoryMessage.findFirstOrThrow();
    expect(state.recalledAt).not.toBeNull();
  });

  it("hai yêu cầu đồng thời của cùng một tin chỉ tạo một mục", async () => {
    await Promise.all([saveZaloPendingImports(body(), client), saveZaloPendingImports(body(), client)]);
    expect(await client.zaloPendingImport.count()).toBe(1);
  });

  it("duyệt và thu hồi đồng thời: chỉ duyệt trước thu hồi hoặc từ chối toàn bộ", async () => {
    await saveZaloPendingImports(body(), client);
    const row = await client.zaloPendingImport.findFirstOrThrow();
    const [approval] = await Promise.allSettled([
      approveZaloPendingItems([{ id: row.id, approvedCode: "BM", approvedName: "Bò Mỹ lát" }], undefined, client),
      recallZaloSource(source, client),
    ]);
    const after = await client.zaloPendingImport.findUniqueOrThrow({ where: { id: row.id }, include: { source: true } });
    expect(after.source?.recalledAt).not.toBeNull();
    if (approval.status === "fulfilled") expect(after.importStatus).toBe("APPROVED");
    else {
      expect(approval.reason).toMatchObject({ status: 409 });
      expect(after.importStatus).toBe("RECALLED");
    }
  });

  it("một tin có hai dòng hàng giống nhau vẫn giữ đủ, gửi lặp không thành bốn", async () => {
    await saveZaloPendingImports(body({ items: [item, item] }), client);
    await saveZaloPendingImports(body({ items: [item, item] }), client);
    expect(await client.zaloPendingImport.count()).toBe(2);
  });

  it("món trong batch gắn riêng mã tin; thu hồi một tin không xóa món của tin khác", async () => {
    await saveZaloPendingImports(body({ items: [{ ...item, ...source },
      { ...item, ...source, sourceMessageId: "new-message", rawItemName: "heo xay", quantity: 108 }] }), client);
    await recallZaloSource(source, client);
    const pending = await client.zaloPendingImport.findMany({ where: activePendingWhere });
    expect(pending.map((row) => row.rawItemName)).toEqual(["heo xay"]);
  });

  it("chặn duyệt 20 thùng cải muối vào mã tính theo hộp", async () => {
    const product = await client.product.upsert({
      where: { kvProductId: 900005 },
      create: { kvProductId: 900005, code: "CM", name: "Cải Muối", rawJson: "{}", unit: "Hộp" },
      update: { isActive: true, unit: "Hộp" },
    });
    await saveZaloPendingImports(body({
      sourceMessageId: "msg-unit-mismatch", rawMessage: "Nhận 20th cải muối",
      items: [{ rawItemName: "cải muối", quantity: 20, unit: "thùng" }],
    }), client);
    const pending = await client.zaloPendingImport.findFirstOrThrow({ where: activePendingWhere });
    for (const isUserSelected of [false, true]) {
      await expect(approveZaloPendingItems([
        { id: pending.id, approvedCode: "CM", approvedName: "Cải Muối", productId: product.id, isUserSelected },
      ], undefined, client)).rejects.toThrow(/Đơn vị báo nhận/);
    }
    expect(await client.zaloPendingImport.findUnique({ where: { id: pending.id } }))
      .toMatchObject({ importStatus: "PENDING", selectedProductId: null });
  });

  it("học lựa chọn người dùng: 1 tin xác nhận gợi ý ở đầu, 2 tin thì điền sẵn", async () => {
    const prodBX = await client.product.upsert({
      where: { kvProductId: 900001 },
      create: { kvProductId: 900001, code: "BX", name: "Bò xay", rawJson: "{}", isActive: true, basePrice: 150000, unit: "kg" },
      update: { isActive: true, unit: "kg" },
    });

    // Tin 1: báo "bò xay"
    await saveZaloPendingImports(body({ sourceMessageId: "msg-1", items: [{ rawItemName: "bò xay", quantity: 10, unit: "kg" }] }), client);
    const row1 = await client.zaloPendingImport.findFirstOrThrow({ where: { rawItemName: "bò xay" } });

    // User chủ động chọn mã BX và duyệt
    await approveZaloPendingItems([{ id: row1.id, approvedCode: "BX", approvedName: "Bò xay", productId: prodBX.id, isUserSelected: true }], undefined, client);

    // Tin 2: báo "bò xay" cùng nhóm và đơn vị
    await saveZaloPendingImports(body({ sourceMessageId: "msg-2", items: [{ rawItemName: "bò xay", quantity: 15, unit: "kg" }] }), client);
    const pending2 = await client.zaloPendingImport.findMany({ where: activePendingWhere });
    const suggestions1 = await getLearnedSuggestions(pending2.map(p => ({ threadId: p.threadId, rawItemName: p.rawItemName, unit: p.unit, lookupKey: p.lookupKey })), client);
    const lookupKey = buildLookupKey("warehouse", "bò xay", "kg")!;
    const learned1 = suggestions1.get(lookupKey);

    // 1 tin xác nhận: status là SUGGESTION, confirmationCount = 1
    expect(learned1).not.toBeNull();
    expect(learned1?.code).toBe("BX");
    expect(learned1?.confirmationCount).toBe(1);
    expect(learned1?.status).toBe("SUGGESTION");
    expect(learned1?.hasConflict).toBe(false);

    // User tiếp tục xác nhận tin 2 với mã BX
    const row2 = pending2.find(p => p.rawItemName === "bò xay")!;
    await approveZaloPendingItems([{ id: row2.id, approvedCode: "BX", approvedName: "Bò xay", productId: prodBX.id, isUserSelected: true }], undefined, client);

    // Tin 3: báo "bò xay"
    await saveZaloPendingImports(body({ sourceMessageId: "msg-3", items: [{ rawItemName: "bò xay", quantity: 20, unit: "kg" }] }), client);
    const pending3 = await client.zaloPendingImport.findMany({ where: activePendingWhere });
    const suggestions2 = await getLearnedSuggestions(pending3.map(p => ({ threadId: p.threadId, rawItemName: p.rawItemName, unit: p.unit, lookupKey: p.lookupKey })), client);
    const learned2 = suggestions2.get(lookupKey);

    // 2 tin khác nhau xác nhận: status là AUTO_FILL, confirmationCount = 2
    expect(learned2).not.toBeNull();
    expect(learned2?.code).toBe("BX");
    expect(learned2?.confirmationCount).toBe(2);
    expect(learned2?.status).toBe("AUTO_FILL");
  });

  it("tin gửi lặp chỉ tính một lần cho cùng mã", async () => {
    const prodBX = await client.product.upsert({
      where: { kvProductId: 900001 },
      create: { kvProductId: 900001, code: "BX", name: "Bò xay", rawJson: "{}", isActive: true, unit: "kg" },
      update: { isActive: true, unit: "kg" },
    });

    // Tin gửi có 2 dòng giống nhau trong cùng 1 tin
    await saveZaloPendingImports(body({ sourceMessageId: "msg-dup", items: [
      { rawItemName: "bò xay", quantity: 10, unit: "kg" },
      { rawItemName: "bò xay", quantity: 10, unit: "kg" },
    ] }), client);
    const rows = await client.zaloPendingImport.findMany({ where: { rawItemName: "bò xay" } });
    expect(rows).toHaveLength(2);

    // Duyệt cả 2 dòng của cùng tin
    await approveZaloPendingItems(rows.map(r => ({ id: r.id, approvedCode: "BX", approvedName: "Bò xay", productId: prodBX.id, isUserSelected: true })), undefined, client);

    const lookupKey = buildLookupKey("warehouse", "bò xay", "kg")!;
    const suggestions = await getLearnedSuggestions([{ rawItemName: "bò xay", unit: "kg", threadId: "warehouse" }], client);
    const learned = suggestions.get(lookupKey);

    // Cùng 1 tin Zalo msg-dup -> chỉ tính 1 lần xác nhận
    expect(learned?.confirmationCount).toBe(1);
    expect(learned?.status).toBe("SUGGESTION");
  });

  it("mã tự điền, Đã nhập và Bỏ qua không sinh phản hồi học được", async () => {
    const prodBX = await client.product.upsert({
      where: { kvProductId: 900001 },
      create: { kvProductId: 900001, code: "BX", name: "Bò xay", rawJson: "{}", isActive: true, unit: "kg" },
      update: { isActive: true, unit: "kg" },
    });

    // 1. Mã tự điền (isUserSelected: false)
    await saveZaloPendingImports(body({ sourceMessageId: "msg-auto", items: [{ rawItemName: "bò xay", quantity: 10, unit: "kg" }] }), client);
    let row = await client.zaloPendingImport.findFirstOrThrow({ where: { rawItemName: "bò xay" } });
    await approveZaloPendingItems([{ id: row.id, approvedCode: "BX", approvedName: "Bò xay", productId: prodBX.id, isUserSelected: false }], undefined, client);

    const lookupKey = buildLookupKey("warehouse", "bò xay", "kg")!;
    let suggestions = await getLearnedSuggestions([{ rawItemName: "bò xay", unit: "kg", threadId: "warehouse" }], client);
    expect(suggestions.get(lookupKey)).toBeNull();

    // 2. Đã nhập (ALREADY_IMPORTED)
    await saveZaloPendingImports(body({ sourceMessageId: "msg-imported", items: [{ rawItemName: "bò xay", quantity: 10, unit: "kg" }] }), client);
    row = await client.zaloPendingImport.findFirstOrThrow({ where: { importStatus: "PENDING" } });
    await markZaloPendingItems([row.id], "ALREADY_IMPORTED", client);
    suggestions = await getLearnedSuggestions([{ rawItemName: "bò xay", unit: "kg", threadId: "warehouse" }], client);
    expect(suggestions.get(lookupKey)).toBeNull();

    // 3. Bỏ qua (DISMISSED)
    await saveZaloPendingImports(body({ sourceMessageId: "msg-dismissed", items: [{ rawItemName: "bò xay", quantity: 10, unit: "kg" }] }), client);
    row = await client.zaloPendingImport.findFirstOrThrow({ where: { importStatus: "PENDING" } });
    await markZaloPendingItems([row.id], "DISMISSED", client);
    suggestions = await getLearnedSuggestions([{ rawItemName: "bò xay", unit: "kg", threadId: "warehouse" }], client);
    expect(suggestions.get(lookupKey)).toBeNull();
  });

  it("khác nhóm hoặc khác đơn vị thì tra riêng", async () => {
    const prodBX = await client.product.upsert({
      where: { kvProductId: 900001 },
      create: { kvProductId: 900001, code: "BX", name: "Bò xay", rawJson: "{}", isActive: true, unit: "kg" },
      update: { isActive: true, unit: "kg" },
    });

    // Duyệt ở nhóm warehouse, đơn vị kg
    await saveZaloPendingImports(body({ sourceMessageId: "msg-g1", items: [{ rawItemName: "bò xay", quantity: 10, unit: "kg" }] }), client);
    const row = await client.zaloPendingImport.findFirstOrThrow();
    await approveZaloPendingItems([{ id: row.id, approvedCode: "BX", approvedName: "Bò xay", productId: prodBX.id, isUserSelected: true }], undefined, client);

    // Tra ở nhóm khác
    const diffGroup = await getLearnedSuggestions([{ threadId: "other-group", rawItemName: "bò xay", unit: "kg" }], client);
    expect(diffGroup.get(buildLookupKey("other-group", "bò xay", "kg")!)).toBeNull();

    // Tra ở đơn vị khác (thùng)
    const diffUnit = await getLearnedSuggestions([{ threadId: "warehouse", rawItemName: "bò xay", unit: "thùng" }], client);
    expect(diffUnit.get(buildLookupKey("warehouse", "bò xay", "thùng")!)).toBeNull();
  });

  it("hai mã xung đột buộc chọn lại", async () => {
    const prodA = await client.product.upsert({
      where: { kvProductId: 900002 },
      create: { kvProductId: 900002, code: "BX-A", name: "Bò xay loại A", rawJson: "{}", isActive: true, unit: "kg" },
      update: { isActive: true, unit: "kg" },
    });
    const prodB = await client.product.upsert({
      where: { kvProductId: 900003 },
      create: { kvProductId: 900003, code: "BX-B", name: "Bò xay loại B", rawJson: "{}", isActive: true, unit: "kg" },
      update: { isActive: true, unit: "kg" },
    });

    // Tin 1 chọn mã BX-A
    await saveZaloPendingImports(body({ sourceMessageId: "msg-a", items: [{ rawItemName: "bò xay", quantity: 10, unit: "kg" }] }), client);
    const rowA = await client.zaloPendingImport.findFirstOrThrow({ where: { importStatus: "PENDING" } });
    await approveZaloPendingItems([{ id: rowA.id, approvedCode: "BX-A", approvedName: "Bò xay loại A", productId: prodA.id, isUserSelected: true }], undefined, client);

    // Tin 2 chọn mã BX-B
    await saveZaloPendingImports(body({ sourceMessageId: "msg-b", items: [{ rawItemName: "bò xay", quantity: 15, unit: "kg" }] }), client);
    const rowB = await client.zaloPendingImport.findFirstOrThrow({ where: { importStatus: "PENDING" } });
    await approveZaloPendingItems([{ id: rowB.id, approvedCode: "BX-B", approvedName: "Bò xay loại B", productId: prodB.id, isUserSelected: true }], undefined, client);

    const lookupKey = buildLookupKey("warehouse", "bò xay", "kg")!;
    const suggestions = await getLearnedSuggestions([{ threadId: "warehouse", rawItemName: "bò xay", unit: "kg" }], client);
    const learned = suggestions.get(lookupKey);

    expect(learned?.hasConflict).toBe(true);
    expect(learned?.status).toBe("CONFLICT");
  });

  it("thu hồi trước hoặc sau duyệt, mã ngừng hoạt động đều không để lại gợi ý học được", async () => {
    const prod = await client.product.upsert({
      where: { kvProductId: 900004 },
      create: { kvProductId: 900004, code: "TH", name: "Thịt hộp", rawJson: "{}", isActive: true, unit: "hộp" },
      update: { isActive: true, unit: "hộp" },
    });

    // Ca 1: Thu hồi sau duyệt
    await saveZaloPendingImports(body({ sourceMessageId: "msg-recall-after", items: [{ rawItemName: "thịt hộp", quantity: 5, unit: "hộp" }] }), client);
    const row1 = await client.zaloPendingImport.findFirstOrThrow({ where: { importStatus: "PENDING" } });
    await approveZaloPendingItems([{ id: row1.id, approvedCode: "TH", approvedName: "Thịt hộp", productId: prod.id, isUserSelected: true }], undefined, client);

    const lookupKey = buildLookupKey("warehouse", "thịt hộp", "hộp")!;
    let suggestions = await getLearnedSuggestions([{ threadId: "warehouse", rawItemName: "thịt hộp", unit: "hộp" }], client);
    expect(suggestions.get(lookupKey)?.code).toBe("TH");

    // Thu hồi tin đó
    await recallZaloSource({ ...source, sourceMessageId: "msg-recall-after" }, client);
    suggestions = await getLearnedSuggestions([{ threadId: "warehouse", rawItemName: "thịt hộp", unit: "hộp" }], client);
    expect(suggestions.get(lookupKey)).toBeNull();

    // Ca 2: Mã ngừng hoạt động (isActive = false)
    await saveZaloPendingImports(body({ sourceMessageId: "msg-active-test", items: [{ rawItemName: "thịt hộp", quantity: 5, unit: "hộp" }] }), client);
    const row2 = await client.zaloPendingImport.findFirstOrThrow({ where: { importStatus: "PENDING" } });
    await approveZaloPendingItems([{ id: row2.id, approvedCode: "TH", approvedName: "Thịt hộp", productId: prod.id, isUserSelected: true }], undefined, client);

    // Vô hiệu hóa sản phẩm
    await client.product.update({ where: { id: prod.id }, data: { isActive: false } });
    suggestions = await getLearnedSuggestions([{ threadId: "warehouse", rawItemName: "thịt hộp", unit: "hộp" }], client);
    expect(suggestions.get(lookupKey)).toBeNull();
  });
});
