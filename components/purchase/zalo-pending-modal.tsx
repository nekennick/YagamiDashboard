"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  MessageSquare,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  X,
  Search,
  Check,
  Clock,
  User as UserIcon,
  Package,
  ChevronDown,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { canApplyZaloQuantity } from "@/lib/zalo-import-units";
import type { ProductItem } from "./purchase-order-form";

function normalizeVietnamese(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

type ProductComboboxProps = {
  isOpen: boolean;
  onToggle: (open: boolean) => void;
  selectedCode: string;
  onSelect: (code: string) => void;
  candidates?: Array<{
    code: string;
    name: string;
    unit?: string;
    categoryName?: string;
    price?: number;
  }>;
  learnedSuggestion?: ZaloPendingItem["learnedSuggestion"];
  products: ProductItem[];
  productMapByCode: Map<string, ProductItem>;
};

const ProductCombobox: React.FC<ProductComboboxProps> = ({
  isOpen,
  onToggle,
  selectedCode,
  onSelect,
  candidates,
  learnedSuggestion,
  products,
  productMapByCode,
}) => {
  const [searchTerm, setSearchTerm] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const matchedProduct = useMemo(() => {
    return selectedCode ? productMapByCode.get(selectedCode.trim().toUpperCase()) : undefined;
  }, [selectedCode, productMapByCode]);

  const learnedProd = useMemo(() => {
    if (!learnedSuggestion || learnedSuggestion.hasConflict || !learnedSuggestion.code) return undefined;
    return productMapByCode.get(learnedSuggestion.code.trim().toUpperCase());
  }, [learnedSuggestion, productMapByCode]);

  const botCandidates = useMemo(() => {
    if (!candidates) return [];
    if (!learnedProd?.code) return candidates;
    const lCode = learnedProd.code.trim().toUpperCase();
    return candidates.filter((c) => c.code.trim().toUpperCase() !== lCode);
  }, [candidates, learnedProd]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onToggle(false);
        setSearchTerm("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onToggle]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  // Lọc sản phẩm KiotViet khi người dùng gõ từ khóa tìm kiếm
  const searchResults = useMemo(() => {
    if (!searchTerm.trim()) return [];
    const query = normalizeVietnamese(searchTerm);
    return products
      .filter((p) => {
        const text = normalizeVietnamese(`${p.name} ${p.code || ""} ${p.categoryName || ""}`);
        return text.includes(query);
      })
      .slice(0, 25);
  }, [searchTerm, products]);

  const handleSelectCode = (code: string) => {
    onSelect(code);
    onToggle(false);
    setSearchTerm("");
  };

  return (
    <div ref={containerRef} className="relative flex-1">
      {/* Nút Trigger Dropdown */}
      <button
        type="button"
        onClick={() => onToggle(!isOpen)}
        className={`w-full h-8 pl-3 pr-2.5 text-xs font-medium rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500 flex items-center justify-between text-left text-slate-800 dark:text-slate-200 transition shadow-sm ${
          isOpen
            ? "border-blue-500 ring-2 ring-blue-500/20"
            : "border-slate-200 dark:border-slate-800 hover:border-blue-400"
        }`}
      >
        <span className="truncate pr-2">
          {matchedProduct ? (
            <span className="flex items-center gap-1.5 truncate">
              <span className="truncate">
                <strong className="text-blue-600 dark:text-blue-400">[{matchedProduct.code}]</strong>{" "}
                {matchedProduct.name} {matchedProduct.unit ? `(${matchedProduct.unit})` : ""}
              </span>
              {learnedProd && learnedProd.code?.trim().toUpperCase() === matchedProduct.code?.trim().toUpperCase() && (
                <span className="shrink-0 text-[10px] px-1.5 py-0.2 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300 font-semibold border border-indigo-200 dark:border-indigo-800">
                  Theo lựa chọn trước
                </span>
              )}
            </span>
          ) : selectedCode ? (
            `[${selectedCode}]`
          ) : (
            <span className="text-amber-600 dark:text-amber-400 font-medium italic flex items-center gap-1">
              {learnedSuggestion?.hasConflict && <AlertTriangle className="h-3 w-3 text-amber-500 inline shrink-0" />}
              -- Chọn sản phẩm KiotViet --
            </span>
          )}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${
            isOpen ? "rotate-180 text-blue-500" : ""
          }`}
        />
      </button>

      {/* Floating Menu Dropdown */}
      {isOpen && (
        <div className="absolute left-0 top-9.5 z-50 w-full min-w-[320px] max-w-[500px] rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 p-2.5 space-y-2 text-xs">
          {/* Ô Tìm kiếm */}
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Gõ tên hoặc mã sản phẩm để tìm..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  onToggle(false);
                  setSearchTerm("");
                }
              }}
              className="w-full h-8 pl-8 pr-7 text-xs rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Vùng danh sách sản phẩm cuộn */}
          <div className="max-h-60 overflow-y-auto space-y-2 pr-1 divide-y divide-slate-100 dark:divide-slate-800">
            {/* Banner cảnh báo xung đột nếu có */}
            {!searchTerm.trim() && learnedSuggestion?.hasConflict && (
              <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                <span>Có nhiều lựa chọn trước đó khác nhau cho món này. Vui lòng chọn lại.</span>
              </div>
            )}

            {/* 1. Nhóm Theo lựa chọn trước (Chỉ hiển thị khi chưa gõ tìm kiếm) */}
            {!searchTerm.trim() && learnedProd && (
              <div className="pt-1 first:pt-0">
                <div className="px-2 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-400 flex items-center gap-1.5 uppercase tracking-wider">
                  <Sparkles className="h-3 w-3 text-indigo-500" />
                  <span>Theo lựa chọn trước ({learnedSuggestion?.confirmationCount} tin xác nhận)</span>
                </div>
                <div className="space-y-1 mt-1">
                  <div
                    onClick={() => handleSelectCode(learnedProd.code || "")}
                    className={`flex items-center justify-between p-2 rounded-xl cursor-pointer transition ${
                      selectedCode.trim().toUpperCase() === (learnedProd.code || "").trim().toUpperCase()
                        ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold border border-indigo-200 dark:border-indigo-900"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="font-bold text-indigo-600 dark:text-indigo-400">[{learnedProd.code}]</span>
                        <span className="truncate">{learnedProd.name}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300 font-medium">
                          Theo lựa chọn trước
                        </span>
                        {learnedProd.unit && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                            {learnedProd.unit}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                        {learnedProd.categoryName ? `Nhóm: ${learnedProd.categoryName} · ` : ""}
                        Đơn giá: {Number(learnedProd.basePrice || 0).toLocaleString("vi-VN")} đ
                      </div>
                    </div>
                    {selectedCode.trim().toUpperCase() === (learnedProd.code || "").trim().toUpperCase() && (
                      <Check className="h-4 w-4 text-indigo-600 shrink-0 ml-1" />
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 2. Nhóm Gợi ý phù hợp từ Bot (Chỉ hiển thị khi chưa gõ tìm kiếm) */}
            {!searchTerm.trim() && botCandidates && botCandidates.length > 0 && (
              <div className="pt-1 first:pt-0">
                <div className="px-2 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5 uppercase tracking-wider">
                  <Sparkles className="h-3 w-3 text-amber-500" />
                  <span>Gợi ý phù hợp từ Bot ({botCandidates.length})</span>
                </div>
                <div className="space-y-1 mt-1">
                  {botCandidates.map((c) => {
                    const isSelected = selectedCode.trim().toUpperCase() === c.code.trim().toUpperCase();
                    return (
                      <div
                        key={c.code}
                        onClick={() => handleSelectCode(c.code)}
                        className={`flex items-center justify-between p-2 rounded-xl cursor-pointer transition ${
                          isSelected
                            ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-900"
                            : "hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="flex items-center gap-1.5 truncate">
                            <span className="font-bold text-blue-600 dark:text-blue-400">[{c.code}]</span>
                            <span className="truncate">{c.name}</span>
                            {c.unit && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                                {c.unit}
                              </span>
                            )}
                          </div>
                          {c.categoryName && (
                            <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                              Nhóm: {c.categoryName}
                            </div>
                          )}
                        </div>
                        {isSelected && <Check className="h-4 w-4 text-blue-600 shrink-0 ml-1" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. Nhóm Tìm kiếm từ toàn bộ danh mục KiotViet */}
            <div className={!searchTerm.trim() ? "pt-2" : "pt-0"}>
              {!searchTerm.trim() ? (
                <div className="py-2.5 px-3 text-center text-[11px] text-slate-400 italic">
                  💡 Gõ tên hoặc mã sản phẩm vào ô trên để tìm trong danh mục KiotViet...
                </div>
              ) : searchResults.length === 0 ? (
                <div className="py-4 px-3 text-center text-xs text-slate-400">
                  Không tìm thấy sản phẩm nào khớp với &quot;<strong className="text-slate-600 dark:text-slate-200">{searchTerm}</strong>&quot;
                </div>
              ) : (
                <div>
                  <div className="px-2 py-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
                    <Package className="h-3 w-3 text-blue-500" />
                    <span>Kết quả tìm kiếm ({searchResults.length})</span>
                  </div>
                  <div className="space-y-1 mt-1">
                    {searchResults.map((p) => {
                      const isSelected = selectedCode.trim().toUpperCase() === (p.code || "").trim().toUpperCase();
                      return (
                        <div
                          key={p.id}
                          onClick={() => handleSelectCode(p.code || "")}
                          className={`flex items-center justify-between p-2 rounded-xl cursor-pointer transition ${
                            isSelected
                              ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-900"
                              : "hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="font-bold text-blue-600 dark:text-blue-400">[{p.code}]</span>
                              <span className="truncate">{p.name}</span>
                              {p.unit && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                                  {p.unit}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                              {p.categoryName ? `Nhóm: ${p.categoryName} · ` : ""}
                              Đơn giá: {Number(p.basePrice || 0).toLocaleString("vi-VN")} đ
                            </div>
                          </div>
                          {isSelected && <Check className="h-4 w-4 text-blue-600 shrink-0 ml-1" />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export type ZaloPendingItem = {
  id: number;
  senderName: string;
  senderId: string;
  threadId: string;
  rawMessage?: string;
  rawItemName: string;
  quantity: number;
  unit: string;
  status: "READY" | "AMBIGUOUS" | "UNMATCHED";
  matchedCode: string;
  matchedName: string;
  candidates?: Array<{
    code: string;
    name: string;
    unit?: string;
    categoryName?: string;
  }>;
  receivedDate: string;
  receivedTime: string;
  createdAt: string;
  learnedSuggestion?: {
    productId: number;
    code: string;
    name: string;
    unit?: string;
    categoryName?: string;
    price?: number;
    confirmationCount: number;
    status: "AUTO_FILL" | "SUGGESTION" | "CONFLICT";
    hasConflict?: boolean;
  } | null;
};

function computeDefaultSelection(item: ZaloPendingItem, products: Map<string, ProductItem>): string {
  if (item.learnedSuggestion?.hasConflict) return "";
  const learned = item.learnedSuggestion;
  const codes = [learned?.status === "AUTO_FILL" ? learned.code : "", item.status === "READY" ? item.matchedCode : ""];
  for (const code of codes) {
    const product = products.get(code.trim().toUpperCase());
    if (product && canApplyZaloQuantity(item.unit, product.unit)) return code;
  }
  return "";
}

type Props = {
  isOpen: boolean;
  onClose: () => void;
  products: ProductItem[];
  onApply: (approvedItems: Array<{
    id: number;
    productId: number;
    productCode: string;
    productName: string;
    unit: string;
    quantity: number;
    price: number;
    amount: number;
    senderName: string;
    isUserSelected?: boolean;
  }>) => Promise<void>;
};

export const ZaloPendingModal: React.FC<Props> = ({
  isOpen,
  onClose,
  products,
  onApply
}) => {
  const [items, setItems] = useState<ZaloPendingItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [itemSelections, setItemSelections] = useState<Record<number, string>>({}); // itemId -> productCode
  const [userSelectedIds, setUserSelectedIds] = useState<Set<number>>(new Set());
  const userSelectedIdsRef = useRef<Set<number>>(new Set());
  userSelectedIdsRef.current = userSelectedIds;
  const [openComboboxItemId, setOpenComboboxItemId] = useState<number | null>(null);
  const [searchFilter, setSearchFilter] = useState("");
  const [isApplying, setIsApplying] = useState(false);
  const [dismissingId, setDismissingId] = useState<number | null>(null);
  const [markingImportedId, setMarkingImportedId] = useState<number | null>(null);
  const [isBatchUpdating, setIsBatchUpdating] = useState(false);
  const fetchVersion = useRef(0);

  const handleMarkAlreadyImported = async (itemId: number, rawName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (
      !window.confirm(
        `Xác nhận mặt hàng "${rawName}" đã được nhập tay thủ công?\n(Món này sẽ được đánh dấu "Đã nhập" và loại khỏi danh sách chờ duyệt)`
      )
    ) {
      return;
    }
    setMarkingImportedId(itemId);
    fetchVersion.current++;
    try {
      const res = await fetch("/api/purchase-orders/zalo-pending", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: itemId, action: "ALREADY_IMPORTED" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Không thể cập nhật trạng thái");
      }
      setItems((prev) => prev.filter((i) => i.id !== itemId));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Đã xảy ra lỗi khi đánh dấu đã nhập");
    } finally {
      setMarkingImportedId(null);
    }
  };

  const handleBatchMarkAlreadyImported = async () => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    if (
      !window.confirm(
        `Xác nhận đánh dấu ${count} mặt hàng đã chọn là ĐÃ NHẬP tay thủ công?\n(Các mặt hàng này sẽ được loại khỏi danh sách chờ duyệt)`
      )
    ) {
      return;
    }
    setIsBatchUpdating(true);
    fetchVersion.current++;
    try {
      const ids = Array.from(selectedIds);
      const res = await fetch("/api/purchase-orders/zalo-pending", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, action: "ALREADY_IMPORTED" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Không thể cập nhật trạng thái");
      }
      setItems((prev) => prev.filter((i) => !selectedIds.has(i.id)));
      setSelectedIds(new Set());
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Đã xảy ra lỗi khi cập nhật");
    } finally {
      setIsBatchUpdating(false);
    }
  };

  const handleDismissItem = async (itemId: number, rawName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (
      !window.confirm(
        `Bạn có chắc muốn bỏ qua mặt hàng "${rawName}"?\n(Mặt hàng này sẽ bị loại bỏ hoàn toàn khỏi danh sách chờ duyệt)`
      )
    ) {
      return;
    }
    setDismissingId(itemId);
    fetchVersion.current++;
    try {
      const res = await fetch(`/api/purchase-orders/zalo-pending?id=${itemId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Không thể bỏ qua mặt hàng");
      }
      setItems((prev) => prev.filter((i) => i.id !== itemId));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Đã xảy ra lỗi khi bỏ qua mặt hàng");
    } finally {
      setDismissingId(null);
    }
  };

  // Map product theo code để tra cứu nhanh
  const productMapByCode = useMemo(() => {
    const map = new Map<string, ProductItem>();
    products.forEach((p) => {
      if (p.code) map.set(p.code.trim().toUpperCase(), p);
    });
    return map;
  }, [products]);

  const fetchPendingItems = useCallback(async (preserveSelections = false) => {
    const version = ++fetchVersion.current;
    if (!preserveSelections) { setLoading(true); setError(null); }
    try {
      const res = await fetch("/api/purchase-orders/zalo-pending", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Không thể tải danh sách hàng Zalo");
      }
      const fetchedItems: ZaloPendingItem[] = data.items || [];
      if (version !== fetchVersion.current) return;
      setItems(fetchedItems);

      // Mặc định chọn tất cả
      const allIds = new Set<number>(fetchedItems.map((i) => i.id));
      setSelectedIds((previous) => preserveSelections
        ? new Set([...previous].filter((id) => allIds.has(id))) : allIds);

      if (preserveSelections) {
        // Polling giữ lựa chọn chủ động và loại bỏ lựa chọn của dòng đã biến mất
        setUserSelectedIds((prev) => {
          const next = new Set([...prev].filter((id) => allIds.has(id)));
          userSelectedIdsRef.current = next;
          return next;
        });
      } else {
        setUserSelectedIds(new Set());
        userSelectedIdsRef.current = new Set();
      }

      setItemSelections((previous) => {
        const nextSelections: Record<number, string> = {};
        const activeUserIds = userSelectedIdsRef.current;
        fetchedItems.forEach((i) => {
          if (preserveSelections && activeUserIds.has(i.id) && previous[i.id] !== undefined) {
            // Giữ lựa chọn chủ động của user
            nextSelections[i.id] = previous[i.id];
          } else {
            // Polling chỉ cập nhật mặc định của dòng chưa được chọn chủ động
            nextSelections[i.id] = computeDefaultSelection(i, productMapByCode);
          }
        });
        return nextSelections;
      });
    } catch (err: unknown) {
      if (version === fetchVersion.current) setError(err instanceof Error ? err.message : "Đã xảy ra lỗi khi tải danh sách");
    } finally {
      if (version === fetchVersion.current) setLoading(false);
    }
  }, [productMapByCode]);

  useEffect(() => {
    if (isOpen) {
      fetchPendingItems();
    }
  }, [isOpen, fetchPendingItems]);

  useEffect(() => {
    if (!isOpen || isApplying || isBatchUpdating || markingImportedId !== null || dismissingId !== null) return;
    const timer = setInterval(() => { void fetchPendingItems(true); }, 5_000);
    return () => clearInterval(timer);
  }, [isOpen, isApplying, isBatchUpdating, markingImportedId, dismissingId, fetchPendingItems]);

  const toggleSelectAll = () => {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  const toggleSelectItem = (id: number) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  const handleSelectProduct = (itemId: number, code: string) => {
    setItemSelections((prev) => ({ ...prev, [itemId]: code }));
    setUserSelectedIds((prev) => {
      const next = new Set(prev);
      next.add(itemId);
      userSelectedIdsRef.current = next;
      return next;
    });
  };

  const handleConfirm = async () => {
    if (selectedIds.size === 0) return;
    setIsApplying(true);
    fetchVersion.current++;
    try {
      const approvedItemsToApply = [];
      for (const item of items) {
        if (!selectedIds.has(item.id)) continue;
        const chosenCode = (itemSelections[item.id] || "").trim().toUpperCase();
        if (!chosenCode) {
          throw new Error(`Mặt hàng "${item.rawItemName}" chưa được chọn sản phẩm KiotViet hợp lệ. Vui lòng chọn sản phẩm.`);
        }
        const matchedProd = productMapByCode.get(chosenCode);

        if (!matchedProd) {
          throw new Error(`Mặt hàng "${item.rawItemName}" có mã "${chosenCode}" không tồn tại trong danh mục.`);
        }

        if (!canApplyZaloQuantity(item.unit, matchedProd.unit)) {
          throw new Error("Đơn vị báo nhận của " + item.rawItemName + " là " + item.unit
            + ", mã " + matchedProd.code + " dùng " + (matchedProd.unit || "đơn vị chưa rõ") + ". Vui lòng chọn mã cùng đơn vị hoặc xác nhận quy đổi khi nhập thủ công.");
        }
        const price = Number(matchedProd.basePrice || 0);
        const qty = Number(item.quantity);
        approvedItemsToApply.push({
          id: item.id,
          productId: matchedProd.id,
          productCode: matchedProd.code || "",
          productName: matchedProd.name,
          unit: matchedProd.unit || item.unit || "Cái",
          quantity: qty,
          price: price,
          amount: price * qty,
          senderName: item.senderName,
          isUserSelected: userSelectedIds.has(item.id),
        });
      }

      await onApply(approvedItemsToApply);
      onClose();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Đã xảy ra lỗi khi duyệt hàng");
    } finally {
      setIsApplying(false);
    }
  };

  if (!isOpen) return null;

  const filteredItems = items.filter((i) => {
    if (!searchFilter.trim()) return true;
    const q = searchFilter.toLowerCase();
    return (
      i.rawItemName.toLowerCase().includes(q) ||
      i.senderName.toLowerCase().includes(q) ||
      (i.matchedName && i.matchedName.toLowerCase().includes(q))
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col rounded-3xl bg-white shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-100 text-blue-700 dark:bg-blue-950/80 dark:text-blue-400">
              <MessageSquare className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Duyệt hàng nhập từ Zalo
                </h3>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                  {items.length} mặt hàng chờ duyệt
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bot CSKH ghi nhận tự động từ nhóm Zalo kho. Chọn sản phẩm KiotViet tương ứng để đưa vào phiếu nhập.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => { void fetchPendingItems(); }}
              disabled={loading}
              className="h-8 px-2.5 text-xs font-medium rounded-xl gap-1.5"
              title="Làm mới danh sách"
            >
              <RotateCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-blue-600" : "text-slate-500"}`} />
              <span>Quét lại</span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Toolbar & Search */}
        <div className="flex items-center justify-between gap-4 px-6 py-3 border-b border-slate-100 dark:border-slate-800/60 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2 flex-wrap">
            <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={items.length > 0 && selectedIds.size === items.length}
                onChange={toggleSelectAll}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Chọn tất cả ({items.length})</span>
            </label>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Đã chọn: <strong className="text-blue-600 dark:text-blue-400">{selectedIds.size}</strong>
            </span>

            {selectedIds.size > 0 && (
              <div className="flex items-center gap-1.5 ml-2">
                <button
                  type="button"
                  onClick={handleBatchMarkAlreadyImported}
                  disabled={isBatchUpdating}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition shadow-sm"
                  title="Đánh dấu các món đang chọn là đã nhập tay thủ công"
                >
                  {isBatchUpdating ? (
                    <RotateCw className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span>Đã nhập ({selectedIds.size})</span>
                </button>
              </div>
            )}
          </div>

          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Tìm theo tên món, người gửi..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="w-full h-8 pl-8 pr-3 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 max-h-[55vh] space-y-3">
          {error && (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 dark:bg-red-950/20 dark:border-red-900/50 flex items-center gap-3 text-red-700 dark:text-red-400 text-xs">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center text-slate-400 space-y-2">
              <RotateCw className="h-8 w-8 animate-spin mx-auto text-blue-500" />
              <p className="text-xs font-medium">Đang tải danh sách hàng từ Zalo...</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-16 text-center text-slate-400 space-y-2">
              <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Tuyệt vời! Không còn món nào chờ duyệt
              </p>
              <p className="text-xs text-slate-400">
                Toàn bộ tin nhắn báo nhận hàng từ Zalo đều đã được đưa vào phiếu nhập.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredItems.map((item) => {
                const isSelected = selectedIds.has(item.id);
                const isComboboxOpen = openComboboxItemId === item.id;
                const currentChosenCode = itemSelections[item.id] || item.matchedCode || "";
                const matchedProduct = productMapByCode.get(currentChosenCode.trim().toUpperCase());

                return (
                  <div
                    key={item.id}
                    className={`p-4 rounded-2xl border transition-all ${
                      isComboboxOpen ? "relative z-30 ring-2 ring-blue-400/30 shadow-md" : "relative z-0"
                    } ${
                      isSelected
                        ? "border-blue-300 bg-blue-50/20 dark:border-blue-900/60 dark:bg-blue-950/10 shadow-sm"
                        : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 opacity-60"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {/* Checkbox */}
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectItem(item.id)}
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />

                      {/* Thông tin món báo */}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">
                            {item.rawItemName}
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-black bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                            {Number(item.quantity).toLocaleString("vi-VN")} {item.unit}
                          </span>

                          {item.status === "UNMATCHED" && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                              <AlertTriangle className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                              Chưa khớp danh mục - Cần chọn thủ công
                            </span>
                          )}

                          <div className="flex items-center gap-2 ml-auto">
                            <span className="text-[11px] text-slate-400 flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {item.receivedTime && item.receivedDate
                                ? `${item.receivedTime} ${item.receivedDate}`
                                : item.createdAt
                                ? new Date(item.createdAt).toLocaleString("vi-VN", {
                                    hour12: false,
                                    year: "numeric",
                                    month: "2-digit",
                                    day: "2-digit",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                    second: "2-digit",
                                  })
                                : ""}
                            </span>

                            <button
                              type="button"
                              onClick={(e) => handleMarkAlreadyImported(item.id, item.rawItemName, e)}
                              disabled={markingImportedId === item.id || dismissingId === item.id}
                              title="Đánh dấu món này đã được nhập tay thủ công vào KiotViet"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50/80 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 hover:border-emerald-300 dark:hover:border-emerald-700 transition"
                            >
                              {markingImportedId === item.id ? (
                                <RotateCw className="h-3 w-3 animate-spin text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                              )}
                              <span>Đã nhập</span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => handleDismissItem(item.id, item.rawItemName, e)}
                              disabled={dismissingId === item.id || markingImportedId === item.id}
                              title="Bỏ qua món này (loại bỏ hoàn toàn khỏi danh sách)"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 border border-slate-200 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-800 transition"
                            >
                              {dismissingId === item.id ? (
                                <RotateCw className="h-3 w-3 animate-spin text-rose-500" />
                              ) : (
                                <Trash2 className="h-3 w-3 text-rose-500" />
                              )}
                              <span>Bỏ qua</span>
                            </button>
                          </div>
                        </div>

                        {item.rawMessage && item.rawMessage.trim() !== item.rawItemName.trim() && (
                          <p className="text-[11px] italic text-slate-400 dark:text-slate-500 mb-1">
                            Tin Zalo gốc: &quot;{item.rawMessage}&quot;
                          </p>
                        )}

                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mb-2.5">
                          <UserIcon className="h-3 w-3 text-slate-400" />
                          <span>Người báo: <strong className="text-slate-700 dark:text-slate-300">{item.senderName}</strong></span>
                        </div>

                        {/* Chọn Sản phẩm KiotViet */}
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 shrink-0 flex items-center gap-1">
                            <Package className="h-3.5 w-3.5 text-blue-500" />
                            Sản phẩm KiotViet:
                          </span>

                          <ProductCombobox
                            isOpen={isComboboxOpen}
                            onToggle={(open) => setOpenComboboxItemId(open ? item.id : null)}
                            selectedCode={currentChosenCode}
                            onSelect={(code) => handleSelectProduct(item.id, code)}
                            candidates={item.candidates}
                            learnedSuggestion={item.learnedSuggestion}
                            products={products}
                            productMapByCode={productMapByCode}
                          />

                          {matchedProduct && (
                            <span className="shrink-0 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                              Đơn giá: {Number(matchedProduct.basePrice || 0).toLocaleString("vi-VN")} đ
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 px-6 py-4 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {selectedIds.size > 0 ? (
              <span>
                Sẵn sàng đưa <strong className="text-blue-600 dark:text-blue-400 font-bold">{selectedIds.size}</strong> mặt hàng vào phiếu nhập
              </span>
            ) : (
              <span>Vui lòng tích chọn ít nhất 1 mặt hàng</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isApplying}
              className="h-9 px-4 text-xs font-semibold"
            >
              Hủy bỏ
            </Button>
            <Button
              type="button"
              onClick={handleConfirm}
              disabled={selectedIds.size === 0 || isApplying}
              className="h-9 px-5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-md flex items-center gap-2"
            >
              {isApplying ? (
                <>
                  <RotateCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang đưa vào phiếu...</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  <span>Đưa vào phiếu nhập ({selectedIds.size})</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
