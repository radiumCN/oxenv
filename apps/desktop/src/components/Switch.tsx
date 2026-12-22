export function Switch({
  checked,
  disabled,
  title,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  disabled?: boolean;
  title?: string;
  onChange: () => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      className={`relative inline-flex h-[18px] w-[32px] shrink-0 cursor-pointer items-center rounded-full transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${
        checked
          ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.28)]"
          : "bg-zinc-700/80 hover:bg-zinc-600/80"
      }`}
    >
      <span
        className={`inline-block h-[14px] w-[14px] rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? "translate-x-[16px]" : "translate-x-[2px]"
        }`}
      />
    </button>
  );
}
