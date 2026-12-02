import io
import sys
import types
import unittest

import numpy as np
from PIL import Image


class FakePaddleOCR:
    """Giả lập PaddleOCR để test hợp đồng HTTP mà không cần tải model."""

    texts = []

    def __init__(self, **kwargs):
        pass

    def predict(self, image):
        polys = [
            [[10, 10 + 30 * index], [200, 10 + 30 * index], [200, 30 + 30 * index], [10, 30 + 30 * index]]
            for index in range(len(self.texts))
        ]
        return [{
            "rec_texts": list(self.texts),
            "rec_scores": np.full(len(self.texts), 0.95),
            "rec_polys": np.array(polys, dtype=np.int16).reshape(len(self.texts), 4, 2),
        }]


_fake_module = types.ModuleType("paddleocr")
_fake_module.PaddleOCR = FakePaddleOCR
_original_paddleocr = sys.modules.get("paddleocr")
sys.modules["paddleocr"] = _fake_module
try:
    import ocr_server
finally:
    if _original_paddleocr is None:
        del sys.modules["paddleocr"]
    else:
        sys.modules["paddleocr"] = _original_paddleocr


def image_upload(fmt="PNG"):
    buffer = io.BytesIO()
    Image.new("RGB", (64, 64), "white").save(buffer, format=fmt)
    buffer.seek(0)
    return {"image": (buffer, f"scan.{fmt.lower()}")}


class OcrServerTests(unittest.TestCase):
    def setUp(self):
        self.client = ocr_server.app.test_client()

    def test_health_reports_paddleocr(self):
        body = self.client.get("/health").get_json()

        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["engine"], "paddleocr")

    def test_prescription_returns_items_and_raw_text(self):
        FakePaddleOCR.texts = ["ĐƠN THUỐC", "1. Paracetamol 500 mg x 10 viên", "Uống sau ăn"]

        response = self.client.post("/ocr/prescription", data=image_upload(), content_type="multipart/form-data")
        body = response.get_json()

        self.assertEqual(response.status_code, 200)
        self.assertTrue(body["success"])
        self.assertEqual(body["items"], [
            {"name": "Paracetamol 500 mg", "quantity": 10, "unit": "viên", "prescriptionRequired": True},
        ])
        self.assertIn("Paracetamol 500 mg x 10 viên", body["rawText"])

    def test_receipt_extracts_amount_store_and_date(self):
        FakePaddleOCR.texts = ["Nhà thuốc An Khang", "Ngày: 02/12/2026", "Tổng cộng: 125.000"]

        response = self.client.post("/ocr", data=image_upload(), content_type="multipart/form-data")
        body = response.get_json()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(body["amount"], 125000)
        self.assertEqual(body["storeName"], "Nhà thuốc An Khang")
        self.assertEqual(body["date"], "2026-12-02")

    def test_rejects_missing_and_invalid_images(self):
        self.assertEqual(self.client.post("/ocr/prescription", data={}, content_type="multipart/form-data").status_code, 400)
        bad = {"image": (io.BytesIO(b"not an image"), "x.png")}
        self.assertEqual(self.client.post("/ocr/prescription", data=bad, content_type="multipart/form-data").status_code, 400)


if __name__ == "__main__":
    unittest.main()
