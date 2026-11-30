"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dumbbell } from "lucide-react";
import AuthButton from "@/components/AuthButton";

const NAV_ITEMS = [
  { href: "/", label: "Library" },
  { href: "/builder", label: "Routine Builder" },
  { href: "/history", label: "History" },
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
          <span className="text-lg font-bold tracking-tight">RepVault</span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 h-full"
        >
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex h-full items-center text-sm font-medium transition-colors ${
                  active
                    ? "text-[#1C1917]"
                    : "text-[#78716C] hover:text-[#1C1917]"
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#1C1917]" />
                )}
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
