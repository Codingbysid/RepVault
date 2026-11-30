export function normalizeEquipment(name: string): string {
  return name.trim().toLowerCase();
}

export function isBodyweight(name: string): boolean {
  return normalizeEquipment(name) === "bodyweight";
}

export function buildEquipmentSet(availableEquipment: string[]): Set<string> {
  return new Set(
    availableEquipment.map(normalizeEquipment).filter(Boolean)
  );
}

export function getMissingGear(
  equipmentRequired: string[] | undefined,
  availableEquipment: string[]
): string[] {
  if (!equipmentRequired || equipmentRequired.length === 0) return [];
  const availableSet = buildEquipmentSet(availableEquipment);
  return equipmentRequired.filter((eq) => {
    const norm = normalizeEquipment(eq);
    return norm !== "" && norm !== "bodyweight" && !availableSet.has(norm);
  });
}

export function hasRequiredGear(
  equipmentRequired: string[] | undefined,
  availableEquipment: string[]
): boolean {
  return getMissingGear(equipmentRequired, availableEquipment).length === 0;
}
