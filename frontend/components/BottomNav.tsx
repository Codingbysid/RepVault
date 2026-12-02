"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dumbbell, Wrench, History, Sparkles } from "lucide-react";

const MOBILE_ITEMS = [
  { href: "/", label: "Library", icon: Dumbbell },
  { href: "/builder", label: "Builder", icon: Wrench },
  { href: "/history", label: "History", icon: History },
  { href: "/coach", label: "Coach", icon: Sparkles },
];

export default function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 inset-x-0 z-40 md:hidden border-t border-stone-200 bg-white/95 backdrop-blur-sm pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-md grid-cols-4 h-16">
        {MOBILE_ITEMS.map(({ href, label, icon: Icon }) => {
          const active =
            href === "/" ? pathname === "/" : pathname.startsWith(href);

          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-transform active:scale-[0.98] ${
                active ? "text-[#1C1917]" : "text-[#78716C]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
