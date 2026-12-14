"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/login/actions";
import NotificationBell from "@/components/NotificationBell";
import InstallAppButton from "@/components/InstallAppButton";

const ICONS = {
  dashboard: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5L12 3l9 7.5M5 9.5V20a1 1 0 001 1h4.5v-5.5a1.5 1.5 0 013 0V21H18a1 1 0 001-1V9.5" />
    </svg>
  ),
  bookings: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />
    </svg>
  ),
  payments: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" />
    </svg>
  ),
  priorLoans: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  ),
  commissions: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  reports: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
    </svg>
  ),
  employees: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  ),
  offices: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21" />
    </svg>
  ),
  airlines: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
    </svg>
  ),
  audit: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  settings: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  ),
  profile: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
    </svg>
  ),
  menu: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
    </svg>
  ),
  logout: (
    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
    </svg>
  ),
};

const NAV_SECTIONS = [
  {
    title: "Overview",
    items: [
      {
        name: "Dashboard",
        shortName: "Home",
        href: "/",
        icon: ICONS.dashboard,
        roles: ["ADMIN", "AGENT", "CASHIER", "VIEWER", "BOOKKEEPER", "MANAGER"],
      },
    ],
  },
  {
    title: "Operations",
    items: [
      {
        name: "Bookings & Loans",
        shortName: "Bookings",
        href: "/bookings",
        icon: ICONS.bookings,
        roles: ["AGENT", "ADMIN"],
      },
      {
        name: "Payments & OR",
        shortName: "Payments",
        href: "/payments",
        icon: ICONS.payments,
        roles: ["CASHIER"],
      },
      {
        name: "Prior Loans (2026 & Below)",
        shortName: "Prior Loans",
        href: "/bookkeeper",
        icon: ICONS.priorLoans,
        roles: ["BOOKKEEPER", "ADMIN", "MANAGER"],
      },
      {
        name: "Commissions",
        shortName: "Commissions",
        href: "/commissions",
        icon: ICONS.commissions,
        roles: ["ADMIN", "CASHIER", "AGENT"],
      },
      {
        name: "Financial Reports",
        shortName: "Reports",
        href: "/reports",
        icon: ICONS.reports,
        roles: ["ADMIN", "BOOKKEEPER", "CASHIER", "AGENT", "MANAGER"],
      },
    ],
  },
  {
    title: "Administration",
    items: [
      {
        name: "Members & Loaners",
        shortName: "Members",
        href: "/employees",
        icon: ICONS.employees,
        roles: ["ADMIN", "BOOKKEEPER"],
      },
      {
        name: "Offices & Units",
        shortName: "Offices",
        href: "/offices",
        icon: ICONS.offices,
        roles: ["ADMIN"],
      },
      {
        name: "Airlines",
        shortName: "Airlines",
        href: "/airlines",
        icon: ICONS.airlines,
        roles: ["ADMIN"],
      },
      {
        name: "Audit Trail",
        shortName: "Audit",
        href: "/audit",
        icon: ICONS.audit,
        roles: ["ADMIN"],
      },
      {
        name: "System Settings",
        shortName: "Settings",
        href: "/settings",
        icon: ICONS.settings,
        roles: ["ADMIN"],
      },
    ],
  },
  {
    title: "Account",
    items: [
      {
        name: "My Profile",
        shortName: "Profile",
        href: "/profile",
        icon: ICONS.profile,
        roles: ["ADMIN", "AGENT", "CASHIER", "BOOKKEEPER", "MANAGER"],
      },
    ],
  },
];

const ROUTE_TITLES = {
  "": "Dashboard",
  bookings: "Bookings & Loans",
  payments: "Payments & OR",
  bookkeeper: "Prior Loans (2026 & Below)",
  commissions: "Commissions",
  reports: "Financial Reports",
  employees: "Members & Loaners",
  offices: "Offices & Units",
  airlines: "Airlines",
  audit: "Audit Trail",
  settings: "System Settings",
  profile: "My Profile",
};

