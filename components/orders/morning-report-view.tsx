"use client";

import {
  AlertTriangle,
  ChevronDown,
  ClipboardList,
  LoaderCircle,
  RefreshCw
} from "lucide-react";
import { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";

type WarehouseReport = {
  name: string;
  scheduled?: {
    branches: number;
    orders: number;
    revenue: number;
    branchNames: string[];
  };
  missingBranches?: Array<{ name: string }>;
  external?: {
    branches: number;
    orders: number;
    revenue: number;
  };
  otherSchedule?: {
    orders: number;
    revenue: number;
  };
};

type MorningReport = {
  generatedAt: string;
  status: "ok" | "error";
  summary: string;
  metrics: Record<string, number | undefined>;
  warehouses: WarehouseReport[];
  alerts: string[];
};

type StockPressure = {
  warehouse: string;
  code: string;
  demand: number;
  stock: number;
  reserved: number;
  available: number;
};

export function MorningReportView({
  initialReport,
  readOnly = false
}: {
  initialReport: MorningReport | null;
  readOnly?: boolean;
}) {
  const [report, setReport] = useState(initialReport);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stockPressure = useMemo(
    () => (report ? parseStockPressure(report.summary) : []),
    [report]
  );
  const missingByWarehouse = useMemo(
    () =>
      new Map(
        (report ? parseMissingBranches(report.summary) : []).map((group) => [
          normalizeWarehouseKey(group.warehouse),
          group.branches
        ])
      ),
    [report]
  );
  const externalByWarehouse = useMemo(
    () =>
      new Map(
        (report ? parseExternalDeliveries(report.summary) : []).map((item) => [
          normalizeWarehouseKey(item.warehouse),
          item.branches
        ])
      ),
    [report]
  );

  async function refresh() {
    if (readOnly) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/morning-report", { cache: "no-store" });
      const payload = (await response.json()) as MorningReport & { message?: string };
      if (!response.ok || !payload.summary) {
        throw new Error(payload.message ?? "Không thể làm mới báo cáo.");
      }
      setReport(payload);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Không thể làm mới báo cáo.");
    } finally {
      setLoading(false);
    }
  }

  if (!report) {
    return <EmptyReport loading={loading} onRefresh={refresh} readOnly={readOnly} />;
  }

  // Tổng hợp số liệu KPI từ warehouses & metrics
  const scheduledBranches = report.metrics.scheduledBranches ?? 0;
  const orderedBranches = report.metrics.orderedBranches ?? 0;
  const missingBranchesCount = report.metrics.missingBranches ?? 0;

  const totalScheduledOrders =
    report.metrics.scheduledOrders ??
    report.warehouses.reduce((sum, w) => sum + (w.scheduled?.orders ?? 0), 0);
  const totalScheduledRevenue = report.warehouses.reduce(
    (sum, w) => sum + (w.scheduled?.revenue ?? 0),
    0
  );

  const totalExternalOrders = report.warehouses.reduce(
    (sum, w) => sum + (w.external?.orders ?? 0),
    0
  );
  const totalExternalRevenue = report.warehouses.reduce(
    (sum, w) => sum + (w.external?.revenue ?? 0),
    0
  );

  const totalOtherOrders = report.warehouses.reduce(
    (sum, w) => sum + (w.otherSchedule?.orders ?? 0),
    0
  );
  const totalOtherRevenue = report.warehouses.reduce(
    (sum, w) => sum + (w.otherSchedule?.revenue ?? 0),
    0
  );

  const syncTimeLabel = extractSyncTime(report.summary, report.generatedAt);
  const stockByWarehouse = groupStockByWarehouse(stockPressure);

  const kpiCards = [
    {
      label: "LỊCH HÔM NAY",
      value: `${formatNumber(orderedBranches)}/${formatNumber(scheduledBranches)} CN`,
      sub: `Đã đặt: ${formatNumber(orderedBranches)} chi nhánh`,
      borderTop: "border-t-blue-600 dark:border-t-blue-500",
      cardBg: "bg-white dark:bg-slate-900",
      valueColor: "text-slate-950 dark:text-white",
      subColor: "text-blue-600 dark:text-blue-400"
    },
    {
      label: "CHƯA ĐẶT HÀNG",
      value: `${formatNumber(missingBranchesCount)} CN`,
      sub: missingBranchesCount > 0 ? "Cần nhắc đặt đơn" : "Đã đặt đủ 100%",
      borderTop:
        missingBranchesCount > 0
          ? "border-t-rose-600 dark:border-t-rose-500"
          : "border-t-emerald-600 dark:border-t-emerald-500",
      cardBg:
        missingBranchesCount > 0
          ? "bg-rose-50/90 border-rose-200 dark:bg-rose-950/30 dark:border-rose-500/30"
          : "bg-emerald-50/70 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-500/30",
      valueColor:
        missingBranchesCount > 0
          ? "text-rose-600 dark:text-rose-400"
          : "text-emerald-700 dark:text-emerald-300",
      subColor:
        missingBranchesCount > 0
          ? "text-rose-600 dark:text-rose-400"
          : "text-emerald-700 dark:text-emerald-400"
    },
    {
      label: "ĐƠN THEO LỊCH",
      value: `${formatNumber(totalScheduledOrders)} phiếu`,
      sub: formatCurrency(totalScheduledRevenue),
      borderTop: "border-t-emerald-600 dark:border-t-emerald-500",
      cardBg: "bg-white dark:bg-slate-900",
      valueColor: "text-slate-950 dark:text-white",
      subColor: "text-emerald-700 dark:text-emerald-400"
    },
    {
      label: "GỬI XE NGOÀI",
      value: `${formatNumber(totalExternalOrders)} phiếu`,
      sub: formatCurrency(totalExternalRevenue),
      borderTop: "border-t-sky-600 dark:border-t-sky-500",
      cardBg: "bg-white dark:bg-slate-900",
      valueColor: "text-slate-950 dark:text-white",
      subColor: "text-sky-700 dark:text-sky-400"
    },
    {
      label: "NGOÀI LỊCH KHÁC",
      value: `${formatNumber(totalOtherOrders)} phiếu`,
      sub: formatCurrency(totalOtherRevenue),
      borderTop: "border-t-slate-600 dark:border-t-slate-500",
      cardBg: "bg-white dark:bg-slate-900",
      valueColor: "text-slate-950 dark:text-white",
      subColor: "text-slate-600 dark:text-slate-400"
    }
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* 1. BANNER HEADER INFOGRAPHIC */}
      <section className="overflow-hidden rounded-2xl border-b-4 border-b-amber-400 bg-slate-900 px-5 py-5 text-white shadow-md sm:px-7 sm:py-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-stretch gap-3.5">
            <span className="w-1.5 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
            <div>
              <h1 className="text-xl font-extrabold uppercase tracking-wide text-white sm:text-2xl lg:text-3xl">
                BÁO CÁO ĐÓNG HÀNG SÁNG
              </h1>
              <p className="mt-1 text-xs font-medium text-slate-300 sm:text-sm">
                {formatShortDate(report.generatedAt)} • Chốt số liệu lúc {syncTimeLabel} (KiotViet)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
            <span
              className={`inline-flex items-center rounded-full px-4 py-1.5 text-xs font-bold uppercase tracking-wider ${
                report.status === "ok"
                  ? "bg-emerald-800/90 text-emerald-200 border border-emerald-600/50"
                  : "bg-rose-800/90 text-rose-200 border border-rose-600/50"
              }`}
            >
              {report.status === "ok" ? "ĐÃ ĐỒNG BỘ" : "BÁO CÁO CÓ LỖI"}
            </span>
            {!readOnly ? (
              <RefreshButton loading={loading} onClick={refresh} />
            ) : null}
          </div>
        </div>
        {error ? (
          <p aria-live="polite" className="mt-2 text-xs text-rose-300">
            {error}
          </p>
        ) : null}
      </section>

      {/* 2. HÀNG 5 THẺ KPI */}
      <section aria-label="Tổng quan đặt hàng" className="grid grid-cols-6 gap-2.5 sm:gap-3.5 lg:grid-cols-5">
        {kpiCards.map((item, idx) => (
          <Card
            key={item.label}
            className={`overflow-hidden border border-slate-200 border-t-4 shadow-xs dark:border-slate-800 ${item.borderTop} ${item.cardBg} ${
              idx < 3 ? "col-span-2" : "col-span-3"
            } lg:col-span-1`}
          >
            <CardContent className="p-3 sm:p-4">
              <p className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 sm:text-xs">
                {item.label}
              </p>
              <p className={`mt-1.5 text-lg font-extrabold tracking-tight tabular-nums sm:text-2xl ${item.valueColor}`}>
                {item.value}
              </p>
              <p className={`mt-1 truncate text-[11px] font-bold sm:text-xs ${item.subColor}`}>
                {item.sub}
              </p>
            </CardContent>
          </Card>
        ))}
      </section>

      {/* 3. CHI TIẾT ĐÓNG HÀNG THEO KHO */}
      {report.warehouses.length > 0 && (
        <section aria-label="Chi tiết đóng hàng theo kho" className="space-y-3">
          <h2 className="text-base font-extrabold uppercase tracking-wide text-slate-900 dark:text-slate-100 sm:text-lg">
            CHI TIẾT ĐÓNG HÀNG THEO KHO
          </h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {report.warehouses.map((warehouse) => {
              const wKey = normalizeWarehouseKey(warehouse.name);
              const missingList =
                warehouse.missingBranches && warehouse.missingBranches.length > 0
                  ? warehouse.missingBranches.map((b) => b.name)
                  : missingByWarehouse.get(wKey) ?? [];
              const missingCount = missingList.length;
              const externalBranches = externalByWarehouse.get(wKey) ?? [];
              const orderedList = warehouse.scheduled?.branchNames ?? [];

              return (
                <Card
                  key={warehouse.name}
                  className="flex flex-col overflow-hidden border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  {/* Header kho tối */}
                  <div className="bg-slate-900 px-4 py-3 text-white sm:px-5">
                    <h3 className="text-sm font-extrabold uppercase tracking-wide sm:text-base">
                      {warehouse.name}
                    </h3>
                    <p className="mt-0.5 text-xs font-medium text-slate-300">
                      {warehouse.scheduled
                        ? `${formatNumber(warehouse.scheduled.branches)} chi nhánh • ${formatNumber(warehouse.scheduled.orders)} phiếu • ${formatCurrency(warehouse.scheduled.revenue)}`
                        : "Chưa có dữ liệu đơn theo lịch"}
                    </p>
                  </div>

                  {/* Nội dung kho */}
                  <div className="flex flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
                    <div className="space-y-3">
                      {/* Đã đặt hàng */}
                      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                        <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                          ĐÃ ĐẶT HÀNG ({formatNumber(warehouse.scheduled?.branches ?? orderedList.length)} CHI NHÁNH)
                        </p>
                        <p className="mt-1.5 text-xs font-medium leading-5 text-slate-700 dark:text-slate-300 sm:text-sm">
                          {orderedList.length > 0 ? orderedList.join(", ") : "Chưa có chi nhánh đặt."}
                        </p>
                      </div>

                      {/* Chưa đặt hàng */}
                      <div
                        className={`rounded-xl border p-3.5 ${
                          missingCount > 0
                            ? "border-rose-200 bg-rose-50/90 dark:border-rose-500/30 dark:bg-rose-950/30"
                            : "border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/20 dark:bg-emerald-950/20"
                        }`}
                      >
                        <p
                          className={`text-xs font-extrabold uppercase tracking-wide ${
                            missingCount > 0
                              ? "text-rose-700 dark:text-rose-300"
                              : "text-emerald-700 dark:text-emerald-400"
                          }`}
                        >
                          CHƯA ĐẶT HÀNG ({formatNumber(missingCount)})
                        </p>
                        <p
                          className={`mt-1 text-xs font-extrabold sm:text-sm ${
                            missingCount > 0
                              ? "text-rose-700 dark:text-rose-200"
                              : "text-emerald-700 dark:text-emerald-300"
                          }`}
                        >
                          {missingCount > 0 ? missingList.join(", ") : "Không có"}
                        </p>
                      </div>
                    </div>

                    {/* Footer xe ngoài & ngoài lịch */}
                    <div className="space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400 sm:text-sm">
                      <p>
                        <span className="font-medium">Gửi xe ngoài: </span>
                        <strong className="font-bold text-slate-950 dark:text-white">
                          {formatNumber(warehouse.external?.orders ?? 0)} phiếu (
                          {formatCurrency(warehouse.external?.revenue ?? 0)})
                        </strong>
                      </p>
                      {externalBranches.length > 0 ? (
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {externalBranches.join(", ")}
                        </p>
                      ) : null}
                      <p>
                        <span className="font-medium">Ngoài lịch khác: </span>
                        <strong className="font-bold text-slate-950 dark:text-white">
                          {formatNumber(warehouse.otherSchedule?.orders ?? 0)} phiếu (
                          {formatCurrency(warehouse.otherSchedule?.revenue ?? 0)})
                        </strong>
                      </p>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. 4 MÃ SIẾT TỒN (THEO LỊCH + XE NGOÀI) */}
      {stockByWarehouse.length > 0 && (
        <section aria-label="4 mã siết tồn" className="space-y-3">
          <h2 className="text-base font-extrabold uppercase tracking-wide text-slate-900 dark:text-slate-100 sm:text-lg">
            4 MÃ SIẾT TỒN (THEO LỊCH + XE NGOÀI)
          </h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {stockByWarehouse.map((group) => (
              <Card
                key={group.warehouse}
                className="overflow-hidden border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="bg-slate-900 px-4 py-2.5 text-white sm:px-5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wide sm:text-sm">
                    {group.warehouse}
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                        <th className="px-3 py-2.5 text-left sm:px-4">MÃ</th>
                        <th className="px-2.5 py-2.5 text-right sm:px-4">CẦN</th>
                        <th className="px-2.5 py-2.5 text-right sm:px-4">TỒN</th>
                        <th className="px-2.5 py-2.5 text-right sm:px-4">GIỮ</th>
                        <th className="px-3 py-2.5 text-right sm:px-4">KHẢ DỤNG</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.rows.map((row) => {
                        const isShort = row.available < row.demand;
                        return (
                          <tr
                            key={row.code}
                            className={`border-b border-slate-100 last:border-0 dark:border-slate-800 ${
                              isShort ? "bg-rose-50/70 dark:bg-rose-950/20" : ""
                            }`}
                          >
                            <td className="px-3 py-3 font-extrabold text-slate-950 dark:text-white sm:px-4">
                              <span translate="no">{row.code}</span>
                            </td>
                            <td className="px-2.5 py-3 text-right font-extrabold tabular-nums text-slate-950 dark:text-white sm:px-4">
                              {formatNumber(row.demand)}
                            </td>
                            <td className="px-2.5 py-3 text-right font-medium tabular-nums text-slate-600 dark:text-slate-300 sm:px-4">
                              {formatNumber(row.stock)}
                            </td>
                            <td className="px-2.5 py-3 text-right font-medium tabular-nums text-slate-600 dark:text-slate-300 sm:px-4">
                              {formatNumber(row.reserved)}
                            </td>
                            <td
                              className={`px-3 py-3 text-right font-extrabold tabular-nums sm:px-4 ${
                                isShort
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-emerald-600 dark:text-emerald-400"
                              }`}
                            >
                              {formatNumber(row.available)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* 5. CẦN THEO DÕI (HỘP VÀNG Ở DƯỚI) */}
      {report.alerts.length > 0 && (
        <section aria-label="Cần theo dõi">
          <div className="rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-amber-900 shadow-2xs dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200 sm:px-5">
            <ul className="space-y-1 text-xs font-bold sm:text-sm">
              {report.alerts.map((alert) => (
                <li key={alert} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <span>Cần theo dõi: {alert.replace(/^Cần theo dõi:\s*/i, "")}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* 6. BÁO CÁO GỐC (THU GỌN) */}
      <SourceReport summary={report.summary} />
    </div>
  );
}

function SourceReport({ summary }: { summary: string }) {
  return (
    <details className="group rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 text-sm font-semibold text-slate-900 marker:hidden dark:text-white">
        <span className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-slate-500" aria-hidden="true" />
          Báo cáo gốc
        </span>
        <ChevronDown
          className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="border-t border-slate-100 p-4 dark:border-slate-800">
        <pre className="whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 font-sans text-sm leading-6 text-slate-700 dark:bg-slate-950 dark:text-slate-300">
          {summary}
        </pre>
      </div>
    </details>
  );
}

function EmptyReport({
  loading,
  onRefresh,
  readOnly = false
}: {
  loading: boolean;
  onRefresh: () => void;
  readOnly?: boolean;
}) {
  return (
    <Card>
      <CardContent className="flex min-h-72 flex-col items-center justify-center gap-3 p-8 text-center">
        <AlertTriangle className="h-8 w-8 text-amber-500" aria-hidden="true" />
        <div>
          <p className="font-semibold text-slate-950 dark:text-white">
            Chưa tải được báo cáo sáng
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {readOnly
              ? "Hiện chưa có dữ liệu báo cáo sáng mới nhất."
              : "Kiểm tra GoClaw rồi thử lại."}
          </p>
        </div>
        {!readOnly ? <RefreshButton loading={loading} onClick={onRefresh} /> : null}
      </CardContent>
    </Card>
  );
}

function RefreshButton({ loading, onClick }: { loading: boolean; onClick: () => void }) {
  return (
    <button
      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-600 bg-slate-800 px-3.5 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:cursor-wait disabled:opacity-60"
      disabled={loading}
      onClick={onClick}
      type="button"
    >
      {loading ? (
        <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      Làm mới
    </button>
  );
}

function parseStockPressure(summary: string): StockPressure[] {
  const section = summary.split("📦 4 mã siết tồn")[1]?.split("⚠️ Cần theo dõi:")[0];
  if (!section) return [];
  return [...section.matchAll(/🏭\s*([^:\n]+):\s*([\s\S]*?)(?=🏭|$)/g)].flatMap(
    ([, warehouse, rows]) =>
      [
        ...rows.matchAll(
          /•\s*([A-Z0-9]+):\s*cần\s*(-?[\d.]+)\s*\|\s*tồn\s*(-?[\d.]+)\s*\|\s*giữ\s*(-?[\d.]+)\s*\|\s*khả dụng\s*(-?[\d.]+)/gi
        )
      ].map(([, code, demand, stock, reserved, available]) => ({
        warehouse: warehouse.trim(),
        code,
        demand: toNumber(demand),
        stock: toNumber(stock),
        reserved: toNumber(reserved),
        available: toNumber(available)
      }))
  );
}

function groupStockByWarehouse(rows: StockPressure[]) {
  const groups: Array<{ warehouse: string; rows: StockPressure[] }> = [];
  for (const row of rows) {
    let group = groups.find(
      (item) => normalizeWarehouseKey(item.warehouse) === normalizeWarehouseKey(row.warehouse)
    );
    if (!group) {
      group = { warehouse: row.warehouse, rows: [] };
      groups.push(group);
    }
    group.rows.push(row);
  }
  return groups;
}

function parseMissingBranches(summary: string) {
  const section = summary.split("📍 Chi nhánh chưa đặt:")[1]?.split("🚛 Gửi xe ngoài")[0];
  if (!section) return [];
  return [...section.matchAll(/•\s*([^:\n]+):\s*([^\n]+)/g)].map(([, warehouse, branchList]) => ({
    warehouse: warehouse.trim(),
    branches: parseBranchList(branchList)
  }));
}

function parseBranchList(raw: string | undefined): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower === "không có" ||
    lower === "không" ||
    lower.startsWith("không có ") ||
    lower.includes("0 chi nhánh")
  ) {
    return [];
  }
  return trimmed
    .split(",")
    .map((b) => b.trim())
    .filter((b) => b && b.toLowerCase() !== "không có" && b.toLowerCase() !== "không");
}

function parseExternalDeliveries(summary: string) {
  const section = getSection(summary, "Gửi xe ngoài hôm nay", "Đơn ngoài lịch khác");
  if (!section) return [];
  return [
    ...section.matchAll(/•\s*([^:\n]+):\s*([\d.]+)\s*chi nhánh\s*\/\s*([\d.]+)\s*phiếu[^—\n]*(?:—\s*([^\n]+))?/gi)
  ].map(([, warehouse, , orders, branches]) => ({
    warehouse: warehouse.trim(),
    orders: toNumber(orders),
    branches:
      branches?.trim().toLowerCase() === "không có"
        ? []
        : branches
            ?.split(",")
            .map((branch) => branch.trim())
            .filter(Boolean) ?? []
  }));
}

function getSection(summary: string, start: string, end: string) {
  const lowerSummary = summary.toLocaleLowerCase();
  const startIndex = lowerSummary.lastIndexOf(start.toLocaleLowerCase());
  if (startIndex < 0) return "";
  const endIndex = lowerSummary.indexOf(end.toLocaleLowerCase(), startIndex + start.length);
  return summary.slice(startIndex, endIndex < 0 ? summary.length : endIndex);
}

function extractSyncTime(summary: string, fallbackIso: string) {
  const match = summary.match(/đồng bộ lúc\s*(\d{1,2}:\d{2})/i) ?? summary.match(/tính đến\s*(\d{1,2}:\d{2})/i);
  if (match?.[1]) return match[1];
  return new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Bangkok"
  }).format(new Date(fallbackIso));
}

function formatShortDate(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Bangkok"
  }).format(new Date(value));
}

function normalizeWarehouseKey(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleUpperCase("vi-VN");
}
function toNumber(value: string) {
  return Number(value.replaceAll(".", ""));
}
function formatNumber(value: number) {
  return new Intl.NumberFormat("vi-VN").format(value);
}
function formatCurrency(value: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0
  }).format(value);
}
