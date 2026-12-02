"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dumbbell, SlidersHorizontal, History, Sparkles } from "lucide-react";
import AuthButton from "@/components/AuthButton";

const NAV_ITEMS = [
  { href: "/", label: "Library", icon: null },
  { href: "/builder", label: "Routine Builder", icon: SlidersHorizontal },
  { href: "/history", label: "History", icon: History },
  { href: "/coach", label: "Coach", icon: Sparkles },
];

export default function TopNav() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200/90 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-[#1C1917] active:scale-[0.98] transition-transform"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1C1917] text-white shadow-xs">
            <Dumbbell className="h-4 w-4" />
          </span>
          <span className="text-lg font-bold tracking-tight lowercase">
            repvault.
          </span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-2"
        >
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname.startsWith(href);

            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                  active
                    ? "border border-stone-200/90 bg-stone-100/90 text-[#1C1917]"
                    : "border border-transparent text-[#78716C] hover:text-[#1C1917]"
                }`}
              >
                {Icon && <Icon className="h-3.5 w-3.5" />}
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center">
          <AuthButton />
        </div>
      </div>
    </header>
  );
}