function getRoleLabel(role) {
  switch (role) {
    case "ADMIN":
      return "Administrator";
    case "AGENT":
      return "Booking Agent";
    case "CASHIER":
      return "Cashier";
    case "BOOKKEEPER":
      return "Bookkeeper";
    case "MANAGER":
      return "Manager";
    case "VIEWER":
      return "Member";
    default:
      return role || "User";
  }
}

function getRolePillStyle(role) {
  switch (role) {
    case "ADMIN":
      return "bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/25";
    case "AGENT":
      return "bg-violet-500/15 text-violet-300 ring-1 ring-violet-400/25";
    case "CASHIER":
      return "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25";
    case "BOOKKEEPER":
      return "bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/25";
    case "MANAGER":
      return "bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-400/25";
    default:
      return "bg-slate-500/20 text-slate-200 ring-1 ring-slate-400/25";
  }
}

function SidebarContent({ sections, pathname, user, onNavigate, onCloseMobile }) {
  const isStaff = user?.role && user.role !== "VIEWER";

  return (
    <div className="flex flex-col h-full bg-[#0B162C] text-slate-200 select-none">
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.08] shrink-0">
        <Link
          href="/"
          onClick={onNavigate}
          className="flex items-center gap-3 min-w-0 group"
        >
          <div
            className="h-9 w-9 rounded-xl bg-white/[0.08] ring-1 ring-white/15 flex items-center justify-center shrink-0 bg-cover bg-center bg-no-repeat overflow-hidden"
            style={{ backgroundImage: "var(--system-logo-url)" }}
          >
            <svg
              className="h-5 w-5 text-sky-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              style={{ display: "var(--system-logo-display)" }}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
            </svg>
          </div>
          <div className="min-w-0">
            <span className="block text-sm font-bold tracking-wide text-white leading-tight truncate">
              PADEMCO
            </span>
            <span className="block text-[10px] font-medium text-slate-400 tracking-wider uppercase truncate mt-0.5">
              DENR Coop System
            </span>
          </div>
        </Link>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="h-8 w-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {sections.map((section) => (
          <div key={section.title} className="space-y-1">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400/75">
              {section.title}
            </p>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={`relative group flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] transition-all cursor-pointer ${
                      active
                        ? "bg-white/[0.11] text-white font-semibold shadow-2xs"
                        : "text-slate-300 font-medium hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    {active && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-sky-400" />
                    )}
                    <span
                      className={`shrink-0 transition-colors ${
                        active
                          ? "text-sky-400"
                          : "text-slate-400 group-hover:text-slate-200"
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="truncate">{item.name}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Install App Shortcut (auto-hides once opened as installed app) */}
      <InstallAppButton variant="sidebar" />

      {/* Account Footer */}
      <div className="shrink-0 p-3.5 border-t border-white/[0.08] bg-slate-950/35">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-full bg-sky-500/15 ring-1 ring-sky-400/30 flex items-center justify-center font-bold text-xs text-sky-300 shrink-0">
            {(user?.name || "U").charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            {isStaff ? (
              <Link
                href="/profile"
                onClick={onNavigate}
                className="text-xs font-semibold text-white hover:text-sky-300 transition-colors truncate block leading-tight"
              >
                {user?.name}
              </Link>
            ) : (
              <span className="text-xs font-semibold text-white truncate block leading-tight">
                {user?.name}
              </span>
            )}
            <span
              className={`mt-1 inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-md ${getRolePillStyle(
                user?.role
              )}`}
            >
              {getRoleLabel(user?.role)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => logoutAction()}
            className="h-8 w-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Sign Out"
            aria-label="Sign Out"
          >
            {ICONS.logout}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AppLayout({ children, user }) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [currentDateTime, setCurrentDateTime] = useState("");

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentDateTime(
        now.toLocaleDateString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        }) +
          " • " +
          now.toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
          })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 15000);
    return () => clearInterval(interval);
  }, []);

  const visibleSections = NAV_SECTIONS.map((sec) => ({
    ...sec,
    items: sec.items.filter((item) => item.roles.includes(user?.role)),
  })).filter((sec) => sec.items.length > 0);

  const flatItems = visibleSections.flatMap((s) => s.items);
  const isStaff = user?.role && user.role !== "VIEWER";
  const mobileBottomItems = isStaff ? flatItems.slice(0, 3) : [];

  const firstSegment = pathname.split("/").filter(Boolean)[0] || "";
  const pageTitle = ROUTE_TITLES[firstSegment] || (firstSegment.charAt(0).toUpperCase() + firstSegment.slice(1));

  return (
    <div className="min-h-screen flex bg-slate-50 overflow-x-hidden">
      {/* 1. Desktop Fixed Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-800/80 shadow-xl z-20">
        <SidebarContent
          sections={visibleSections}
          pathname={pathname}
          user={user}
          onNavigate={() => {}}
        />
      </aside>

      {/* 2. Mobile & Tablet Top Bar + Slide-Over Drawer */}
      <div className="no-print lg:hidden">
        <header className="fixed top-0 inset-x-0 h-14 bg-[#0B162C] text-white border-b border-white/10 px-3.5 flex items-center justify-between z-30 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="h-9 w-9 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {ICONS.menu}
            </button>
            <div className="min-w-0">
              <span className="block text-xs font-bold tracking-wide text-white leading-none truncate">
                PADEMCO
              </span>
              <span className="block text-[10px] font-medium text-slate-400 truncate mt-0.5">
                {pageTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <NotificationBell />
          </div>
        </header>

        {/* Slide-Over Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 w-[280px] max-w-[85vw] h-full shadow-2xl animate-fadeIn">
              <SidebarContent
                sections={visibleSections}
                pathname={pathname}
                user={user}
                onNavigate={() => setMobileMenuOpen(false)}
                onCloseMobile={() => setMobileMenuOpen(false)}
              />
            </div>
          </div>
        )}
      </div>

      {/* 3. Main Content Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 w-full overflow-x-hidden">
        {/* Desktop Sticky Header */}
        <header className="no-print hidden lg:flex items-center justify-between bg-white border-b border-slate-200/90 px-8 h-16 sticky top-0 z-10">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="text-slate-400 font-medium">PADEMCO</span>
            <span className="text-slate-300">/</span>
            <span className="text-slate-900 font-semibold truncate">{pageTitle}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <NotificationBell />
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-600">
              <span className="font-mono">{currentDateTime || "Loading..."}</span>
            </div>
          </div>
        </header>

        {/* Version 1 Prototype Ribbon for Loaners (VIEWER) */}
        {user?.role === "VIEWER" && (
          <div className="no-print bg-slate-100/95 border-b border-slate-200/80 px-3.5 sm:px-6 lg:px-8 py-2 mt-14 lg:mt-0">
            <div className="max-w-5xl mx-auto text-[11px] font-medium text-slate-600 flex items-start sm:items-center gap-2 leading-snug">
              <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-800 text-white text-[9px] font-bold uppercase tracking-wider shrink-0 mt-0.5 sm:mt-0">
                Version 1 Prototype
              </span>
              <span>
                Launched this <strong className="text-slate-800">December 2026</strong> for system testing and bug checking ahead of the official <strong className="text-slate-800">January 2027</strong> stable deployment.
              </span>
            </div>
          </div>
        )}

        {/* Main Workspace */}
        <main
          className={`flex-1 px-3.5 py-4 sm:p-6 lg:p-8 ${
            user?.role === "VIEWER" ? "mt-0 pb-10" : "mt-14 lg:mt-0 pb-24 lg:pb-12"
          }`}
        >
          {children}
        </main>
      </div>

      {/* 4. Mobile & Tablet Quick Bottom Bar (Staff Roles Only) */}
      {isStaff && mobileBottomItems.length > 0 && (
        <nav
          aria-label="Mobile quick navigation"
          className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
        >
          <div className="grid grid-cols-4 h-16">
            {mobileBottomItems.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-col items-center justify-center gap-1 px-1 transition-colors ${
                    active ? "text-primary font-semibold" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <span className={active ? "text-primary" : "text-slate-400"}>{item.icon}</span>
                  <span className="text-[10px] leading-none truncate max-w-full">
                    {item.shortName}
                  </span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex flex-col items-center justify-center gap-1 px-1 text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <span className="text-slate-400">{ICONS.menu}</span>
              <span className="text-[10px] leading-none">Menu</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
