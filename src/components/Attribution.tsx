export function Attribution({ className }: { className?: string }) {
  return (
    <p className={className ?? "text-[12px] text-ink-3"}>
      Powered by{" "}
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer" className="font-medium text-ink-2 underline decoration-line-strong underline-offset-2 hover:text-ink">
        Coingecko API
      </a>
    </p>
  );
}
