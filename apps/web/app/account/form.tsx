"use client";
import { useActionState } from "react";
import { accountAction } from "./actions";

export function AccountForm({
  action,
  label,
  children,
}: {
  action: string;
  label?: string;
  children?: React.ReactNode;
}) {
  const [message, submit, pending] = useActionState(accountAction, "");
  return (
    <form action={submit} className="account-form">
      <input type="hidden" name="action" value={action} />
      {children}
      {label && (
        <button className="btn" disabled={pending}>
          {pending ? "Please wait…" : label}
        </button>
      )}
      {message && <p role="status">{message}</p>}
    </form>
  );
}
