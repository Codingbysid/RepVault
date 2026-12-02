import asyncio
import base64
import binascii
import hashlib
import json
import logging
import os
import re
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
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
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
# Coach stays on Flash. Neon is paid-only and about 4x the token price.
CHAT_MODEL = os.getenv("CHAT_MODEL", "gemini-3.8-flash")
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_CHAT_IMAGES = 4
MAX_CHAT_MESSAGE_CHARS = 4_000
MAX_CHAT_HISTORY_CHARS = 40_000
MAX_CHAT_CONTEXT_CHARS = 80_000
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
GUEST_EXTRACT_LIMIT = int(os.getenv("GUEST_EXTRACT_LIMIT", "1"))
GUEST_EXTRACT_WINDOW_SECONDS = int(os.getenv("GUEST_EXTRACT_WINDOW_SECONDS", "86400"))
TOKEN_CACHE_TTL_SECONDS = 60

_gemini_client: Optional[genai.Client] = None
_client_lock = threading.Lock()
_token_cache: Dict[str, Tuple[str, float]] = {}
_token_cache_lock = threading.Lock()
_rate_limit_buckets: Dict[str, Deque[float]] = defaultdict(deque)
_guest_rate_limit_buckets: Dict[str, Deque[float]] = defaultdict(deque)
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
        _prune_buckets(_rate_limit_buckets, cutoff)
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


def _prune_buckets(buckets: Dict[str, Deque[float]], cutoff: float) -> None:
    """Drop expired/empty buckets so memory doesn't grow unbounded. Call under lock."""
    if len(buckets) < 500:
        return
    for key in [k for k, b in buckets.items() if not b or b[-1] <= cutoff]:
        del buckets[key]


def _get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        # Rightmost entry is appended by the trusted proxy; leftmost is client-controlled.
        last = forwarded.split(",")[-1].strip()
        if last:
            return last
    return (request.client.host if request.client else None) or "unknown"


async def enforce_extract_rate_limit(
    request: Request,
    authorization: Optional[str] = Header(default=None),
) -> str:
    """Allow authenticated users normal quota, or 1 free guest extraction per IP."""
    if authorization or os.getenv("ALLOW_UNAUTHENTICATED_DEV", "").lower() == "true":
        user_id = await verify_supabase_user(authorization)
        return await enforce_rate_limit(user_id)

    client_ip = _get_client_ip(request)
    now = time.monotonic()
    cutoff = now - GUEST_EXTRACT_WINDOW_SECONDS

    with _rate_limit_lock:
        _prune_buckets(_guest_rate_limit_buckets, cutoff)
        bucket = _guest_rate_limit_buckets[client_ip]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

        if len(bucket) >= GUEST_EXTRACT_LIMIT:
            raise HTTPException(
                status_code=401,
                detail="You've used your free guest extraction. Sign in or create a free account to extract more workouts.",
            )

        bucket.append(now)

    return f"guest:{client_ip}"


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


class ChatCoachResponse(BaseModel):
    reply: str
    proposed_workout: Optional[ExtractedWorkout] = None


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


COACH_SYSTEM_PROMPT = """
You are RepVault Coach, a concise, practical strength and conditioning coach with the user's RepVault account in front of you:
- Their available gym equipment pantry
- Their saved workouts and exercises
- Their recent logged sets, weights, reps, and session notes

Rules:
1. Respect their available equipment unless they explicitly ask for something else.
2. When they ask to build a workout from their saved exercises, prioritize exercises already in their library.
3. When they attach screenshots, extract the exercises and adapt them to their equipment and goal.
4. Populate proposed_workout only when they ask you to create, modify, or build a workout or plan. For general questions or advice, set proposed_workout to null.
5. Keep reply clear, structured, and actionable.
6. Leave youtube_url empty.
"""


def _parse_chat_payload(
    history_json: str, user_context_json: str
) -> Tuple[List[dict], dict]:
    """Parse and bound the account context the client sends with a coach turn."""
    if len(history_json) > MAX_CHAT_HISTORY_CHARS or len(user_context_json) > MAX_CHAT_CONTEXT_CHARS:
        raise HTTPException(status_code=413, detail="Chat context is too large.")

    try:
        history = json.loads(history_json)
        user_context = json.loads(user_context_json)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload.")

    if not isinstance(history, list) or not isinstance(user_context, dict):
        raise HTTPException(status_code=400, detail="Invalid JSON payload.")

    trimmed: List[dict] = []
    for item in history[-10:]:
        if not isinstance(item, dict):
            continue
        role = item.get("role")
        content = item.get("content")
        if role not in ("user", "assistant") or not isinstance(content, str):
            continue
        trimmed.append({"role": role, "content": content[:2_000]})
    return trimmed, user_context


