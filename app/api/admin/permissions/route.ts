import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth/server";
import { sessionDurationSeconds } from "@/lib/auth/session";
import {
  MANAGEABLE_TABS,
  PUBLIC_MANAGEABLE_TABS,
  getMemberAllowedTabs,
  getPublicAllowedTabs,
  setMemberAllowedTabs,
  setPublicAllowedTabs,
  memberTabsCookieName
} from "@/lib/auth/permissions";

export async function GET() {
  const session = await getCurrentSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ message: "Yêu cầu quyền Quản trị viên." }, { status: 403 });
  }

  const [allowedTabs, publicTabs] = await Promise.all([
    getMemberAllowedTabs(),
    getPublicAllowedTabs()
  ]);
  return NextResponse.json({
    tabs: MANAGEABLE_TABS,
    publicManageableTabs: PUBLIC_MANAGEABLE_TABS,
    allowedTabs,
    publicTabs
  });
}

export async function PUT(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ message: "Yêu cầu quyền Quản trị viên." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      allowedTabs?: string[];
      publicTabs?: string[];
    };
    if (
      body.allowedTabs !== undefined && !Array.isArray(body.allowedTabs) ||
      body.publicTabs !== undefined && !Array.isArray(body.publicTabs) ||
      (body.allowedTabs === undefined && body.publicTabs === undefined)
    ) {
      return NextResponse.json({ message: "Dữ liệu không hợp lệ." }, { status: 400 });
    }

    const updatedAllowedTabs = body.allowedTabs !== undefined
      ? await setMemberAllowedTabs(body.allowedTabs)
      : await getMemberAllowedTabs();

    const updatedPublicTabs = body.publicTabs !== undefined
      ? await setPublicAllowedTabs(body.publicTabs)
      : await getPublicAllowedTabs();

    const response = NextResponse.json({
      success: true,
      allowedTabs: updatedAllowedTabs,
      publicTabs: updatedPublicTabs,
      message: "Đã cập nhật phân quyền tab thành công."
    });

    if (body.allowedTabs !== undefined) {
      response.cookies.set(memberTabsCookieName, encodeURIComponent(JSON.stringify(updatedAllowedTabs)), {
        path: "/",
        httpOnly: false,
        sameSite: "lax",
        maxAge: sessionDurationSeconds
      });
    }

    return response;
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Lỗi lưu cấu hình phân quyền." },
      { status: 500 }
    );
  }
}
