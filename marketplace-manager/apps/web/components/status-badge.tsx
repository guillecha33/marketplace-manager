import { cn } from "@/lib/utils";

const STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  ACTIVE:    { label: "Activo",   className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  DRAFT:     { label: "Borrador", className: "bg-amber-50 text-amber-700 border-amber-200" },
  ARCHIVED:  { label: "Archivado",className: "bg-gray-100 text-gray-500 border-gray-200" },
  PUBLISHED: { label: "Publicado",className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  PENDING:   { label: "Pendiente",className: "bg-blue-50 text-blue-700 border-blue-200" },
  SOLD:      { label: "Vendido",  className: "bg-purple-50 text-purple-700 border-purple-200" },
};

interface StatusBadgeProps {
  status: string;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status] ?? {
    label: status,
    className: "bg-gray-100 text-gray-600 border-gray-200",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border",
        config.className,
        className
      )}
    >
      {config.label}
    </span>
  );
}