def _coach_with_gemini_sync(
    client: genai.Client, contents: list
) -> ChatCoachResponse:
    # Gemini 3.x+ rejects temperature on GenerateContentConfig.
    response = client.models.generate_content(
        model=CHAT_MODEL,
        contents=contents,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=ChatCoachResponse,
        ),
    )
    return ChatCoachResponse.model_validate_json(response.text)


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


def _is_instagram_url(raw_url: str) -> bool:
    host = (urllib.parse.urlparse(raw_url).hostname or "").lower().rstrip(".")
    return host == "instagram.com" or host.endswith(".instagram.com") or host == "instagr.am" or host.endswith(".instagr.am")


def _write_ig_cookiefile(tmpdir: str) -> Optional[str]:
    b64_val = os.getenv("IG_COOKIES_B64", "").strip()
    if not b64_val:
        return None
    try:
        decoded = base64.b64decode(b64_val, validate=True)
    except (binascii.Error, ValueError):
        logger.warning("IG_COOKIES_B64 is not valid base64; ignoring")
        return None
    if not decoded.strip():
        return None
    cookie_path = os.path.join(tmpdir, "ig_cookies.txt")
    with open(cookie_path, "wb") as f:
        f.write(decoded)
    return cookie_path


_WORKOUT_HINT_RE = re.compile(
    r"(\b\d+\s*[x×]\s*\d+|\bsets?\b|\breps?\b|\bsec(?:onds?)?\b|\bmin(?:utes?)?\b|\brounds?\b|\bworkout\b|\bsquat|\bpress|\bpull|\bcurl|\blunge|\bplank|\bdeadlift|\brow\b|\bpush-?up)",
    re.IGNORECASE,
)


def _caption_has_workout_details(description: str) -> bool:
    cleaned = (description or "").strip()
    return len(cleaned) >= 80 and bool(_WORKOUT_HINT_RE.search(cleaned))


def _extract_metadata_sync(
    url: str, cookiefile: Optional[str] = None
) -> Tuple[str, str, Optional[str]]:
    ydl_opts: Dict[str, object] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "skip_download": True,
        "socket_timeout": 20,
    }
    if cookiefile:
        ydl_opts["cookiefile"] = cookiefile
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=False)
        description = (info or {}).get("description", "") or ""
        title = (info or {}).get("title", "") or ""
        thumbnail = (info or {}).get("thumbnail") or None
    return title, description, thumbnail


def _download_video_sync(
    url: str, tmpdir: str, cookiefile: Optional[str] = None
) -> Tuple[str, str, str]:
    ydl_opts: Dict[str, object] = {
        "format": "mp4/best[height<=480]",
        "outtmpl": os.path.join(tmpdir, "video.%(ext)s"),
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "max_filesize": MAX_VIDEO_BYTES,
        "socket_timeout": 30,
    }
    if cookiefile:
        ydl_opts["cookiefile"] = cookiefile
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=True)
        description = info.get("description", "") or ""
        title = info.get("title", "") or ""
        video_path = ydl.prepare_filename(info)
    return video_path, title, description


def _fetch_instagram_via_apify_sync(url: str) -> Tuple[str, Optional[str]]:
    token = os.getenv("APIFY_API_TOKEN", "").strip()
    if not token:
        raise RuntimeError("APIFY_API_TOKEN is not configured")
    actor_id = os.getenv("APIFY_IG_ACTOR_ID", "apify/instagram-scraper").strip()
    actor_slug = actor_id.replace("/", "~")
    endpoint = f"https://api.apify.com/v2/acts/{actor_slug}/run-sync-get-dataset-items"
    resp = requests.post(
        endpoint,
        params={"token": token},
        json={
            "directUrls": [url],
            "resultsType": "posts",
            "resultsLimit": 1,
        },
        timeout=45,
    )
    resp.raise_for_status()
    items = resp.json()
    if not isinstance(items, list) or not items:
        return "", None
    item = items[0] if isinstance(items[0], dict) else {}
    caption = (item.get("caption") or item.get("alt") or "").strip()
    display_url = item.get("displayUrl") or None
    if not display_url and isinstance(item.get("images"), list) and item["images"]:
        display_url = item["images"][0]
    return caption, display_url


