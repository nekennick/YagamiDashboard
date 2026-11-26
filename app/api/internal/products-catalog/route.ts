import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const products = await prisma.product.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        fullName: true,
        categoryName: true,
        unit: true,
        basePrice: true,
        cost: true,
      },
    });

    return NextResponse.json({
      success: true,
      total: products.length,
      products: products.map((p) => ({
        id: p.id,
        code: p.code || "",
        name: p.name,
        fullName: p.fullName || p.name,
        categoryName: p.categoryName || "",
        unit: p.unit || "",
        basePrice: Number(p.basePrice || 0),
        cost: Number(p.cost || 0),
      })),
    });
  } catch (error) {
    console.error("Lỗi lấy danh mục sản phẩm nội bộ cho Zalo Bot:", error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Lỗi server khi lấy danh mục sản phẩm",
      },
      { status: 500 }
    );
  }
}
