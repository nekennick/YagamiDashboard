import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { ensureAutoSyncScheduler } from "@/lib/schedule";
import { SidebarProvider } from "@/context/SidebarContext";
import { getCurrentSession } from "@/lib/auth/server";
import { getMemberAllowedTabs } from "@/lib/auth/permissions";
import { getInventoryCountPermissions } from "@/lib/auth/inventory-count";
import { canUserPurchase } from "@/lib/auth/purchase-permissions";
import "./globals.css";

const siteDescription =
  "Hệ thống quản trị vận hành, theo dõi lịch đặt hàng, tồn kho và phân tích dữ liệu kinh doanh Yagami.";

export const metadata: Metadata = {
  metadataBase: new URL("https://dashboard.khoatran.io.vn"),
  title: "Yagami Dashboard",
  description: siteDescription,
  icons: {
    icon: "/yagami-logo.png",
    apple: "/yagami-logo.png"
  },
  openGraph: {
    title: "Yagami Dashboard",
    description: siteDescription,
    url: "https://dashboard.khoatran.io.vn",
    siteName: "Yagami Dashboard",
    locale: "vi_VN",
    type: "website",
    images: [
      {
        url: "/og-yagami.png",
        width: 1200,
        height: 630,
        alt: "Yagami Dashboard - Hệ thống Quản trị & Điều hành"
      }
    ]
  },
  twitter: {
    card: "summary_large_image",
    title: "Yagami Dashboard",
    description: siteDescription,
    images: ["/og-yagami.png"]
  }
};

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  ensureAutoSyncScheduler();
  const [session, allowedTabs] = await Promise.all([
    getCurrentSession(),
    getMemberAllowedTabs()
  ]);
  const inventoryCountEnabled = session
    ? session.role === "ADMIN" || (await getInventoryCountPermissions(session.sub, session.role)).length > 0
    : false;
  const purchaseOrderEnabled = session
    ? session.role === "ADMIN" || (await canUserPurchase(session.sub, session.role))
    : false;

  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
try {
  var theme = localStorage.getItem("theme");
  var prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  if (theme === "dark" || (!theme && prefersDark)) {
    document.documentElement.classList.add("dark");
  }
} catch (_) {}
`
          }}
        />
      </head>
      <body>
        <SidebarProvider>
          <AppShell
            displayName={session?.displayName}
            role={session?.role}
            allowedTabs={allowedTabs}
            inventoryCountEnabled={inventoryCountEnabled}
            purchaseOrderEnabled={purchaseOrderEnabled}
          >
            {children}
          </AppShell>
        </SidebarProvider>
      </body>
    </html>
  );
}
