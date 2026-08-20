"use client";

import { useFormState } from "react-dom";
import { AlertCircle, Check } from "lucide-react";
import { importSiteCsv, type ImportState } from "@/lib/admin/site-actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { interpolate } from "@/i18n";
import { PendingButton } from "./pending-button";
import { problemText } from "./problem-text";

/**
 * CSV import. The report is rendered from the action's return value rather than
 * a redirect: "12 added, 3 updated, 2 skipped on lines 7 and 19" is more than a
 * query string should carry, and the admin needs the skipped lines to fix them.
 */
export function ImportForm() {
  const t = useI18n().dict.admin.sites;
  const [state, formAction] = useFormState<ImportState, FormData>(
    importSiteCsv,
    {},
  );

  const error = problemText(t.errors, state?.error);
  const report = state?.report;

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="file">{t.fileLabel}</Label>
        <Input
          id="file"
          name="file"
          type="file"
          accept=".csv,text/csv"
          dir="ltr"
          required
          className="cursor-pointer file:me-3 file:cursor-pointer file:rounded file:border-0 file:bg-muted file:px-2 file:py-1 file:text-xs file:text-foreground"
        />
      </div>

      {error && (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

      {report && (
        <div className="space-y-2 rounded-xl bg-muted/50 p-3 text-sm">
          <p className="flex items-center gap-2 text-[hsl(var(--risk-low))]">
            <Check className="h-4 w-4 shrink-0" />
            {interpolate(t.imported, {
              added: report.added,
              updated: report.updated,
            })}
          </p>
          {report.skipped.length > 0 && (
            <div className="space-y-1 text-muted-foreground">
              <p>
                {interpolate(t.skippedCount, {
                  count: report.skipped.length,
                })}
              </p>
              <ul className="space-y-0.5">
                {report.skipped.map((row) => (
                  <li key={row.line}>
                    {interpolate(t.skippedLine, {
                      line: row.line,
                      reason: t.errors[row.problem],
                    })}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <PendingButton label={t.importButton} variant="outline" />
    </form>
  );
}
