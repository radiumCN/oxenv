import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export function Select<T extends string = string>({
  value,
  options,
  onChange,
  placeholder = "-",
  disabled = false,
  className = "",
}: {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (options.length === 0) return;
        const cur = options.findIndex((o) => o.value === value);
        const delta = e.key === "ArrowDown" ? 1 : -1;
        const next = (cur + delta + options.length) % options.length;
        onChange(options[next].value);
      } else if (e.key === "Enter") {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, options, value, onChange]);

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex h-8 w-full min-w-0 items-center justify-between gap-2 rounded-lg border px-3 text-left text-xs transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
          open
            ? "border-[var(--ox-active-bar)] bg-[var(--ox-surface)] text-zinc-100"
            : "border-[var(--ox-input-border)] bg-[var(--ox-input-bg)] text-zinc-100 hover:border-zinc-500/50"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          {selected?.icon}
          <span className="truncate">{selected?.label ?? placeholder}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150 ${
            open ? "rotate-180 text-zinc-200" : ""
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          className="oxenv-scroll oxenv-panel-enter absolute left-0 z-50 mt-1.5 max-h-60 min-w-[max(100%,140px)] overflow-y-auto rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-surface)] p-1 shadow-xl shadow-black/40"
        >
          {options.length === 0 ? (
            <li className="px-2.5 py-2 text-xs text-zinc-500">-</li>
          ) : (
            options.map((opt) => {
              const active = opt.value === value;
              return (
                <li key={opt.value} role="option" aria-selected={active}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                      active
                        ? "bg-orange-500/15 text-orange-200"
                        : "text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2 truncate">
                      {opt.icon}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {active && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-orange-400" />
                    )}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
