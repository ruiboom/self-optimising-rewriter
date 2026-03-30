import { HTMLAttributes } from "react";

const badgeVariants = {
  live: "bg-success-100 text-success-700",
  draft: "bg-warning-100 text-warning-700",
  archived: "bg-slate-100 text-slate-600",
  success: "bg-success-100 text-success-700",
  warning: "bg-warning-100 text-warning-700",
  danger: "bg-danger-100 text-danger-700",
  info: "bg-primary-100 text-primary-700",
  neutral: "bg-slate-100 text-slate-600",
} as const;

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: keyof typeof badgeVariants;
}

function Badge({ variant = "neutral", className = "", children, ...props }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-md ${badgeVariants[variant]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}

export { Badge };
