"use client";

import { useFormStatus } from "react-dom";

export function RecordSaveButton({ pending: externalPending }: { pending?: boolean } = {}) {
  const { pending } = useFormStatus();
  const busy = Boolean(externalPending || pending);
  return (
    <button type="submit" className="record-save" disabled={busy} aria-busy={busy}>
      {busy ? "Saving…" : "Save"}
    </button>
  );
}
