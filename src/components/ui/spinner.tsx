interface SpinnerProps {
  size?: "sm" | "md" | "lg";
  label?: string;
  className?: string;
}

const sizeClasses = {
  sm: "h-4 w-4 border-2",
  md: "h-5 w-5 border-2",
  lg: "h-8 w-8 border-[3px]",
};

function Spinner({ size = "md", label, className = "" }: SpinnerProps) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div
        className={`animate-spin rounded-full border-primary-600 border-t-transparent ${sizeClasses[size]}`}
        role="status"
        aria-label={label || "Loading"}
      />
      {label && <span className="text-sm text-slate-600">{label}</span>}
    </div>
  );
}

export { Spinner };
