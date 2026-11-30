export interface ExerciseLastLog {
  logged_sets: number | null;
  logged_reps: string | null;
  logged_weight: string | null;
  completed_at: string;
}

export interface Exercise {
  id: string;
  name: string;
  modality: string;
  movement_pattern: string;
  equipment_required: string[];
  sets: number;
  reps: string;
  weight_target?: string;
  rest_seconds: number;
  rpe?: string;
  form_cues: string[];
  youtube_url: string;
  completed?: boolean;
  session_notes?: string;
  last_log?: ExerciseLastLog | null;
}

export interface Workout {
  id: string;
  title: string;
  modality: string;
  estimated_minutes: number;
  source_url?: string;
  exercises: Exercise[];
}

export const ALL_MODALITIES = [
  "All",
  "Strength & Hypertrophy",
  "Power & Plyometrics",
  "Mobility & Flexibility",
  "Core & Stability",
  "Conditioning / HIIT",
  "Warm-up & Activation",
  "Prehab & Rehab",
];

export const DEFAULT_EQUIPMENT = [
  "Bodyweight",
  "Dumbbells",
  "Barbell",
  "Kettlebell",
  "Bench",
  "Pull-up Bar",
  "Landmine",
  "Cables",
  "Resistance Bands",
  "Machines",
];
