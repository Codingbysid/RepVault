export function toLocalDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function computeStreakDays(completedAtDates: string[]): number {
  if (completedAtDates.length === 0) return 0;

  const uniqueDays = new Set(completedAtDates.map((d) => toLocalDateKey(d)));
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);

  // If nothing logged today yet, check if yesterday keeps the streak alive
  if (!uniqueDays.has(toLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!uniqueDays.has(toLocalDateKey(cursor))) return 0;
  }

  let streak = 0;
  while (uniqueDays.has(toLocalDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
