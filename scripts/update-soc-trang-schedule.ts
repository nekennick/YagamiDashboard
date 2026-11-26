import { prisma } from "../lib/prisma";
import { exportBranchKnowledgeBase } from "../lib/branch-directory";

async function main() {
  console.log("Đang tìm chi nhánh YAGAMI SÓC TRĂNG (KH000102)...");

  const branch = await prisma.branchDirectory.findFirst({
    where: {
      OR: [
        { customerCode: "KH000102" },
        { canonicalName: "YAGAMI SÓC TRĂNG" }
      ]
    }
  });

  if (!branch) {
    throw new Error("Không tìm thấy chi nhánh YAGAMI SÓC TRĂNG trong BranchDirectory!");
  }

  console.log(`Tìm thấy chi nhánh ID: ${branch.id}, Tên: ${branch.canonicalName}, Lịch cũ: ${branch.day}`);

  const previousJson = JSON.stringify({
    id: branch.id,
    customerCode: branch.customerCode,
    kvCustomerId: branch.kvCustomerId,
    canonicalName: branch.canonicalName,
    warehouse: branch.warehouse,
    status: branch.status,
    day: branch.day,
    sourceCell: branch.sourceCell,
    notes: branch.notes
  });

  // Cập nhật lịch xe sang THỨ 2
  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.branchDirectory.update({
      where: { id: branch.id },
      data: {
        day: "THỨ 2",
        updatedAt: new Date()
      }
    });

    const nextJson = JSON.stringify({
      id: saved.id,
      customerCode: saved.customerCode,
      kvCustomerId: saved.kvCustomerId,
      canonicalName: saved.canonicalName,
      warehouse: saved.warehouse,
      status: saved.status,
      day: saved.day,
      sourceCell: saved.sourceCell,
      notes: saved.notes
    });

    await tx.branchDirectoryAudit.create({
      data: {
        branchDirectoryId: saved.id,
        action: "UPDATE_SCHEDULE",
        previousJson,
        nextJson,
        actor: "admin"
      }
    });

    return saved;
  });

  console.log(`Đã cập nhật thành công! Chi nhánh ${updated.canonicalName}: lịch xe mới = ${updated.day}`);

  // Cập nhật Knowledge Base
  console.log("Đang đồng bộ lại Knowledge Base...");
  await exportBranchKnowledgeBase();
  console.log("Đã xuất và đồng bộ lại toàn bộ Knowledge Base thành công!");
}

main().catch((err) => {
  console.error("Lỗi cập nhật lịch xe:", err);
  process.exit(1);
});
