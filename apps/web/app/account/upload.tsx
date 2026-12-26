"use client";
import { useActionState, useState, startTransition } from "react";
import { browserSupabase } from "../../lib/supabase-browser";
import { accountAction } from "./actions";

export type UploadKind =
  | "organization-logo"
  | "organization-banner"
  | "squad-logo"
  | "tournament-banner"
  | "evidence";

const folders: Record<UploadKind, string> = {
  "organization-logo": "organizations/{id}/logo",
  "organization-banner": "organizations/{id}/banner",
  "squad-logo": "squads/{id}/logo",
  "tournament-banner": "tournaments/{id}/banner",
  evidence: "matches/{id}/",
};
const types: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/**
 * Uploads a logo, banner or evidence file straight to Supabase Storage (the
 * Storage policies check the uploader's scope), then records it through a
 * server action that checks the scope again.
 */
export function UploadForm({
  kind,
  target,
  from,
  label = "Upload",
  selected,
}: {
  kind: UploadKind;
  /** Organization, squad, tournament or match id. */
  target: string;
  /** Dashboard path to return to, such as /org-admin. */
  from: string;
  label?: string;
  /** Tournament id to keep selected after saving. */
  selected?: string;
}) {
  const [message, submit, pending] = useActionState(accountAction, "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const evidence = kind === "evidence";
  const limit = evidence ? 10 : 2;
  const accept = evidence
    ? "image/png,image/jpeg,image/webp,application/pdf"
    : "image/png,image/jpeg,image/webp";

  async function upload(form: HTMLFormElement) {
    setError("");
    const data = new FormData(form);
    const file = data.get("file");
    const extension = file instanceof File ? types[file.type] : undefined;
    if (!(file instanceof File) || !file.size)
      return setError("Choose a file first.");
    if (!extension || !accept.includes(file.type))
      return setError(
        evidence
          ? "Use a PNG, JPEG, WebP or PDF file."
          : "Use a PNG, JPEG or WebP image.",
      );
    if (file.size > limit * 1024 * 1024)
      return setError(`Files can be up to ${limit} MB.`);
    const client = browserSupabase();
    if (!client) return setError("Connect Supabase to upload files.");
    const stamp = Date.now().toString(36);
    const random = Math.random().toString(36).slice(2, 8);
    const base = folders[kind].replace("{id}", target);
    const path = evidence
      ? `${base}${stamp}-${random}.${extension}`
      : `${base}-${stamp}-${random}.${extension}`;
    setBusy(true);
    const { error: failed } = await client.storage
      .from(evidence ? "evidence" : "media")
      .upload(path, file, { contentType: file.type, upsert: false });
    setBusy(false);
    if (failed)
      return setError(
        "Upload failed. Check that you manage this item and try again.",
      );
    const record = new FormData();
    record.set("action", evidence ? "add-evidence" : "set-media");
    record.set("from", from);
    record.set("path", path);
    if (selected) record.set("t", selected);
    if (evidence) {
      record.set("match", target);
      record.set("note", String(data.get("note") ?? ""));
    } else {
      record.set("kind", kind);
      record.set("target", target);
    }
    startTransition(() => submit(record));
  }

  return (
    <form
      className="account-form"
      onSubmit={(e) => {
        e.preventDefault();
        void upload(e.currentTarget);
      }}
    >
      <label>
        {evidence ? "Evidence file" : "Image"} (up to {limit} MB)
        <input name="file" type="file" accept={accept} required />
      </label>
      {evidence && (
        <label>
          Note
          <input name="note" maxLength={300} />
        </label>
      )}
      <button className="btn" disabled={busy || pending}>
        {busy || pending ? "Uploading…" : label}
      </button>
      {(error || message) && <p role="status">{error || message}</p>}
    </form>
  );
}
