"use client";
import Link, { useLinkStatus } from "next/link";

function PendingIndicator() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span className="route-loading" role="status" aria-label="Loading page">
      <span className="route-loading-bar" />
    </span>
  );
}

export function DashboardLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} prefetch={true} aria-current={active ? "page" : undefined}>
      {children}
      <PendingIndicator />
    </Link>
  );
}
