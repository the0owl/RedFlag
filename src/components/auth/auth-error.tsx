/** Inline form error, styled to the app's high-risk colour. */
export function AuthError({ message }: { message: string }) {
  return (
    <p
      className="rounded-lg bg-[hsl(var(--risk-high)/0.1)] px-3 py-2 text-sm text-[hsl(var(--risk-high))]"
      role="alert"
    >
      {message}
    </p>
  );
}
