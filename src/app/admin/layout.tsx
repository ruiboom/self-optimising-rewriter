"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  Wand2,
  MessageCircle,
  FlaskConical,
  Zap,
  ArrowLeft,
  Menu,
  X,
} from "lucide-react";

const navItems = [
  { href: "/admin/usage", label: "Usage", icon: BarChart3 },
  { href: "/admin/prompts", label: "Prompts", icon: Wand2 },
  { href: "/admin/feedback", label: "Feedback", icon: MessageCircle },
  { href: "/admin/tests", label: "Test Suite", icon: FlaskConical },
  { href: "/admin/automation", label: "Automation", icon: Zap },
];

function Sidebar({ pathname, onClose }: { pathname: string; onClose?: () => void }) {
  return (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="px-4 pt-5 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary-500/20 flex items-center justify-center">
            <span className="text-sm font-bold text-primary-300">RW</span>
          </div>
          <div>
            <Link
              href="/"
              className="text-sm font-semibold text-white hover:text-primary-300 transition-colors"
            >
              Rewriter
            </Link>
            <p className="text-[11px] text-slate-500">Admin Dashboard</p>
          </div>
          {onClose && (
            <button
              onClick={onClose}
              className="ml-auto text-slate-400 hover:text-white md:hidden"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Divider */}
      <div className="mx-4 border-t border-slate-800" />

      {/* Nav */}
      <nav className="flex-1 flex flex-col gap-0.5 px-3 py-4">
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? "bg-primary-500/15 text-primary-300 border-l-2 border-primary-400 ml-0 pl-[10px]"
                  : "text-slate-400 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="px-4 pb-4">
        <div className="border-t border-slate-800 pt-3">
          <Link
            href="/"
            className="flex items-center gap-2 text-xs text-slate-500 hover:text-slate-300 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Rewriter
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Check if an automation run is due on page load
  useEffect(() => {
    async function checkSchedule() {
      try {
        const res = await fetch("/api/automation/config");
        const config = await res.json();
        if (
          config.frequency !== "disabled" &&
          config.next_run_at &&
          new Date(config.next_run_at) <= new Date()
        ) {
          fetch("/api/automation/run", { method: "POST" }).catch(() => {});
        }
      } catch {
        // Silently ignore schedule check errors
      }
    }
    checkSchedule();
  }, []);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-56 bg-gradient-to-b from-slate-900 to-slate-950 flex-col shrink-0">
        <Sidebar pathname={pathname} />
      </aside>

      {/* Mobile hamburger */}
      <div className="md:hidden fixed top-0 left-0 right-0 z-40 bg-slate-900 px-4 py-3 flex items-center gap-3">
        <button
          onClick={() => setMobileOpen(true)}
          className="text-white"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="text-sm font-semibold text-white">Rewriter Admin</span>
      </div>

      {/* Mobile drawer overlay */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-fade-in"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="w-64 h-full bg-gradient-to-b from-slate-900 to-slate-950 animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <Sidebar pathname={pathname} onClose={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 p-6 md:p-8 overflow-auto md:mt-0 mt-14">
        {children}
      </main>
    </div>
  );
}
