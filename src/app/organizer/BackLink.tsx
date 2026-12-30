import Link from "next/link";

import { ArrowIcon } from "@/components/icons";

/** Up one level, on the midnight field. */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-2 text-sm font-semibold text-porcelain-2 transition-colors hover:text-porcelain"
    >
      <ArrowIcon size={14} className="rotate-180 transition-transform duration-150 group-hover:-translate-x-0.5" />
      {children}
    </Link>
  );
}
