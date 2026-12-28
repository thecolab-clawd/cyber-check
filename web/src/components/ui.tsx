import { clsx, type ClassValue } from "clsx";
import { Check, CircleHelp, Minus, Wrench } from "lucide-react";
import { Slot } from "radix-ui";
import { Fragment, type ComponentProps, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import type { Result } from "../../../src/checks/run.ts";
import { statusLabel } from "../lib/copy.ts";

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

const BUTTON = {
  primary: "bg-blue text-white hover:bg-blue-dark shadow-[0_10px_24px_-12px_rgb(3_109_160/.9)]",
  quiet: "bg-white text-ink ring-1 ring-line hover:ring-blue hover:text-blue",
  night: "bg-white/10 text-white ring-1 ring-white/25 hover:bg-white/20",
} as const;
export function Button({ kind = "primary", asChild, className, ...rest }: ComponentProps<"button"> & { kind?: keyof typeof BUTTON; asChild?: boolean }) {
  const Tag = asChild ? Slot.Root : "button";
  return <Tag className={cn("inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 font-semibold transition duration-200 active:scale-[.98] disabled:opacity-60", BUTTON[kind], className)} {...rest} />;
}

export const Card = ({ className, ...rest }: ComponentProps<"div">) => <div className={cn("rounded-card bg-white shadow-card", className)} {...rest} />;

export type Tone = "ok" | "act" | "act-soft" | "soft";
const BADGE: Record<Tone, string> = {
  ok: "bg-verified-pale text-verified", act: "bg-blue text-white", "act-soft": "bg-pale text-blue-dark", soft: "bg-[#ECEEF0] text-muted",
};
export const Badge = ({ tone, className, children }: { tone: Tone; className?: string; children: ReactNode }) => (
  <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[.8125rem] font-semibold leading-5", BADGE[tone], className)}>{children}</span>
);

export const toneOf = (r: Pick<Result, "status" | "priority">): Tone =>
  r.status === "pass" ? "ok" : r.status === "fix" ? (r.priority === "low" ? "act-soft" : "act") : "soft";
const ICON = { pass: Check, fix: Wrench, unconfirmed: CircleHelp, not_available: Minus };
export function StatusIcon({ r, className }: { r: Pick<Result, "status" | "priority">; className?: string }) {
  const Icon = ICON[r.status];
  return <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-full", BADGE[toneOf(r)], className)}><Icon className="size-[1.1rem]" strokeWidth={2.4} /></span>;
}
export const StatusBadge = ({ r, className }: { r: Result; className?: string }) => <Badge tone={toneOf(r)} className={className}>{statusLabel(r)}</Badge>;

/** A web address that prefers to break before a dot, so the ending stays in one piece. */
export const Host = ({ name }: { name: string }) => name.split(".").map((part, i) => <Fragment key={i}>{i > 0 && <><wbr />.</>}{part}</Fragment>);

/** Only ever links to https addresses, and never tells the other site where the visitor came from. */
export function Out({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  if (!href.startsWith("https://")) return <span className={className}>{children}</span>;
  return <a href={href} target="_blank" rel="noopener noreferrer" className={cn("link", className)}>{children}<span className="sr-only"> (opens in a new tab)</span></a>;
}
