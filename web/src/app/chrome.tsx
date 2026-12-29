"use client";

// Decides whether to show the app chrome (sidebar + top bar). Authentication
// pages are standalone full-screen views; all other routes use the workspace.
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import Sidebar from "./sidebar";
import TopBar from "./topbar";

export default function Chrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  if (
    pathname === "/login" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password"
  ) {
    return <>{children}</>;
  }

  // The dashboard is a full-bleed, self-titled view (its own date + greeting
  // header), so it skips the breadcrumb top bar that the other routes show.
  const showTopBar = pathname !== "/overview";

  return (
    <>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        {showTopBar && (
          <Suspense fallback={<div>Loading...</div>}>
            <TopBar />
          </Suspense>
        )}
        {children}
      </div>
    </>
  );
}
