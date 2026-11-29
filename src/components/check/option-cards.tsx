"use client";

import { Check } from "lucide-react";
import { useId } from "react";
import { cn } from "cn";

export interface Option<T extends string | number> {
  value: T;
  label: string;
  hint?: string;
  icon?: React.ComponentType<{ className?: string }>;
}

/** Big, tappable radio cards built on native radio inputs (keyboard and screen-reader friendly). */
export function OptionCards<T extends string | number>({
  name,
  legend,
  options,
  value,
  onChange,
  columns = 1,
}: {
  name: string;
  legend: string;
  options: Option<T>[];
  value: T | undefined;
  onChange: (v: T) => void;
  columns?: 1 | 2 | 3;
}) {
  const id = useId();
  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      <div className={cn("grid gap-2.5", columns === 2 && "grid-cols-2", columns === 3 && "grid-cols-3")}>
        {options.map((o) => {
          const checked = value === o.value;
          const inputId = `${id}-${o.value}`;
          return (
            <label
              key={String(o.value)}
              htmlFor={inputId}
              className={cn(
                "group relative flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border bg-card px-4 py-3 transition-colors",
                "hover:border-primary/50 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                checked && "border-primary bg-accent",
              )}
            >
              <input
                id={inputId}
                type="radio"
                name={name}
                className="sr-only"
                checked={checked}
                onChange={() => onChange(o.value)}
                onClick={() => checked && onChange(o.value)}
              />
              {o.icon && <o.icon className={cn("size-5 shrink-0 text-muted-foreground", checked && "text-primary")} />}
              <span className="flex-1">
                <span className="block font-medium">{o.label}</span>
                {o.hint && <span className="block text-sm text-muted-foreground">{o.hint}</span>}
              </span>
              <span
                aria-hidden
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full border",
                  checked ? "border-primary bg-primary text-primary-foreground" : "border-input",
                )}
              >
                {checked && <Check className="size-3.5" />}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Yes/no style toggle card (checkbox). */
export function ToggleCard({
  label,
  hint,
  checked,
  onChange,
  icon: Icon,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border bg-card px-4 py-3 transition-colors hover:border-primary/50 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
        checked && "border-primary bg-accent",
      )}
    >
      <input id={id} type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {Icon && <Icon className={cn("size-5 shrink-0 text-muted-foreground", checked && "text-primary")} />}
      <span className="flex-1">
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-sm text-muted-foreground">{hint}</span>}
      </span>
      <span aria-hidden className={cn("flex size-5 items-center justify-center rounded-md border", checked ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
        {checked && <Check className="size-3.5" />}
      </span>
    </label>
  );
}
