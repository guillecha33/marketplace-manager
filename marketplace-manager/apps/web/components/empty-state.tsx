import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ReactNode } from "react";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        "py-16 px-6 rounded-xl border border-dashed border-dm-border",
        className
      )}
    >
      {Icon && (
        <div className="w-12 h-12 rounded-full bg-dm-surface-2 flex items-center justify-center mb-4">
          <Icon className="h-6 w-6 text-dm-text-muted" />
        </div>
      )}
      <p className="text-sm font-medium text-dm-text">{title}</p>
      {description && (
        <p className="mt-1 text-sm text-dm-text-muted max-w-xs">{description}</p>
      )}
      {action && <div className="mt-4"><>{action}</></div>}
    </div>
  );
}
