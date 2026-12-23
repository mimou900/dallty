import { Clock } from "@/components/icons";

export function Row({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
        {icon ?? <Clock className="size-4" />}
        {label}
      </span>
      <span className="text-end text-sm font-bold">{value}</span>
    </div>
  );
}
