import { cn } from "@/shared/utils/cn";

type GroupsTab = "todos" | "meus";

interface GruposTabsProps {
  tab: GroupsTab;
  onTabChange: (tab: GroupsTab) => void;
  groupsCount: number;
  myGroupsCount?: number;
}

export function GruposTabs({
  tab,
  onTabChange,
  groupsCount,
  myGroupsCount = groupsCount,
}: GruposTabsProps) {
  const options: ReadonlyArray<{ id: GroupsTab; label: string }> = [
    { id: "todos", label: "Todos" },
    { id: "meus", label: `Meus (${myGroupsCount})` },
  ];

  return (
    <div role="group" aria-label="Quais grupos" className="flex shrink-0 gap-2">
      {options.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          onClick={() => onTabChange(id)}
          aria-pressed={tab === id}
          className={cn(
            "min-h-11 rounded-full border px-4 text-[0.9375rem] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            tab === id
              ? "border-transparent bg-accent text-primary"
              : "border-border bg-card text-foreground hover:border-primary/40",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
