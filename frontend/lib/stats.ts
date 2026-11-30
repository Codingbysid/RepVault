import { toLocalDateKey } from "./streak";
export { computeStreakDays } from "./streak";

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
    const key = toLocalDateKey(d);
    countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1);
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const result: number[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    result.push(countsByDay.get(toLocalDateKey(d)) ?? 0);
  }
  return result;
}
