"""Lớp bọc PaddleOCR: ảnh upload -> danh sách (box, text, score).

Định dạng đầu ra giống EasyOCR (`readtext(detail=1)`) nên
`prescription_parser.group_text_detections` dùng được nguyên vẹn.
"""
import io
import logging
import os
import threading

import numpy as np
from PIL import Image, ImageOps

logger = logging.getLogger(__name__)

# EasyOCR mặc định thu nhỏ ảnh về tối đa 2560px; giữ cùng ngưỡng để hành vi tương đương.
DEFAULT_MAX_SIDE = 2560


def prepare_image(image_bytes, max_side=DEFAULT_MAX_SIDE):
    """Giải mã ảnh thành mảng numpy BGR (định dạng PaddleOCR/OpenCV mong đợi)."""
    image = Image.open(io.BytesIO(image_bytes))
    # Ảnh chụp từ điện thoại thường xoay qua EXIF; nếu không xoay lại thì OCR đọc ngang.
    image = ImageOps.exif_transpose(image)
    if image.mode in ("RGBA", "LA", "P"):
        # Nền trong suốt sẽ thành đen khi convert thẳng -> ghép lên nền trắng.
        rgba = image.convert("RGBA")
        background = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        image = Image.alpha_composite(background, rgba)
    image = image.convert("RGB")

    width, height = image.size
    longest = max(width, height)
    if max_side and longest > max_side:
        scale = max_side / longest
        image = image.resize(
            (max(1, round(width * scale)), max(1, round(height * scale))),
            Image.Resampling.LANCZOS,
        )

    return np.ascontiguousarray(np.asarray(image)[:, :, ::-1])


def detections_from_results(results):
    """Đổi kết quả `PaddleOCR.predict()` thành [(box, text, score), ...].

    box là 4 điểm [[x, y], ...]. Chỉ lấy các trường rec_* vì chúng luôn song song
    với nhau (mỗi dòng văn bản một phần tử).
    """
    detections = []
    for page in results or []:
        texts = page.get("rec_texts") or []
        scores = page.get("rec_scores")
        polys = page.get("rec_polys")
        if scores is None:
            scores = []
        if polys is None:
            polys = []
        for text, score, poly in zip(texts, scores, polys):
            if not isinstance(text, str) or not text.strip():
                continue
            detections.append((np.asarray(poly).tolist(), text, float(score)))
    return detections


def _env_flag(name, default=False):
    value = os.environ.get(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


class PaddleOcrEngine:
    def __init__(
        self,
        lang="vi",
        ocr_version=None,
        device="cpu",
        max_side=DEFAULT_MAX_SIDE,
        use_doc_orientation=False,
        enable_mkldnn=False,

    ):
        # Bỏ bước kiểm tra kết nối tới các nguồn model mỗi lần khởi động.
        os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")
        from paddleocr import PaddleOCR

        kwargs = {
            "lang": lang,
            "device": device,
            "use_doc_orientation_classify": use_doc_orientation,
            "use_doc_unwarping": False,
            "use_textline_orientation": False,
            "enable_mkldnn": enable_mkldnn,
        }
        if ocr_version:
            kwargs["ocr_version"] = ocr_version

        logger.info("Loading PaddleOCR (lang=%s, version=%s, device=%s)...", lang, ocr_version or "default", device)
        self._ocr = PaddleOCR(**kwargs)
        self._lock = threading.Lock()
        self.max_side = max_side
        logger.info("PaddleOCR model loaded!")

    @classmethod
    def from_env(cls):
        return cls(
            ocr_version=os.environ.get("PADDLEOCR_VERSION") or None,
            device=os.environ.get("PADDLEOCR_DEVICE", "cpu"),
            max_side=int(os.environ.get("OCR_MAX_SIDE", DEFAULT_MAX_SIDE)),
            use_doc_orientation=_env_flag("OCR_DOC_ORIENTATION"),
            enable_mkldnn=_env_flag("PADDLEOCR_MKLDNN"),
        )

    def read(self, image_bytes):
        image = prepare_image(image_bytes, self.max_side)
        # Flask chạy đa luồng; predictor của Paddle không an toàn khi gọi song song.
        with self._lock:
            results = self._ocr.predict(image)
        return detections_from_results(results)
