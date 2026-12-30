import type { ReactNode } from "react";

/** The midnight-enamel plate: the header and the page's top plate share one deep field. */
export function Field({ children }: { children: ReactNode }) {
  return <div className="field bg-night text-porcelain">{children}</div>;
}
