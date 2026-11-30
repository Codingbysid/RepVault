import asyncio
import hashlib
import logging
import os
import tempfile
import threading
import time
import urllib.parse
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from typing import Deque, Dict, List, Optional, Tuple

import requests
import yt_dlp
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("repvault.api")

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

MODEL_ID = "gemini-2.5-flash"
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_VIDEO_BYTES = 50 * 1024 * 1024  # 50 MB
ALLOWED_MEDIA_HOSTS = (
    "instagram.com",
    "instagr.am",
    "youtube.com",
    "youtu.be",
    "tiktok.com",
)
ALLOWED_IMAGE_MIME_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/heic",
    "image/heif",
}

RATE_LIMIT_REQUESTS = int(os.getenv("RATE_LIMIT_REQUESTS", "15"))
RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("RATE_LIMIT_WINDOW_SECONDS", "600"))
TOKEN_CACHE_TTL_SECONDS = 60

_gemini_client: Optional[genai.Client] = None
_client_lock = threading.Lock()
_token_cache: Dict[str, Tuple[str, float]] = {}
_token_cache_lock = threading.Lock()
_rate_limit_buckets: Dict[str, Deque[float]] = defaultdict(deque)
_rate_limit_lock = threading.Lock()


def get_gemini_client() -> genai.Client:
    """Return a lazily initialized Gemini client."""
    global _gemini_client
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="AI service is not configured.",
        )
    with _client_lock:
        if _gemini_client is None:
            _gemini_client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(api_version="v1beta"),
            )
        return _gemini_client


def _verify_token_with_supabase(
    token: str, supabase_url: str, supabase_anon_key: str
) -> Optional[str]:
    """Validate a Supabase user JWT against /auth/v1/user."""
    url = f"{supabase_url.rstrip('/')}/auth/v1/user"
    try:
        resp = requests.get(
            url,
            headers={
                "Authorization": f"Bearer {token}",
                "apikey": supabase_anon_key,
            },
            timeout=10,
        )
    except requests.RequestException:
        logger.exception("Supabase auth verification request failed")
        raise HTTPException(
            status_code=503,
            detail="Authentication service unavailable.",
        )

    if resp.status_code != 200:
        return None
    payload = resp.json()
    return payload.get("id")


async def verify_supabase_user(
    authorization: Optional[str] = Header(default=None),
) -> str:
    """Authenticate requests using the caller's Supabase access token."""
    if os.getenv("ALLOW_UNAUTHENTICATED_DEV", "").lower() == "true":
        return "dev-user"

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Please sign in.",
        )

    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(
            status_code=401,
            detail="Invalid authentication token.",
        )

    supabase_url = os.getenv("SUPABASE_URL", "").strip()
    supabase_anon_key = os.getenv("SUPABASE_ANON_KEY", "").strip()
    if not supabase_url or not supabase_anon_key:
        logger.error("SUPABASE_URL or SUPABASE_ANON_KEY is not configured")
        raise HTTPException(
            status_code=503,
            detail="Server authentication is not configured.",
        )

    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = time.monotonic()
    with _token_cache_lock:
        cached = _token_cache.get(token_hash)
        if cached and cached[1] > now:
            return cached[0]

    user_id = await asyncio.to_thread(
        _verify_token_with_supabase, token, supabase_url, supabase_anon_key
    )
    if not user_id:
        raise HTTPException(
            status_code=401,
            detail="Session expired or invalid. Please sign in again.",
        )

    with _token_cache_lock:
        _token_cache[token_hash] = (user_id, now + TOKEN_CACHE_TTL_SECONDS)

    return user_id


async def enforce_rate_limit(
    user_id: str = Depends(verify_supabase_user),
) -> str:
    """Enforce a per-user sliding-window rate limit on AI routes."""
    now = time.monotonic()
    cutoff = now - RATE_LIMIT_WINDOW_SECONDS

    with _rate_limit_lock:
        bucket = _rate_limit_buckets[user_id]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

        if len(bucket) >= RATE_LIMIT_REQUESTS:
            retry_after = max(1, int(bucket[0] + RATE_LIMIT_WINDOW_SECONDS - now))
            raise HTTPException(
                status_code=429,
                detail="Rate limit exceeded. Please wait before trying again.",
                headers={"Retry-After": str(retry_after)},
            )

        bucket.append(now)

    return user_id


# --- Pydantic Schemas ---


class ExerciseItem(BaseModel):
    name: str
    modality: str = Field(
        description="e.g. Strength & Hypertrophy, Power & Plyometrics, Mobility & Flexibility, Core & Stability, Conditioning / HIIT"
    )
    movement_pattern: str = Field(
        description="e.g. Horizontal Push, Vertical Pull, Hinge / Posterior Chain, Squat / Quad, Hips & Ankles, Full Body"
    )
    equipment_required: List[str] = Field(
        description="List of gear needed, e.g. ['Dumbbells', 'Bench'] or ['Bodyweight']"
    )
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


