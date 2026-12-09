import io
import sys
import types
import unittest
from unittest import mock

import numpy as np
from PIL import Image

from ocr_engine import PaddleOcrEngine, detections_from_results, prepare_image


def png_bytes(image):
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


class PrepareImageTests(unittest.TestCase):
    def test_returns_bgr_uint8_array(self):
        # Pixel đỏ thuần (R=255) phải thành B=0, G=0, R=255 theo thứ tự BGR.
        array = prepare_image(png_bytes(Image.new("RGB", (4, 3), (255, 0, 0))))

        self.assertEqual(array.shape, (3, 4, 3))
        self.assertEqual(array.dtype, np.uint8)
        self.assertEqual(array[0, 0].tolist(), [0, 0, 255])
        self.assertTrue(array.flags["C_CONTIGUOUS"])

    def test_transparent_png_is_composited_on_white(self):
        array = prepare_image(png_bytes(Image.new("RGBA", (2, 2), (0, 0, 0, 0))))

        self.assertEqual(array[0, 0].tolist(), [255, 255, 255])

    def test_downscales_long_side_keeping_aspect_ratio(self):
        array = prepare_image(png_bytes(Image.new("RGB", (4000, 2000), "white")), max_side=1000)

        self.assertEqual(array.shape[:2], (500, 1000))

    def test_does_not_upscale_small_images(self):
        array = prepare_image(png_bytes(Image.new("RGB", (300, 200), "white")), max_side=1000)

        self.assertEqual(array.shape[:2], (200, 300))

    def test_applies_exif_orientation(self):
        image = Image.new("RGB", (40, 20), "white")
        exif = Image.Exif()
        exif[0x0112] = 6  # xoay 90 độ khi hiển thị
        buffer = io.BytesIO()
        image.save(buffer, format="JPEG", exif=exif)

        array = prepare_image(buffer.getvalue())

        self.assertEqual(array.shape[:2], (40, 20))


class DetectionsFromResultsTests(unittest.TestCase):
    def test_converts_paddle_result_to_box_text_score_tuples(self):
        results = [{
            "rec_texts": ["Paracetamol", "500mg"],
            "rec_scores": np.array([0.98, 0.91]),
            "rec_polys": np.array([
                [[10, 10], [90, 10], [90, 30], [10, 30]],
                [[100, 10], [150, 10], [150, 30], [100, 30]],
            ], dtype=np.int16),
        }]

        detections = detections_from_results(results)

        self.assertEqual(detections[0], ([[10, 10], [90, 10], [90, 30], [10, 30]], "Paracetamol", 0.98))
        self.assertEqual(detections[1][1], "500mg")
        self.assertIsInstance(detections[0][0][0][0], int)

    def test_skips_blank_text_and_tolerates_empty_results(self):
        results = [{
            "rec_texts": ["  ", "Esapbe"],
            "rec_scores": [0.5, 0.9],
            "rec_polys": [[[0, 0], [1, 0], [1, 1], [0, 1]]] * 2,
        }]

        self.assertEqual([d[1] for d in detections_from_results(results)], ["Esapbe"])
        self.assertEqual(detections_from_results([]), [])
        self.assertEqual(detections_from_results(None), [])
        self.assertEqual(detections_from_results([{"rec_texts": []}]), [])


class EngineTests(unittest.TestCase):
    def make_engine(self, **kwargs):
        calls = {}

        class FakePaddleOCR:
            def __init__(self, **init_kwargs):
                calls["init"] = init_kwargs

            def predict(self, image):
                calls["image"] = image
                return [{
                    "rec_texts": ["Amoxicillin 500 mg"],
                    "rec_scores": [0.99],
                    "rec_polys": [[[0, 0], [50, 0], [50, 10], [0, 10]]],
                }]

        module = types.ModuleType("paddleocr")
        module.PaddleOCR = FakePaddleOCR
        with mock.patch.dict(sys.modules, {"paddleocr": module}):
            engine = PaddleOcrEngine(**kwargs)
        return engine, calls

    def test_defaults_use_vietnamese_without_extra_preprocessing_models(self):
        _, calls = self.make_engine()

        self.assertEqual(calls["init"]["lang"], "vi")
        self.assertEqual(calls["init"]["device"], "cpu")
        self.assertFalse(calls["init"]["use_doc_orientation_classify"])
        self.assertFalse(calls["init"]["use_doc_unwarping"])
        self.assertFalse(calls["init"]["use_textline_orientation"])
        self.assertNotIn("ocr_version", calls["init"])

    def test_ocr_version_is_forwarded_when_set(self):
        _, calls = self.make_engine(ocr_version="PP-OCRv5")

        self.assertEqual(calls["init"]["ocr_version"], "PP-OCRv5")

    def test_read_decodes_image_and_returns_detections(self):
        engine, calls = self.make_engine()

        detections = engine.read(png_bytes(Image.new("RGB", (20, 10), "white")))

        self.assertEqual(calls["image"].shape, (10, 20, 3))
        self.assertEqual(detections[0][1], "Amoxicillin 500 mg")


if __name__ == "__main__":
    unittest.main()
