"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { Check, CheckCheck, Clock, X } from "lucide-react";
import { toast } from "sonner";
import { BrandIcon, type BrandIconName } from "@/components/brand-icons";
import { useQuickActions } from "@/components/quick-actions";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { updateNotifications } from "@/lib/inbox-actions";
import { REMINDER_META, type ReminderGroup, type ReminderKind } from "@/lib/reminder-settings";
import { cn } from "@/lib/utils";
import { safe } from "@/lib/safe-call";

export type InboxItem = {
  key: string;
  kind: ReminderKind;
  title: string;
  body: string;
  dueAt: string | null;
  group: ReminderGroup;
  applicationId: string | null;
  read: boolean;
};
export type InboxData = { unread: number; items: InboxItem[] };

const KIND_ICON: Record<ReminderKind, BrandIconName> = {
  follow_up: "reminder",
  interview: "interview",
  assessment: "assessment",
  no_response: "hourglass",
  daily_goal: "target",
  contact: "profile",
  referral: "target",
};

const GROUPS: { key: ReminderGroup; label: string; className: string }[] = [
  { key: "overdue", label: "Overdue", className: "text-rose-400" },
  { key: "today", label: "Today", className: "text-amber-400" },
  { key: "upcoming", label: "Upcoming", className: "text-muted-foreground" },
];

type Change = { action: "read" | "dismiss" | "snooze" | "close_quiet"; keys: string[] } | { action: "read_all" };

/** Inbox items with optimistic read / dismiss / snooze. The server action revalidates the layout. */
function useInbox(items: InboxItem[]) {
  const [optimistic, apply] = useOptimistic(items, (state, c: Change) => {
    if (c.action === "read_all") return state.map((i) => ({ ...i, read: true }));
    const keys = new Set(c.keys);
    if (c.action === "read") return state.map((i) => (keys.has(i.key) ? { ...i, read: true } : i));
    return state.filter((i) => !keys.has(i.key));
  });
  const [, start] = useTransition();
  const act = (c: Change, message?: string) =>
    start(async () => {
      apply(c);
      const res = await safe(updateNotifications(c.action, "keys" in c ? c.keys : []));
      if (!res.ok) toast.error(res.error);
      else if (message) toast.success(message);
    });
  return { items: optimistic, unread: optimistic.filter((i) => !i.read).length, act };
}

function ItemRow({ item, onAct, onNavigate }: {
  item: InboxItem; onAct: (c: Change, message?: string) => void; onNavigate?: () => void;
}) {
  const { openActivity } = useQuickActions();
  const meta = REMINDER_META[item.kind];
  const open = () => {
    if (!item.read) onAct({ action: "read", keys: [item.key] });
    onNavigate?.();
  };
  const content = (
    <>
      <p className={cn("truncate text-sm", item.read ? "text-muted-foreground" : "font-medium text-foreground")}>{item.title}</p>
      <p className="line-clamp-2 text-xs text-muted-foreground">{item.body}</p>
    </>
  );
  return (
    <li className="group/item relative flex items-start gap-3 px-3 py-2.5 hover:bg-accent/40">
      <span
        className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ring-1"
        style={{ color: meta.color, background: `${meta.color}14`, boxShadow: `inset 0 0 0 1px ${meta.color}33` }}
        title={meta.label}
      >
        <BrandIcon name={KIND_ICON[item.kind]} className="size-[18px]" dot={false} />
      </span>
      {(item.kind === "contact" || item.kind === "referral") && !item.applicationId ? (
        <Link href={item.kind === "referral" ? "/referrals" : "/contacts"} onClick={open} className="min-w-0 flex-1 text-left">{content}</Link>
      ) : item.applicationId ? (
        <Link href={`/applications?open=${item.applicationId}`} onClick={open} className="min-w-0 flex-1 text-left">{content}</Link>
      ) : item.kind === "daily_goal" ? (
        <button type="button" onClick={() => { open(); openActivity(); }} className="min-w-0 flex-1 text-left">{content}</button>
      ) : (
        <div className="min-w-0 flex-1">{content}</div>
      )}
      <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover/item:opacity-100 sm:group-focus-within/item:opacity-100">
        {item.kind === "no_response" && (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => onAct({ action: "close_quiet", keys: [item.key] }, "Marked No Response")}>
            Mark No Response
          </Button>
        )}
        {!item.read && (
          <IconAction label="Mark as read" onClick={() => onAct({ action: "read", keys: [item.key] })}><Check /></IconAction>
        )}
        <IconAction label="Snooze for a day" onClick={() => onAct({ action: "snooze", keys: [item.key] }, "Snoozed until tomorrow")}><Clock /></IconAction>
        <IconAction label="Dismiss" onClick={() => onAct({ action: "dismiss", keys: [item.key] })}><X /></IconAction>
      </div>
      {!item.read && <span className="absolute top-3.5 left-1 size-1.5 rounded-full bg-primary" aria-label="Unread" />}
    </li>
  );
}

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button variant="ghost" size="icon" className="size-7 text-muted-foreground hover:text-foreground [&_svg]:size-3.5" aria-label={label} title={label} onClick={onClick}>
      {children}
    </Button>
  );
}