class TextExtractRequest(BaseModel):
    text: str
    source_url: Optional[str] = None


class SwapRequest(BaseModel):
    exercise: ExerciseItem
    available_equipment: List[str]


# --- Helpers ---


def validate_media_url(raw_url: str) -> str:
    """Ensure the URL uses http(s) and points to an allowed fitness video host."""
    cleaned = raw_url.strip()
    parsed = urllib.parse.urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="Invalid media URL.")
    if parsed.username or parsed.password:
        raise HTTPException(status_code=400, detail="Invalid media URL.")

    host = parsed.hostname.lower().rstrip(".")
    if not any(
        host == allowed or host.endswith(f".{allowed}")
        for allowed in ALLOWED_MEDIA_HOSTS
    ):
        raise HTTPException(
            status_code=400,
            detail="Only Instagram, YouTube, and TikTok URLs are supported.",
        )

    return cleaned


def validate_image_upload(content_type: Optional[str], img_bytes: bytes) -> str:
    """Validate uploaded screenshot size, content type, and magic header."""
    if not img_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")
    if len(img_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Image exceeds the 10 MB size limit.",
        )

    mime = (content_type or "").split(";")[0].strip().lower()
    if mime and mime not in ALLOWED_IMAGE_MIME_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Upload a JPEG, PNG, WebP, GIF, or HEIC image.",
        )

    is_jpeg = img_bytes.startswith(b"\xff\xd8\xff")
    is_png = img_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    is_gif = img_bytes.startswith((b"GIF87a", b"GIF89a"))
    is_webp = len(img_bytes) >= 12 and img_bytes[:4] == b"RIFF" and img_bytes[8:12] == b"WEBP"
    is_heif = len(img_bytes) >= 12 and img_bytes[4:8] == b"ftyp"

    if not (is_jpeg or is_png or is_gif or is_webp or is_heif):
        raise HTTPException(
            status_code=400,
            detail="Invalid image file.",
        )

    if mime == "image/jpg":
        return "image/jpeg"
    if mime:
        return mime
    if is_png:
        return "image/png"
    if is_webp:
        return "image/webp"
    if is_gif:
        return "image/gif"
    if is_heif:
        return "image/heic"
    return "image/jpeg"


def resolve_youtube_tutorial(exercise_name: str) -> str:
    """Resolves one real YouTube form video URL via yt-dlp metadata search, falling back to search URL."""
    fallback = f"https://www.youtube.com/results?search_query={urllib.parse.quote_plus(f'{exercise_name} proper form tutorial')}"
    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "extract_flat": True,
        "skip_download": True,
        "socket_timeout": 6,
    }
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(
                f"ytsearch1:{exercise_name} proper form tutorial",
                download=False,
            )
            entries = (info or {}).get("entries") or []
            if entries and entries[0].get("id"):
                return f"https://www.youtube.com/watch?v={entries[0]['id']}"
    except Exception:
        pass
    return fallback


def ensure_youtube_links(workout: ExtractedWorkout) -> ExtractedWorkout:
    missing = [ex for ex in workout.exercises if not ex.youtube_url]
    if not missing:
        return workout
    with ThreadPoolExecutor(max_workers=min(5, len(missing))) as pool:
        resolved = list(pool.map(lambda ex: resolve_youtube_tutorial(ex.name), missing))
    for ex, url in zip(missing, resolved):
        ex.youtube_url = url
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


def _download_video_sync(url: str, tmpdir: str) -> Tuple[str, str, str]:
    ydl_opts = {
        "format": "mp4/best[height<=480]",
        "outtmpl": os.path.join(tmpdir, "video.%(ext)s"),
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "max_filesize": MAX_VIDEO_BYTES,
        "socket_timeout": 30,
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=True)
        description = info.get("description", "") or ""
        title = info.get("title", "") or ""
        video_path = ydl.prepare_filename(info)
    return video_path, title, description


def _extract_video_with_gemini_sync(
    client: genai.Client, video_path: str, title: str, description: str
) -> ExtractedWorkout:
    uploaded_file = None
    try:
        uploaded_file = client.files.upload(file=video_path)
        response = client.models.generate_content(
            model=MODEL_ID,
            contents=[
                uploaded_file,
                f"Source Title: {title}\nCaption/Description: {description}\n\n{EXTRACTION_PROMPT}",
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ExtractedWorkout,
            ),
        )
        return ExtractedWorkout.model_validate_json(response.text)
    finally:
        if uploaded_file is not None:
            try:
                client.files.delete(name=uploaded_file.name)
            except Exception:
                logger.warning("Failed to delete temporary Gemini file", exc_info=True)


def _extract_image_with_gemini_sync(
    client: genai.Client, img_bytes: bytes, mime_type: str
) -> ExtractedWorkout:
    response = client.models.generate_content(
        model=MODEL_ID,
        contents=[
            types.Part.from_bytes(data=img_bytes, mime_type=mime_type),
            EXTRACTION_PROMPT,
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=ExtractedWorkout,
        ),
    )
    return ExtractedWorkout.model_validate_json(response.text)


