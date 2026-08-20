import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";

/** One headline number with an icon and a caption. Shared by the admin pages. */
export function StatCard({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          {icon}
        </div>
        <div>
          <p className="text-2xl font-semibold tabular-nums leading-none">
            {value}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{label}</p>
        </div>
      </CardContent>
    </Card>
  );
}
