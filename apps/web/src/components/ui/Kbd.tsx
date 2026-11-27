/** Un atajo de teclado: una tecla por `<kbd>` ("Ctrl", "K"). */
export function Kbd({ keys }: { keys: readonly string[] }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((key) => (
        <kbd
          key={key}
          className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border-strong bg-surface-muted px-1.5 font-sans text-xs font-semibold text-foreground"
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}
