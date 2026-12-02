"""Chạy PaddleOCR thật trên ảnh mẫu và in kết quả để so sánh với EasyOCR cũ.

Cần Internet ở lần chạy đầu (tải model). Cách dùng, trong thư mục ocr-server:

    python smoke_test.py ../test_data/*.png ../test_data/*.jpg ../test_data/*.webp

So sánh hai model: đặt PADDLEOCR_VERSION=PP-OCRv5 (model latin) hoặc PP-OCRv6 rồi chạy lại.
"""
import glob
import sys
import time

from ocr_engine import PaddleOcrEngine
from prescription_parser import extract_prescription_items, group_text_detections


def main(patterns):
    paths = [path for pattern in patterns for path in sorted(glob.glob(pattern))]
    if not paths:
        print("Không tìm thấy ảnh. Ví dụ: python smoke_test.py ../test_data/*.png")
        return 1

    engine = PaddleOcrEngine.from_env()
    for path in paths:
        with open(path, "rb") as file:
            image_bytes = file.read()
        started = time.perf_counter()
        lines = group_text_detections(engine.read(image_bytes))
        elapsed = time.perf_counter() - started
        items = extract_prescription_items(lines)

        print("=" * 72)
        print(f"{path}  ({elapsed:.1f}s, {len(lines)} dòng, {len(items)} thuốc)")
        print("--- Văn bản nhận dạng ---")
        print("\n".join(lines))
        print("--- Thuốc trích xuất ---")
        for item in items:
            print(f"  {item['name']}  x{item['quantity']} {item['unit']}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
