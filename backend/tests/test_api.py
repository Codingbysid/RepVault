import json
import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

# Ensure test defaults before importing main
os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SUPABASE_ANON_KEY", "test-anon-key")
os.environ.setdefault("GEMINI_API_KEY", "test-gemini-key")
os.environ["ALLOW_UNAUTHENTICATED_DEV"] = "false"

import main  # noqa: E402


class RepVaultApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)
        main._token_cache.clear()
        main._rate_limit_buckets.clear()
        main._guest_rate_limit_buckets.clear()
        main._url_cache.clear()

    def test_health_is_public(self):
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {"status": "ok"})

    @patch(
        "main.resolve_youtube_tutorial",
        return_value="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    )
    @patch("main._extract_text_with_gemini_sync")
    def test_guest_gets_one_free_extraction_and_swap_requires_auth(
        self, mock_extract_text, _mock_yt
    ):
        mock_extract_text.return_value = main.ExtractedWorkout(
            title="Quick Leg Day",
            modality="Strength & Hypertrophy",
            estimated_minutes=30,
            exercises=[
                main.ExerciseItem(
                    name="Goblet Squat",
                    modality="Strength & Hypertrophy",
                    movement_pattern="Squat / Quad",
                    equipment_required=["Dumbbells"],
                    sets=3,
                    reps="10",
                    rest_seconds=60,
                    form_cues=["Keep chest tall"],
                )
            ],
        )

        # First unauthenticated extraction succeeds as guest trial
        r1 = self.client.post(
            "/api/extract/text",
            json={"text": "Goblet Squats 3x10, Lunges 3x12"},
            headers={"X-Forwarded-For": "203.0.113.10"},
        )
        self.assertEqual(r1.status_code, 200)

        # Second unauthenticated extraction from same IP is blocked with 401
        r2 = self.client.post(
            "/api/extract/text",
            json={"text": "Bench Press 3x10, Rows 3x12"},
            headers={"X-Forwarded-For": "203.0.113.10"},
        )
        self.assertEqual(r2.status_code, 401)

        # Smart Swap always requires authentication
        res_swap = self.client.post(
            "/api/swap",
            json={
                "exercise": {
                    "name": "Barbell Row",
                    "modality": "Strength & Hypertrophy",
                    "movement_pattern": "Horizontal Pull",
                    "equipment_required": ["Barbell"],
                    "sets": 3,
                    "reps": "8-10",
                    "rest_seconds": 60,
                    "rpe": "",
                    "form_cues": [],
                },
                "available_equipment": ["Bodyweight", "Dumbbells"],
            },
        )
        self.assertEqual(res_swap.status_code, 401)

    @patch("main._verify_token_with_supabase", return_value="user-ig")
    @patch(
        "main.resolve_youtube_tutorial",
        return_value="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    )
    @patch("main._extract_text_with_gemini_sync")
    @patch(
        "main._fetch_instagram_via_apify_sync",
        return_value=(
            "Full Upper Body Session: 1. Dumbbell Bench Press 4x10 2. Pull-ups 4x8 3. Lateral Raises 3x15",
            None,
        ),
    )
    @patch(
        "main._download_video_sync",
        side_effect=main.yt_dlp.utils.DownloadError("Login required"),
    )
    @patch(
        "main._extract_metadata_sync",
        side_effect=main.yt_dlp.utils.DownloadError("Login required"),
    )
    def test_instagram_falls_back_to_apify_on_ytdlp_failure(
        self,
        _mock_meta,
        _mock_dl,
        mock_apify,
        mock_extract_text,
        _mock_yt,
        _mock_verify,
    ):
        mock_extract_text.return_value = main.ExtractedWorkout(
            title="Upper Body Session",
            modality="Strength & Hypertrophy",
            estimated_minutes=40,
            exercises=[
                main.ExerciseItem(
                    name="Dumbbell Bench Press",
                    modality="Strength & Hypertrophy",
                    movement_pattern="Horizontal Push",
                    equipment_required=["Dumbbells", "Bench"],
                    sets=4,
                    reps="10",
                    rest_seconds=90,
                    form_cues=["Control the eccentric"],
                )
            ],
        )

        with patch.dict(os.environ, {"APIFY_API_TOKEN": "test-apify-token"}):
            res = self.client.post(
                "/api/extract/url",
                json={"url": "https://www.instagram.com/reel/DgTXkbSyXnQ/"},
                headers={"Authorization": "Bearer valid-jwt"},
            )

        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["title"], "Upper Body Session")
        mock_apify.assert_called_once()

    @patch("main._verify_token_with_supabase", return_value="user-123")
    def test_extract_url_rejects_disallowed_hosts(self, _mock_verify):
        headers = {"Authorization": "Bearer valid-jwt"}
        for bad_url in [
            "http://127.0.0.1:8000/secret",
            "https://example.com/video.mp4",
            "file:///etc/passwd",
            "https://user:pass@instagram.com/reel/abc",
        ]:
            res = self.client.post(
                "/api/extract/url", json={"url": bad_url}, headers=headers
            )
            self.assertEqual(res.status_code, 400, f"Expected 400 for {bad_url}")

    @patch("main._verify_token_with_supabase", return_value="user-img")
    def test_extract_image_validates_type_and_size(self, _mock_verify):
        headers = {"Authorization": "Bearer valid-jwt"}

        # Disallowed MIME type
        res_mime = self.client.post(
            "/api/extract/image",
            files={"file": ("evil.html", b"<html></html>", "text/html")},
            headers=headers,
        )
        self.assertEqual(res_mime.status_code, 400)

        # Spoofed MIME with non-image bytes
        res_magic = self.client.post(
            "/api/extract/image",
            files={"file": ("fake.png", b"not-a-real-png", "image/png")},
            headers=headers,
        )
        self.assertEqual(res_magic.status_code, 400)

        # Oversized image (>10 MB)
        oversized = b"\x89PNG\r\n\x1a\n" + (b"0" * (main.MAX_IMAGE_BYTES + 10))
        res_size = self.client.post(
            "/api/extract/image",
            files={"file": ("big.png", oversized, "image/png")},
            headers=headers,
        )
        self.assertEqual(res_size.status_code, 413)

    @patch("main._verify_token_with_supabase", return_value="user-text")
    def test_extract_text_validates_length(self, _mock_verify):
        res = self.client.post(
            "/api/extract/text",
            json={"text": "short"},
            headers={"Authorization": "Bearer valid-jwt"},
        )
        self.assertEqual(res.status_code, 400)

    @patch("main._verify_token_with_supabase", return_value="user-rate")
    @patch(
        "main.resolve_youtube_tutorial",
        return_value="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    )
    @patch("main._swap_with_gemini_sync")
    def test_swap_succeeds_and_rate_limits(self, mock_swap, _mock_yt, _mock_verify):
        mock_swap.return_value = main.ExerciseItem(
            name="Dumbbell Bent-Over Row",
            modality="Strength & Hypertrophy",
            movement_pattern="Horizontal Pull",
            equipment_required=["Dumbbells"],
            sets=3,
            reps="10-12",
            rest_seconds=60,
            rpe="",
            form_cues=["Hinge at hips", "Pull elbows back"],
            youtube_url=None,
        )

        payload = {
            "exercise": {
                "name": "Barbell Row",
                "modality": "Strength & Hypertrophy",
                "movement_pattern": "Horizontal Pull",
                "equipment_required": ["Barbell"],
                "sets": 3,
                "reps": "8-10",
                "rest_seconds": 60,
                "rpe": "",
                "form_cues": [],
            },
            "available_equipment": ["Bodyweight", "Dumbbells"],
        }
        headers = {"Authorization": "Bearer valid-jwt"}

        with patch.object(main, "RATE_LIMIT_REQUESTS", 2):
            r1 = self.client.post("/api/swap", json=payload, headers=headers)
            self.assertEqual(r1.status_code, 200)
            self.assertEqual(
                r1.json()["youtube_url"], "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
            )

            r2 = self.client.post("/api/swap", json=payload, headers=headers)
            self.assertEqual(r2.status_code, 200)

            r3 = self.client.post("/api/swap", json=payload, headers=headers)
            self.assertEqual(r3.status_code, 429)
            self.assertIn("Retry-After", r3.headers)


    @patch("main._verify_token_with_supabase", return_value="user-coach")
    def test_chat_requires_auth(self, _mock_verify):
        res = self.client.post("/api/chat", data={"message": "What should I train?"})
        self.assertEqual(res.status_code, 401)

    @patch("main._verify_token_with_supabase", return_value="user-coach")
    @patch("main._coach_with_gemini_sync")
    def test_chat_rejects_bad_json_and_bad_images(self, _mock_coach, _mock_verify):
        headers = {"Authorization": "Bearer valid-jwt"}
        bad_json = self.client.post(
            "/api/chat",
            data={"message": "Plan today", "history_json": "{", "user_context_json": "{}"},
            headers=headers,
        )
        self.assertEqual(bad_json.status_code, 400)

        bad_image = self.client.post(
            "/api/chat",
            data={"message": "Read this", "history_json": "[]", "user_context_json": "{}"},
            files=[("files", ("notes.txt", b"not an image", "image/png"))],
            headers=headers,
        )
        self.assertEqual(bad_image.status_code, 400)
        _mock_coach.assert_not_called()

    @patch("main._verify_token_with_supabase", return_value="user-coach")
    @patch(
        "main.resolve_youtube_tutorial",
        return_value="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    )
    @patch("main._coach_with_gemini_sync")
    def test_chat_returns_reply_and_resolves_proposed_workout(
        self, mock_coach, _mock_yt, _mock_verify
    ):
        mock_coach.return_value = main.ChatCoachResponse(
            reply="Here is a dumbbell session from your library.",
            proposed_workout=main.ExtractedWorkout(
                title="Dumbbell Upper",
                modality="Strength & Hypertrophy",
                estimated_minutes=45,
                exercises=[
                    main.ExerciseItem(
                        name="Dumbbell Bench Press",
                        modality="Strength & Hypertrophy",
                        movement_pattern="Horizontal Push",
                        equipment_required=["Dumbbells", "Bench"],
                        sets=4,
                        reps="8-10",
                        rest_seconds=90,
                        form_cues=["Control the eccentric"],
                    )
                ],
            ),
        )
        png = b"\x89PNG\r\n\x1a\n" + b"fakepng"
        res = self.client.post(
            "/api/chat",
            data={
                "message": "Build a workout from my saved exercises",
                "history_json": json.dumps(
                    [{"role": "user", "content": "I have 40 minutes"}]
                ),
                "user_context_json": json.dumps(
                    {"available_equipment": ["Dumbbells", "Bench"]}
                ),
            },
            files=[("files", ("board.png", png, "image/png"))],
            headers={"Authorization": "Bearer valid-jwt"},
        )
        self.assertEqual(res.status_code, 200, res.text)
        body = res.json()
        self.assertIn("dumbbell", body["reply"].lower())
        self.assertEqual(body["proposed_workout"]["title"], "Dumbbell Upper")
        self.assertEqual(
            body["proposed_workout"]["exercises"][0]["youtube_url"],
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        )
        mock_coach.assert_called_once()

    @patch("main._verify_token_with_supabase", return_value="user-coach")
    @patch("main.resolve_youtube_tutorial")
    @patch("main._coach_with_gemini_sync")
    def test_chat_advice_skips_youtube_lookup(
        self, mock_coach, mock_yt, _mock_verify
    ):
        mock_coach.return_value = main.ChatCoachResponse(
            reply="Train pull tomorrow. You hinged yesterday.",
            proposed_workout=None,
        )
        res = self.client.post(
            "/api/chat",
            data={
                "message": "What should I train today?",
                "history_json": "[]",
                "user_context_json": "{}",
            },
            headers={"Authorization": "Bearer valid-jwt"},
        )
        self.assertEqual(res.status_code, 200, res.text)
        self.assertIsNone(res.json()["proposed_workout"])
        mock_yt.assert_not_called()


if __name__ == "__main__":
    unittest.main()
