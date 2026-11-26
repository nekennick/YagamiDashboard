import { MorningReportView } from "@/components/orders/morning-report-view";
import { getMorningReport } from "@/lib/goclaw/morning-report";
import { getCurrentSession } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

export default async function OrderSchedulePage() {
  const [report, session] = await Promise.all([
    getMorningReport().catch(() => null),
    getCurrentSession()
  ]);
  return <MorningReportView initialReport={report} readOnly={!session} />;
}
