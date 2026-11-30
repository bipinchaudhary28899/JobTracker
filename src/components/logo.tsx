import Link from "next/link";

export function Logo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
      <span className="grid size-7 grid-cols-2 gap-[3px] rounded-md bg-primary/10 p-[5px] ring-1 ring-primary/30">
        <span className="heat-4 rounded-[2px]" />
        <span className="heat-2 rounded-[2px]" />
        <span className="heat-1 rounded-[2px]" />
        <span className="heat-3 rounded-[2px]" />
      </span>
      {!collapsed && <span>CareerQuest</span>}
    </Link>
  );
}