ALLOWED_IMAGE_HOST_SUFFIXES = ("cdninstagram.com", "fbcdn.net", "apifyusercontent.com")


def _download_image_bytes_sync(image_url: str) -> Tuple[bytes, str]:
    parsed = urllib.parse.urlparse(image_url)
    host = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme != "https" or not any(
        host == suffix or host.endswith(f".{suffix}")
        for suffix in ALLOWED_IMAGE_HOST_SUFFIXES
    ):
        raise ValueError("Image host not allowed")
    resp = requests.get(image_url, timeout=15, allow_redirects=False)
    resp.raise_for_status()
    img_bytes = resp.content
    if len(img_bytes) > MAX_IMAGE_BYTES:
        raise ValueError("Remote image exceeds max size limit")
    mime_type = validate_image_upload(resp.headers.get("content-type"), img_bytes)
    return img_bytes, mime_type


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
    client: genai.Client, img_bytes: bytes, mime_type: str, extra_caption: str = ""
) -> ExtractedWorkout:
    prompt = EXTRACTION_PROMPT
    if extra_caption.strip():
        prompt = f"Post Caption:\n{extra_caption.strip()}\n\n{EXTRACTION_PROMPT}"
    response = client.models.generate_content(
        model=MODEL_ID,
        contents=[
            types.Part.from_bytes(data=img_bytes, mime_type=mime_type),
            prompt,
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


URL_CACHE_TTL_SECONDS = 600
URL_CACHE_MAX_ENTRIES = 100
_url_cache: Dict[str, Tuple[float, ExtractedWorkout]] = {}
_url_cache_lock = threading.Lock()


def _url_cache_get(url: str) -> Optional[ExtractedWorkout]:
    with _url_cache_lock:
        entry = _url_cache.get(url)
        if entry and entry[0] > time.monotonic():
            return entry[1].model_copy(deep=True)
        _url_cache.pop(url, None)
    return None


def _url_cache_set(url: str, workout: ExtractedWorkout) -> None:
    with _url_cache_lock:
        if len(_url_cache) >= URL_CACHE_MAX_ENTRIES:
            now = time.monotonic()
            for key in [k for k, (exp, _) in _url_cache.items() if exp <= now]:
                del _url_cache[key]
            if len(_url_cache) >= URL_CACHE_MAX_ENTRIES:
                _url_cache.pop(next(iter(_url_cache)))
        _url_cache[url] = (
            time.monotonic() + URL_CACHE_TTL_SECONDS,
            workout.model_copy(deep=True),
        )


@app.post("/api/extract/url", response_model=ExtractedWorkout)
async def extract_from_url(
    req: ExtractUrlRequest,
    _user_id: str = Depends(enforce_extract_rate_limit),
):
    """Extracts workout from a URL, with a short-lived cache for repeat links."""
    clean_url = validate_media_url(req.url)
    cached = _url_cache_get(clean_url)
    if cached:
        return cached
    result = await _extract_url_uncached(clean_url)
    _url_cache_set(clean_url, result)
    return result


async def _extract_url_uncached(clean_url: str) -> ExtractedWorkout:
    """Extracts workout from an IG Reel/Post, YouTube Short, or TikTok URL."""
    client = get_gemini_client()
    is_ig = _is_instagram_url(clean_url)

    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            cookiefile = _write_ig_cookiefile(tmpdir) if is_ig else None

            if is_ig:
                # Tier 1: Fetch Instagram metadata/caption first using cookies (zero video bytes)
                try:
                    title, description, _thumb = await asyncio.to_thread(
                        _extract_metadata_sync, clean_url, cookiefile
                    )
                    if _caption_has_workout_details(description):
                        caption_payload = (
                            f"Source Title: {title}\n\n{description}".strip()
                            if title
                            else description.strip()
                        )
                        parsed = await asyncio.to_thread(
                            _extract_text_with_gemini_sync, client, caption_payload
                        )
                        return await asyncio.to_thread(ensure_youtube_links, parsed)
                except yt_dlp.utils.DownloadError:
                    logger.info("IG metadata-first failed for %s; trying video/Apify", clean_url)
                except Exception:
                    logger.warning("IG metadata check failed for %s", clean_url, exc_info=True)

            # Tier 2: Download video (with IG cookies when Instagram) and analyze with Gemini
            try:
                video_path, title, description = await asyncio.to_thread(
                    _download_video_sync, clean_url, tmpdir, cookiefile
                )
                parsed = await asyncio.to_thread(
                    _extract_video_with_gemini_sync, client, video_path, title, description
                )
                return await asyncio.to_thread(ensure_youtube_links, parsed)
            except yt_dlp.utils.DownloadError:
                if not is_ig or not os.getenv("APIFY_API_TOKEN", "").strip():
                    raise
                logger.info("yt-dlp failed for IG URL %s; falling back to Apify", clean_url)

                # Tier 3: Apify instagram-scraper fallback
                apify_fail = HTTPException(
                    status_code=422,
                    detail="Could not extract workout content from that Instagram post. Try uploading a screenshot or pasting the caption.",
                )
                try:
                    caption, display_url = await asyncio.to_thread(
                        _fetch_instagram_via_apify_sync, clean_url
                    )
                except (requests.RequestException, ValueError, RuntimeError):
                    logger.warning("Apify fallback failed for %s", clean_url, exc_info=True)
                    raise apify_fail
                if _caption_has_workout_details(caption):
                    parsed = await asyncio.to_thread(
                        _extract_text_with_gemini_sync, client, caption
                    )
                    return await asyncio.to_thread(ensure_youtube_links, parsed)
                if display_url:
                    try:
                        img_bytes, mime_type = await asyncio.to_thread(
                            _download_image_bytes_sync, display_url
                        )
                    except (requests.RequestException, ValueError, HTTPException):
                        logger.warning("Apify image fetch failed for %s", clean_url, exc_info=True)
                        raise apify_fail
                    parsed = await asyncio.to_thread(
                        _extract_image_with_gemini_sync,
                        client,
                        img_bytes,
                        mime_type,
                        caption,
                    )
                    return await asyncio.to_thread(ensure_youtube_links, parsed)
                if len(caption) >= 15:
                    parsed = await asyncio.to_thread(
                        _extract_text_with_gemini_sync, client, caption
                    )
                    return await asyncio.to_thread(ensure_youtube_links, parsed)

                raise HTTPException(
                    status_code=422,
                    detail="Could not extract workout content from that Instagram post. Try uploading a screenshot or pasting the caption.",
                )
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
    _user_id: str = Depends(enforce_extract_rate_limit),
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
    _user_id: str = Depends(enforce_extract_rate_limit),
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


@app.post("/api/chat", response_model=ChatCoachResponse)
async def coach_chat(
    message: str = Form(""),
    history_json: str = Form("[]"),
    user_context_json: str = Form("{}"),
    files: Optional[List[UploadFile]] = File(default=None),
    _user_id: str = Depends(enforce_rate_limit),
):
    """Account-aware coach. Requires a signed-in user. Returns a reply and an optional workout."""
    text = message.strip()
    uploads = files or []
    if not text and not uploads:
        raise HTTPException(status_code=400, detail="Send a message or a screenshot.")
    if len(text) > MAX_CHAT_MESSAGE_CHARS:
        raise HTTPException(status_code=400, detail="Message is too long.")
    if len(uploads) > MAX_CHAT_IMAGES:
        raise HTTPException(
            status_code=400,
            detail=f"Attach at most {MAX_CHAT_IMAGES} screenshots.",
        )

    history, user_context = _parse_chat_payload(history_json, user_context_json)

    contents: list = [
        COACH_SYSTEM_PROMPT,
        f"USER ACCOUNT CONTEXT:\n{json.dumps(user_context)}",
    ]
    if history:
        formatted_history = "\n".join(
            f"{item['role'].upper()}: {item['content']}" for item in history
        )
        contents.append(f"RECENT CONVERSATION:\n{formatted_history}")
    contents.append(f"USER MESSAGE:\n{text or 'Build a workout plan from these screenshots.'}")

    for upload in uploads:
        raw = await upload.read(MAX_IMAGE_BYTES + 1)
        mime_type = validate_image_upload(upload.content_type, raw)
        contents.append(types.Part.from_bytes(data=raw, mime_type=mime_type))

    client = get_gemini_client()
    try:
        result = await asyncio.to_thread(_coach_with_gemini_sync, client, contents)
        if result.proposed_workout:
            result.proposed_workout = await asyncio.to_thread(
                ensure_youtube_links, result.proposed_workout
            )
        return result
    except HTTPException:
        raise
    except Exception:
        logger.exception("Coach chat failed")
        raise HTTPException(
            status_code=500,
            detail="Coach chat failed. Please try again.",
        )
