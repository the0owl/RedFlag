"use client";

import { useEffect, useState, useTransition } from "react";
import { useFormState } from "react-dom";
import { AlertCircle, ExternalLink, Loader2, Trash2 } from "lucide-react";
import {
  removeSiteEntry,
  saveSiteEntry,
  type SiteFormState,
} from "@/lib/admin/site-actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/utils";
import type { SiteEntry } from "@/lib/types";
import { PendingButton } from "./pending-button";
import { problemText } from "./problem-text";

/** Cells in the table head; the edit form spans all of them. */
export const SITE_ROW_COLUMNS = 5;

/**
 * One registry row, in one of three states: showing, editing, or confirming a
 * removal.
 *
 * Editing swaps the row for a single full-width cell holding a form — `<form>`
 * cannot wrap a set of `<td>`s, and a form per cell could not submit together.
 */
export function SiteRow({ entry }: { entry: SiteEntry }) {
  const { dict, locale } = useI18n();
  const t = dict.admin.sites;
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <tr className="border-b border-border/60 bg-muted/30 last:border-0">
        <td colSpan={SITE_ROW_COLUMNS} className="px-6 py-4">
          <EditForm entry={entry} onDone={() => setEditing(false)} />
        </td>
      </tr>
    );
  }

  return (
    <tr className="border-b border-border/60 last:border-0">
      <td className="max-w-[12rem] truncate px-6 py-3">{entry.name}</td>
      <td className="px-4 py-3">
        <ExternalUrl href={entry.site_url} label={entry.domain} />
      </td>
      <td className="max-w-[18rem] px-4 py-3">
        {entry.tos_url ? (
          <ExternalUrl href={entry.tos_url} label={entry.tos_url} />
        ) : (
          <Badge variant="secondary">{t.noTos}</Badge>
        )}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
        {formatDate(entry.updated_at, locale)}
      </td>
      <td className="px-6 py-3">
        <div className="flex items-center justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            {t.edit}
          </Button>
          <RemoveButton id={entry.id} />
        </div>
      </td>
    </tr>
  );
}

/** A URL shown truncated, opening in a new tab. Always rendered left-to-right. */
function ExternalUrl({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      dir="ltr"
      className="inline-flex max-w-full items-center gap-1 text-primary hover:underline"
    >
      <span className="truncate">{label}</span>
      <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
    </a>
  );
}

function EditForm({
  entry,
  onDone,
}: {
  entry: SiteEntry;
  onDone: () => void;
}) {
  const t = useI18n().dict.admin.sites;
  const [state, formAction] = useFormState<SiteFormState, FormData>(
    saveSiteEntry,
    {},
  );

  // Collapse back to the display row once the write lands. The parent page is
  // revalidated by the action, so the row re-renders with the new values.
  useEffect(() => {
    if (state?.saved) onDone();
  }, [state, onDone]);

  const error = problemText(t.errors, state?.error);

  return (
    <form action={formAction} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Input
          name="name"
          defaultValue={entry.name}
          aria-label={t.nameLabel}
          placeholder={t.nameLabel}
          required
        />
        <Input
          name="site_url"
          dir="ltr"
          defaultValue={entry.site_url}
          aria-label={t.siteUrlLabel}
          placeholder={t.siteUrlLabel}
          required
        />
        <Input
          name="tos_url"
          dir="ltr"
          defaultValue={entry.tos_url ?? ""}
          aria-label={t.tosUrlLabel}
          placeholder={t.tosUrlLabel}
        />
      </div>

      {error && (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

      <div className="flex items-center gap-2">
        <PendingButton label={t.save} size="sm" />
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          {t.cancel}
        </Button>
      </div>
    </form>
  );
}

/**
 * Two-step delete: the first click arms it, the second commits. Cheaper than a
 * modal and, unlike window.confirm, it stays inside the page's own styling.
 */
function RemoveButton({ id }: { id: string }) {
  const t = useI18n().dict.admin.sites;
  const [armed, setArmed] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!armed) {
    return (
      <Button
        variant="ghost"
        size="sm"
        aria-label={t.remove}
        onClick={() => setArmed(true)}
      >
        <Trash2 className="text-muted-foreground" />
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="destructive"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(() => {
            void removeSiteEntry(id);
          })
        }
      >
        {pending && <Loader2 className="animate-spin" />}
        {t.confirmRemove}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => setArmed(false)}
      >
        {t.cancel}
      </Button>
    </div>
  );
}
