import { NextResponse } from "next/server";
import { getPublicAllowedTabs } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

export async function GET() {
  const publicTabs = await getPublicAllowedTabs();
  return NextResponse.json({ publicTabs });
}
