import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeEquipment,
  isBodyweight,
  getMissingGear,
  hasRequiredGear,
} from "./equipment-rules.ts";

test("normalizeEquipment trims and lowercases names", () => {
  assert.equal(normalizeEquipment("  Dumbbells "), "dumbbells");
  assert.equal(isBodyweight(" BodyWeight "), true);
  assert.equal(isBodyweight("Barbell"), false);
});

test("hasRequiredGear matches case-insensitively and always allows Bodyweight", () => {
  const pantry = ["dumbbells", "Bench"];
  assert.equal(hasRequiredGear(["Dumbbells", "BENCH", "Bodyweight"], pantry), true);
  assert.equal(hasRequiredGear(["Bodyweight"], []), true);
  assert.equal(hasRequiredGear([], []), true);
});

test("getMissingGear flags missing equipment when pantry only has Bodyweight", () => {
  const missing = getMissingGear(["Barbell", "Bench", "Bodyweight"], ["Bodyweight"]);
  assert.deepEqual(missing, ["Barbell", "Bench"]);
  assert.equal(hasRequiredGear(["Barbell", "Bench"], ["Bodyweight"]), false);
});
