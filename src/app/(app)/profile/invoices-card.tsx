import type { Invoice } from "@/lib/billing/invoices";
import { formatInvoiceAmount } from "@/lib/billing/invoices";
import type { Dictionary } from "@/i18n";
import { formatDate } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function InvoicesCard({
  invoices,
  dict,
  locale,
}: {
  invoices: Invoice[];
  dict: Dictionary["profile"];
  locale: string;
}) {
  const t = dict;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.billing}</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {invoices.length === 0 ? (
          <p className="px-6 py-4 text-sm text-muted-foreground">{t.noInvoices}</p>
        ) : (
          <ul className="divide-y divide-border">
            {invoices.map((inv) => (
              <li key={inv.id} className="flex items-center justify-between px-6 py-3 text-sm">
                <span className="text-muted-foreground">{formatDate(inv.created, locale)}</span>
                <span className="font-medium tabular-nums">
                  {formatInvoiceAmount(inv.amountPaid, inv.currency, locale)}
                </span>
                {inv.hostedUrl ? (
                  <a
                    href={inv.hostedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {t.invoiceDownload}
                  </a>
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
