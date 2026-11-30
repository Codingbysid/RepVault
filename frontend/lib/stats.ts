function toLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function computeStreakDays(completedAtList: string[]): number {
  if (completedAtList.length === 0) return 0;

  const activeDays = new Set<string>();
  for (const iso of completedAtList) {
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) {
      activeDays.add(toLocalDayKey(d));
    }
  }

  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);

  if (!activeDays.has(toLocalDayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!activeDays.has(toLocalDayKey(cursor))) {
      return 0;
    }
  }

  let streak = 0;
  while (activeDays.has(toLocalDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function computeDailyCounts(
  completedAtList: string[],
  days: number
): number[] {
  if (completedAtList.length === 0) {
    return Array.from({ length: days }, () => 0);
  }
  const countsByDay = new Map<string, number>();
  for (const iso of completedAtList) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) continue;
    const key = toLocalDayKey(d);
    countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1);
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const result: number[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    result.push(countsByDay.get(toLocalDayKey(d)) ?? 0);
  }
  return result;
}
