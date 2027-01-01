import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
}

export function PageHeader({ title, description, actions, children }: PageHeaderProps) {
  return (
    <div className="mb-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-4xl font-bold leading-[1.05] text-[var(--text-primary)]">
            {title}
          </h1>
          {description && (
            <p className="mt-2 max-w-2xl text-base text-[var(--text-secondary)]">{description}</p>
          )}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  action,
  icon,
}: {
  title: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-center justify-between border-b border-[var(--text-primary)] pb-2">
      <div className="flex items-center gap-2">
        {icon}
        <h2 className="font-serif text-xl font-bold text-[var(--text-primary)]">{title}</h2>
      </div>
      {action}
    </div>
  );
}