def _extract_text_with_gemini_sync(
    client: genai.Client, caption: str
) -> ExtractedWorkout:
    response = client.models.generate_content(
        model=MODEL_ID,
        contents=[
            EXTRACTION_PROMPT,
            f"Extract the structured workout from this caption / text:\n\n{caption}",
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=ExtractedWorkout,
            temperature=0.2,
        ),
    )
    return ExtractedWorkout.model_validate_json(response.text)


def _swap_with_gemini_sync(client: genai.Client, prompt: str) -> ExerciseItem:
    response = client.models.generate_content(
        model=MODEL_ID,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=ExerciseItem,
        ),
    )
    return ExerciseItem.model_validate_json(response.text)


# --- Endpoints ---


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/api/extract/url", response_model=ExtractedWorkout)
async def extract_from_url(
    req: ExtractUrlRequest,
    _user_id: str = Depends(enforce_rate_limit),
):
    """Extracts workout from an IG Reel, YouTube Short, or TikTok URL using yt-dlp + Gemini."""
    clean_url = validate_media_url(req.url)
    client = get_gemini_client()

    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            video_path, title, description = await asyncio.to_thread(
                _download_video_sync, clean_url, tmpdir
            )
            parsed = await asyncio.to_thread(
                _extract_video_with_gemini_sync, client, video_path, title, description
            )
            return await asyncio.to_thread(ensure_youtube_links, parsed)
    except HTTPException:
        raise
    except yt_dlp.utils.DownloadError:
        logger.warning("yt-dlp download failed for URL %s", clean_url, exc_info=True)
        raise HTTPException(
            status_code=422,
            detail="Could not download media from that link. Try another link or upload a screenshot instead.",
        )
    except Exception:
        logger.exception("URL extraction failed")
        raise HTTPException(
            status_code=500,
            detail="Workout extraction failed. Please try again.",
        )


@app.post("/api/extract/image", response_model=ExtractedWorkout)
async def extract_from_image(
    file: UploadFile = File(...),
    _user_id: str = Depends(enforce_rate_limit),
):
    """Extracts workout from a screenshot or whiteboard photo."""
    img_bytes = await file.read(MAX_IMAGE_BYTES + 1)
    mime_type = validate_image_upload(file.content_type, img_bytes)
    client = get_gemini_client()

    try:
        parsed = await asyncio.to_thread(
            _extract_image_with_gemini_sync, client, img_bytes, mime_type
        )
        return await asyncio.to_thread(ensure_youtube_links, parsed)
    except HTTPException:
        raise
    except Exception:
        logger.exception("Image extraction failed")
        raise HTTPException(
            status_code=500,
            detail="Image extraction failed. Please try again.",
        )


@app.post("/api/extract/text", response_model=ExtractedWorkout)
async def extract_from_text(
    req: TextExtractRequest,
    _user_id: str = Depends(enforce_rate_limit),
):
    """Extracts workout from pasted caption or workout text."""
    caption = req.text.strip()
    if len(caption) < 10:
        raise HTTPException(
            status_code=400,
            detail="Please paste more workout text or caption details.",
        )
    if len(caption) > 10000:
        raise HTTPException(
            status_code=400,
            detail="Caption text is too long (max 10,000 characters).",
        )

    client = get_gemini_client()
    try:
        parsed = await asyncio.to_thread(
            _extract_text_with_gemini_sync, client, caption
        )
        return await asyncio.to_thread(ensure_youtube_links, parsed)
    except HTTPException:
        raise
    except Exception:
        logger.exception("Text extraction failed")
        raise HTTPException(
            status_code=500,
            detail="Text extraction failed. Please try again.",
        )


@app.post("/api/swap", response_model=ExerciseItem)
async def swap_exercise(
    req: SwapRequest,
    _user_id: str = Depends(enforce_rate_limit),
):
    """Swaps an exercise for a biomechanically similar one using only available equipment."""
    prompt = f"""
    The user wants to replace this exercise: {req.exercise.model_dump_json()}
    Their ONLY available equipment is: {req.available_equipment} (always assume Bodyweight is available).
    Suggest ONE biomechanically equivalent replacement exercise targeting the same movement pattern and stimulus.
    Return valid JSON matching the ExerciseItem schema. Leave youtube_url null.
    """
    client = get_gemini_client()

    try:
        swapped = await asyncio.to_thread(_swap_with_gemini_sync, client, prompt)
        if not swapped.youtube_url:
            swapped.youtube_url = await asyncio.to_thread(
                resolve_youtube_tutorial, swapped.name
            )
        return swapped
    except HTTPException:
        raise
    except Exception:
        logger.exception("Exercise swap failed")
        raise HTTPException(
            status_code=500,
            detail="Smart swap failed. Please try again.",
        )
