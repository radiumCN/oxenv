import type { ReactNode } from "react";
import { MESSAGES, type Locale } from "../i18n";
import type { ProcessOrigin, ServiceStatus } from "../types";

export type BadgeTone =
  | "neutral"
  | "soft"
  | "accent"
  | "success"
  | "warning"
  | "muted";

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral: "oxenv-badge-stopped",
  soft: "oxenv-badge-installed",
  accent: "oxenv-badge-accent",
  success: "oxenv-badge-running",
  warning: "oxenv-badge-warning",
  muted: "oxenv-badge-missing",
};

const DOT_CLASS: Record<BadgeTone, string> = {
  neutral: "bg-zinc-400",
  soft: "bg-emerald-500/75",
  accent: "bg-current",
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  muted: "bg-zinc-500",
};

export function Badge({
  children,
  tone = "neutral",
  size = "sm",
  mono = false,
  dot = false,
  title,
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  size?: "sm" | "xs";
  mono?: boolean;
  dot?: boolean;
  title?: string;
  className?: string;
}) {
  const sizeClass =
    size === "xs"
      ? "h-[18px] px-1.5 text-[10px]"
      : "h-[20px] px-2 text-[11px]";
  return (
    <span
      title={title}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border font-medium leading-none ${sizeClass} ${
        mono ? "font-mono" : "font-sans"
      } ${TONE_CLASS[tone]} ${className}`}
    >
      {dot && (
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASS[tone]}`} />
      )}
      {children}
    </span>
  );
}

export function StatusBadge({
  status,
  locale,
}: {
  status: ServiceStatus;
  locale: Locale;
}) {
  const toneMap: Record<ServiceStatus, BadgeTone> = {
    running: "success",
    stopped: "neutral",
    installed: "soft",
    not_installed: "muted",
  };
  return (
    <Badge tone={toneMap[status]} dot>
      {MESSAGES[locale].status[status]}
    </Badge>
  );
}

export function OriginBadge({
  origin,
  locale,
}: {
  origin: ProcessOrigin;
  locale: Locale;
}) {
  if (origin === "none") return null;
  return (
    <Badge tone={origin === "managed" ? "soft" : "neutral"}>
      {MESSAGES[locale].origin[origin]}
    </Badge>
  );
}
