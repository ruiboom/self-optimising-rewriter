import { HTMLAttributes } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  accent?: "primary" | "success" | "warning" | "danger" | "none";
  hover?: boolean;
}

const accentColors = {
  primary: "border-t-3 border-t-primary-500",
  success: "border-t-3 border-t-success-500",
  warning: "border-t-3 border-t-warning-500",
  danger: "border-t-3 border-t-danger-500",
  none: "",
};

function Card({ accent = "none", hover = false, className = "", children, ...props }: CardProps) {
  return (
    <div
      className={`bg-white border border-slate-200 rounded-lg shadow-sm ${accentColors[accent]} ${
        hover ? "hover:shadow-md transition-shadow duration-200" : ""
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export { Card };
