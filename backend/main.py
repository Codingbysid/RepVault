import os
import urllib.parse
import tempfile
from typing import List, Optional
from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from google import genai
from google.genai import types
import yt_dlp

load_dotenv()

app = FastAPI(title="RepVault API")

allowed_origins = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
MODEL_ID = "gemini-2.5-flash"

# --- Pydantic Schemas ---

class ExerciseItem(BaseModel):
    name: str
    modality: str = Field(description="e.g. Strength & Hypertrophy, Power & Plyometrics, Mobility & Flexibility, Core & Stability, Conditioning / HIIT")
    movement_pattern: str = Field(description="e.g. Horizontal Push, Vertical Pull, Hinge / Posterior Chain, Squat / Quad, Hips & Ankles, Full Body")
    equipment_required: List[str] = Field(description="List of gear needed, e.g. ['Dumbbells', 'Bench'] or ['Bodyweight']")
    sets: int = 3
    reps: str = "8-12"
    rest_seconds: int = 60
    rpe: str = ""
    form_cues: List[str] = Field(default_factory=list)
    youtube_url: Optional[str] = None

class ExtractedWorkout(BaseModel):
    title: str
    modality: str
    estimated_minutes: int = 30
    exercises: List[ExerciseItem]

class ExtractUrlRequest(BaseModel):
    url: str

class SwapRequest(BaseModel):
    exercise: ExerciseItem
    available_equipment: List[str]

# --- Helpers ---

def build_youtube_fallback(exercise_name: str) -> str:
    q = urllib.parse.quote_plus(f"{exercise_name} proper form tutorial")
    return f"https://www.youtube.com/results?search_query={q}"

def ensure_youtube_links(workout: ExtractedWorkout) -> ExtractedWorkout:
    for ex in workout.exercises:
        if not ex.youtube_url:
            ex.youtube_url = build_youtube_fallback(ex.name)
    return workout

EXTRACTION_PROMPT = """
You are an expert strength, conditioning, and mobility coach.
Analyze the provided workout content (video, caption, or image) and extract a structured workout routine.
Rules:
1. Identify every distinct exercise shown or mentioned.
2. Assign an accurate modality and movement_pattern.
3. List exact equipment_required (use 'Bodyweight' if none).
4. Infer realistic sets, reps (as string like '8-10', '30s', '5/side'), and rest_seconds if not explicitly stated.
5. Provide 2-3 concise, actionable form_cues per exercise.
6. Leave youtube_url empty unless a specific YouTube link is present in the source.
"""

# --- Endpoints ---

@app.get("/health")
async def health():
    return {"status": "ok"}

@app.post("/api/extract/url", response_model=ExtractedWorkout)
async def extract_from_url(req: ExtractUrlRequest):
    """Extracts workout from an IG Reel, YouTube Short, or TikTok URL using yt-dlp + Gemini."""
    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            ydl_opts = {
                "format": "mp4/best[height<=480]",
                "outtmpl": os.path.join(tmpdir, "video.%(ext)s"),
                "quiet": True,
                "no_warnings": True,
            }
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(req.url, download=True)
                description = info.get("description", "")
                title = info.get("title", "")
                video_path = ydl.prepare_filename(info)

            uploaded_file = None
            try:
                uploaded_file = client.files.upload(file=video_path)

                response = client.models.generate_content(
                    model=MODEL_ID,
                    contents=[
                        uploaded_file,
                        f"Source Title: {title}\nCaption/Description: {description}\n\n{EXTRACTION_PROMPT}"
                    ],
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        response_schema=ExtractedWorkout,
                    ),
                )
            finally:
                if uploaded_file is not None:
                    try:
                        client.files.delete(name=uploaded_file.name)
                    except Exception:
                        pass

            parsed = ExtractedWorkout.model_validate_json(response.text)
            return ensure_youtube_links(parsed)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Extraction failed: {str(e)}")


@app.post("/api/extract/image", response_model=ExtractedWorkout)
async def extract_from_image(file: UploadFile = File(...)):
    """Extracts workout from a screenshot or whiteboard photo."""
    try:
        img_bytes = await file.read()
        response = client.models.generate_content(
            model=MODEL_ID,
            contents=[
                types.Part.from_bytes(data=img_bytes, mime_type=file.content_type or "image/jpeg"),
                EXTRACTION_PROMPT,
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ExtractedWorkout,
            ),
        )
        parsed = ExtractedWorkout.model_validate_json(response.text)
        return ensure_youtube_links(parsed)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Image extraction failed: {str(e)}")


@app.post("/api/swap", response_model=ExerciseItem)
async def swap_exercise(req: SwapRequest):
    """Swaps an exercise for a biomechanically similar one using only available equipment."""
    prompt = f"""
    The user wants to replace this exercise: {req.exercise.model_dump_json()}
    Their ONLY available equipment is: {req.available_equipment} (always assume Bodyweight is available).
    Suggest ONE biomechanically equivalent replacement exercise targeting the same movement pattern and stimulus.
    Return valid JSON matching the ExerciseItem schema. Leave youtube_url null.
    """
    try:
        response = client.models.generate_content(
            model=MODEL_ID,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ExerciseItem,
            ),
        )
        swapped = ExerciseItem.model_validate_json(response.text)
        if not swapped.youtube_url:
            swapped.youtube_url = build_youtube_fallback(swapped.name)
        return swapped
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Swap failed: {str(e)}")
