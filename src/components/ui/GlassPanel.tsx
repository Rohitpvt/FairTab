import React from "react";

export interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "subtle" | "standard" | "elevated";
  hoverable?: boolean;
}

export const GlassPanel = React.forwardRef<HTMLDivElement, GlassPanelProps>(
  ({ children, className = "", variant = "standard", hoverable = false, ...props }, ref) => {
    const glassClass = {
      subtle: "glass-subtle",
      standard: "glass-standard",
      elevated: "glass-elevated",
    };

    const hoverClass = hoverable
      ? "hover:border-text-primary/15 hover:bg-surface-secondary/70 transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
      : "";

    return (
      <div
        ref={ref}
        className={`${glassClass[variant]} rounded-xl p-5 ${hoverClass} ${className}`}
        {...props}
      >
        {children}
      </div>
    );
  }
);

GlassPanel.displayName = "GlassPanel";
