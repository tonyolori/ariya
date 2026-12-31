import type { HTMLAttributes, ReactNode, Ref } from "react";

import { AlertIcon, CheckIcon, ClockIcon } from "@/components/icons";

export type NoticeTone = "info" | "warning" | "success" | "error" | "pending";

const TONES: Record<NoticeTone, { box: string; icon: ReactNode }> = {
  info: { box: "border-cobalt/35 bg-cobalt-wash", icon: <AlertIcon className="text-cobalt-text" /> },
  warning: { box: "border-amber bg-amber-wash", icon: <AlertIcon className="text-amber-text" /> },
  success: { box: "border-green/45 bg-green-wash", icon: <CheckIcon className="text-green-text" /> },
  error: { box: "border-scarlet/40 bg-scarlet-wash", icon: <AlertIcon className="text-scarlet-text" /> },
  pending: { box: "border-line-2 bg-paper", icon: <ClockIcon className="text-ink-2" /> },
};

type NoticeProps = Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
  tone?: NoticeTone;
  title?: ReactNode;
  ref?: Ref<HTMLDivElement>;
};

/** Where things stand, said plainly. Give it role="status" or "alert" when it appears live. */
export function Notice({ tone = "info", title, children, className = "", ...props }: NoticeProps) {
  const { box, icon } = TONES[tone];
  return (
    <div className={`flex gap-3 rounded-control border px-4 py-3 text-ink ${box} ${className}`} {...props}>
      <span className="mt-px shrink-0">{icon}</span>
      <div className="min-w-0 text-sm">
        {title && <p className="text-base font-bold">{title}</p>}
        {children && <div className={title ? "mt-0.5 text-ink-2" : "text-ink-2"}>{children}</div>}
      </div>
    </div>
  );
}
