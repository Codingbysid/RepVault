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

    def test_health_is_public(self):
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {"status": "ok"})

    def test_ai_routes_require_bearer_token(self):
        res_url = self.client.post(
            "/api/extract/url", json={"url": "https://www.instagram.com/reel/abc"}
        )
        self.assertEqual(res_url.status_code, 401)

        res_img = self.client.post(
            "/api/extract/image",
            files={"file": ("test.png", b"\x89PNG\r\n\x1a\n1234", "image/png")},
        )
        self.assertEqual(res_img.status_code, 401)

        res_text = self.client.post(
            "/api/extract/text",
            json={"text": "Squats 3x10, Lunges 3x12"},
        )
        self.assertEqual(res_text.status_code, 401)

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


if __name__ == "__main__":
    unittest.main()
