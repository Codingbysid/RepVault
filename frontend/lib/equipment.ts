import { supabase } from "@/lib/supabase";
export {
  normalizeEquipment,
  isBodyweight,
  buildEquipmentSet,
  getMissingGear,
  hasRequiredGear,
} from "./equipment-rules";

/**
 * Load the user's saved equipment pantry from Supabase.
 * - If the user has saved rows, return only those with is_available = true (even if empty).
 * - If the user has never configured a pantry yet (0 rows), default to ["Bodyweight"].
 */
export async function fetchUserEquipment(userId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("user_equipment")
    .select("equipment_name, is_available")
    .eq("user_id", userId);

  if (error) {
    throw new Error(error.message);
  }

  if (!data || data.length === 0) {
    return ["Bodyweight"];
  }

  return data.filter((row) => row.is_available).map((row) => row.equipment_name);
}
