import type { ReactNode } from "react";

/**
 * The midnight plate: the header and the page's top plate share one deep field, midnight falling
 * to near-black, with the route line drawn along its foot.
 */
export function Field({ children }: { children: ReactNode }) {
  return <div className="field field-ground route-edge text-porcelain">{children}</div>;
}
