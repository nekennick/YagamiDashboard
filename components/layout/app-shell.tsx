"use client";

import { useSidebar } from "@/context/SidebarContext";
import AppHeader from "@/layout/AppHeader";
import AppSidebar from "@/layout/AppSidebar";
import Backdrop from "@/layout/Backdrop";
import { TokenExpiryBanner } from "@/components/layout/token-expiry-banner";
import { usePathname } from "next/navigation";

export function AppShell({
  children,
  role,
  displayName,
  allowedTabs,
  inventoryCountEnabled,
  purchaseOrderEnabled
}: {
  children: React.ReactNode;
  role?: "ADMIN" | "MEMBER";
  displayName?: string;
  allowedTabs?: string[];
  inventoryCountEnabled?: boolean;
  purchaseOrderEnabled?: boolean;
}) {
  const { isExpanded, isHovered, isMobileOpen } = useSidebar();
  const pathname = usePathname();

  if (pathname === "/login") return <>{children}</>;

  const isGuest = !role;

  const mainContentMargin = isGuest
    ? "ml-0"
    : isMobileOpen
    ? "ml-0"
    : isExpanded || isHovered
    ? "lg:ml-[290px]"
    : "lg:ml-[90px]";

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 flex flex-col">
      {!isGuest && (
        <>
          <AppSidebar
            displayName={displayName}
            role={role}
            allowedTabs={allowedTabs}
            inventoryCountEnabled={inventoryCountEnabled}
            purchaseOrderEnabled={purchaseOrderEnabled}
          />
          <Backdrop />
        </>
      )}
      <div className={`flex-1 flex flex-col transition-all duration-300 ${mainContentMargin}`}>
        <AppHeader isGuest={isGuest} />
        {!isGuest && <TokenExpiryBanner role={role} />}
        <main className="flex-grow p-3 sm:p-4 md:p-6 lg:p-8 w-full max-w-(--breakpoint-2xl) mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