function GroupedList({ items, onAct, onNavigate, className }: {
  items: InboxItem[]; onAct: (c: Change, message?: string) => void; onNavigate?: () => void; className?: string;
}) {
  return (
    <div className={className}>
      {GROUPS.map((g) => {
        const rows = items.filter((i) => i.group === g.key);
        if (!rows.length) return null;
        return (
          <section key={g.key}>
            <h3 className={cn("flex items-center justify-between px-3 pt-3 pb-1 text-[11px] font-medium tracking-wide uppercase", g.className)}>
              {g.label}
              <span className="text-muted-foreground tabular-nums">{rows.length}</span>
            </h3>
            <ul>
              {rows.map((i) => <ItemRow key={i.key} item={i} onAct={onAct} onNavigate={onNavigate} />)}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function EmptyInbox({ compact }: { compact?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center px-6 text-center", compact ? "py-10" : "py-20")}>
      <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/25">
        <BrandIcon name="inbox" className="size-6" dot={false} />
      </span>
      <p className="mt-3 font-medium">You&apos;re all caught up</p>
      <p className="mt-1 max-w-xs text-sm text-muted-foreground">
        Follow-ups, interviews, assessments and nudges show up here when they need you.
      </p>
    </div>
  );
}

/** Re-fetches server data when the tab comes back after a while, so reminders stay current. */
function useRefreshOnReturn(minutes = 10) {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last > minutes * 60_000) {
        last = Date.now();
        router.refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router, minutes]);
}

export function NotificationBell({ inbox, side = "bottom", align = "end", className }: {
  inbox: InboxData; side?: "bottom" | "right"; align?: "start" | "end"; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { items, unread, act } = useInbox(inbox.items);
  useRefreshOnReturn();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn("relative text-muted-foreground hover:text-foreground", className)}
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <BrandIcon name="reminder" className="size-5" dot={false} />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent side={side} align={align} collisionPadding={12} className="w-[380px] max-w-[calc(100vw-1.5rem)] gap-0 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
          <div>
            <p className="text-sm font-semibold">Notifications</p>
            <p className="text-xs text-muted-foreground">{unread ? `${unread} unread` : "Nothing new"}</p>
          </div>
          {unread > 0 && (
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => act({ action: "read_all" })}>
              <CheckCheck /> Mark all read
            </Button>
          )}
        </div>
        <div className="max-h-[min(70vh,520px)] overflow-y-auto scrollbar-thin">
          {items.length ? <GroupedList items={items} onAct={act} onNavigate={() => setOpen(false)} className="pb-1" /> : <EmptyInbox compact />}
        </div>
        <div className="flex items-center justify-between border-t border-border px-3 py-2 text-xs">
          <Link href="/notifications" onClick={() => setOpen(false)} className="font-medium text-primary hover:underline">Open inbox</Link>
          <Link href="/settings#reminders" onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground">Reminder settings</Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function InboxView({ inbox }: { inbox: InboxData }) {
  const { items, unread, act } = useInbox(inbox.items);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const shown = filter === "unread" ? items.filter((i) => !i.read) : items;
  const counts = GROUPS.map((g) => ({ ...g, n: items.filter((i) => i.group === g.key).length }));
  const quiet = items.filter((i) => i.kind === "no_response");
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Inbox</h1>
          <p className="text-sm text-muted-foreground">
            Reminders worked out from your applications, interviews and goals. {unread ? `${unread} unread.` : "All read."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-md border border-border p-0.5">
            {(["all", "unread"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(
                  "rounded px-2.5 py-1 text-sm capitalize transition-colors",
                  filter === f ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f}
              </button>
            ))}
          </div>
          {quiet.length > 1 && (
            <Button variant="outline" size="sm" onClick={() => act({ action: "close_quiet", keys: quiet.map((i) => i.key) }, `${quiet.length} marked No Response`)}>
              Mark {quiet.length} quiet as No Response
            </Button>
          )}
          <Button variant="outline" size="sm" disabled={!unread} onClick={() => act({ action: "read_all" }, "All marked as read")}>
            <CheckCheck /> Mark all read
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {counts.map((c) => (
          <div key={c.key} className="surface rounded-xl border border-border px-4 py-3">
            <p className={cn("text-xs font-medium", c.className)}>{c.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{c.n}</p>
          </div>
        ))}
      </div>

      <div className="surface overflow-hidden rounded-xl border border-border">
        {shown.length ? <GroupedList items={shown} onAct={act} className="pb-2" /> : <EmptyInbox />}
      </div>
      <p className="text-xs text-muted-foreground">
        Snoozed reminders come back after a day. Dismissed ones stay hidden until something changes, like a new follow-up date.{" "}
        <Link href="/settings#reminders" className="text-foreground hover:underline">Choose which reminders you get</Link>.
      </p>
    </div>
  );
}
