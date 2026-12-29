import { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, actions, className }: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 sm:gap-4",
        "py-5 md:py-6",
        className
      )}
    >
      <div>
        <h1 className="text-xl md:text-2xl font-semibold text-dm-text leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm text-dm-text-muted">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
          <>{actions}</>
        </div>
      )}
    </div>
  );
}
