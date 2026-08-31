/**
 * How long a manual Pro grant lasts.
 *
 * One month means the same day next month, not 30 days: a grant made on the 5th
 * ends on the 5th, which is what the applicant will read on their plan card. The
 * only wrinkle is a source day that the target month does not have — `setMonth`
 * alone turns 31 January into 3 March — so the day is clamped to the target
 * month's last day.
 */
export function addOneMonth(from: Date): Date {
  const end = new Date(from.getTime());
  const day = end.getUTCDate();
  // Move to the 1st first, so the month arithmetic cannot overflow, then clamp.
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const lastDay = new Date(
    Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0),
  ).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  return end;
}
