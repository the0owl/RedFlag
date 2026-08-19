"use client";

import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Submit button wired to the enclosing form's pending state.
 *
 * `name`/`value` let several buttons share one form and select an intent
 * server-side. Every button in a submitting form is disabled, but only the
 * primary one shows the spinner — pass `spinner={false}` for secondary
 * actions like "resend".
 */
export function SubmitButton({
  label,
  name,
  value,
  variant = "default",
  spinner = true,
  className,
}: {
  label: string;
  name?: string;
  value?: string;
  variant?: "default" | "outline" | "ghost" | "link";
  spinner?: boolean;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      name={name}
      value={value}
      variant={variant}
      disabled={pending}
      className={cn(variant === "default" && "w-full", className)}
    >
      {pending && spinner && <Loader2 className="animate-spin" />}
      {label}
    </Button>
  );
}
