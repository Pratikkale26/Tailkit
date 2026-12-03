import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-start gap-4 py-16">
      <p className="num text-sm text-ink-3">404</p>
      <h1 className="text-2xl font-semibold tracking-tight">That page doesn’t exist.</h1>
      <p className="text-ink-2">The link may be old, or the tool may have moved. Press ⌘K to search every tool.</p>
      <Link href="/" className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:brightness-110">
        See all tools
      </Link>
    </div>
  );
}
