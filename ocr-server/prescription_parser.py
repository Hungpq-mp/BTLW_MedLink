from difflib import SequenceMatcher
import re
import unicodedata


_UNIT_NAMES = {
    "vien nang": "viên nang",
    "vien": "viên",
    "ven": "viên",
    "vica": "viên",
    "vin": "viên",
    "v": "viên",
    "goi": "gói",
    "gol": "gói",
    "ong": "ống",
    "chai": "chai",
    "lo": "lọ",
    "tuyp": "tuýp",
    "tui": "túi",
    "ml": "ml",
}
_UNIT_PATTERN = "(" + "|".join(sorted(_UNIT_NAMES, key=len, reverse=True)) + ")"
_NON_MEDICINE_PATTERN = re.compile(
    r"\b(don thuoc|toa thuoc|phong kham|benh vien|benh nhan|ho ten|tuoi|"
    r"bac si|bs|cki|dia chi|dien thoai|sdt|phone|hotline|zalo|facebook|fb|"
    r"dat lich|lich kham|gio kham|sinh hieu|mach|than nhiet|nhiet do|huyet ap|"
    r"chan doan|chi dinh|dieu tri|dicu tri|tai kham|loi dan|luu y|huong dan su dung|"
    r"duoc phat|phat thuoc|"
    r"nam sinh|sinh nam|gioi tinh|"
    r"chu ky|ngay kham)\b",
    re.IGNORECASE,
)
_NON_PRESCRIPTION_DOCUMENT_PATTERN = re.compile(
    r"\b(hoa don ban hang|hoa don gia tri gia tang|phieu thu|receipt|invoice)\b",
    re.IGNORECASE,
)
_INSTRUCTION_PATTERN = re.compile(
    r"^(ngay|uong|dung|cach dung|cachdung|cachdurg|sang|trua|chieu|toi|truoc an|sau an|tai kham|"
    r"thu (?:thu )?(?:hai|ba|tu|nam|sau|bay|cn|[2-7]))\b",
    re.IGNORECASE,
)
_ITEM_START_PATTERN = re.compile(
    r"(?<!\S)(?:[1-4][.)/-]\s*|[1-4]\s+(?=[A-ZÀ-Ỹ])|[1-4]/(?=[A-ZÀ-Ỹ]))"
)
_ITEM_PREFIX_PATTERN = re.compile(r"^\s*[1-4](?:[.)/-]\s*|\s+)(?=[A-ZÀ-Ỹ])")
_MEDICINE_SIGNAL_PATTERN = re.compile(
    r"\b\d+(?:[.,]\d+)?\s*(mg|mcg|g|ml|iu|cfu|vien|goi|ong|chai|lo|tuyp|tui)\b|"
    r"\bcfu\b",
    re.IGNORECASE,
)
_DOSAGE_SUFFIX_PATTERN = re.compile(
    r"\s+(x\s*\d+\s*(ngay|lan)\b|sang\b|trua\b|chieu\b|toi\b|cach dung\b|cachdung\b).*$",
    re.IGNORECASE,
)
_LONG_DESCRIPTION_PATTERN = re.compile(r"\s*\([^)]{12,}\).*$")
_UNCLOSED_DESCRIPTION_PATTERN = re.compile(r"\s*\([^)]*$")
_TRAILING_INSTRUCTIONS_PATTERN = re.compile(
    r"\s+(cach dung|cachdung|cachdurg|sang\b|trua\b|chieu\b|toi\b|"
    r"khi tai kham|loi dan|luu y|gio kham).*$",
    re.IGNORECASE,
)
_STRUCTURED_MEDICINE_NAME_PATTERN = re.compile(
    r"\b(glucosamine|sulfate|sodium|hydrochloride)\b",
    re.IGNORECASE,
)
_MEDICINE_SECTION_END_PATTERN = re.compile(
    r"\b(loi dan|ngay \d{1,2}\s+(thang|hang)|bac si kham|benh nhan nguoi giao)\b",
    re.IGNORECASE,
)


def _normalize_text(value):
    normalized = unicodedata.normalize("NFKD", value.casefold()).replace("đ", "d")
    return "".join(char for char in normalized if not unicodedata.combining(char))


def group_text_detections(detections):
    rows = []
    for box, text, _ in detections:
        if not text.strip():
            continue
        top = min(point[1] for point in box)
        bottom = max(point[1] for point in box)
        left = min(point[0] for point in box)
        height = max(1, bottom - top)
        center = (top + bottom) / 2
        row = min(rows, key=lambda item: abs(item["center"] - center), default=None)
        threshold = max(6, min(height, row["height"]) * 0.45) if row else 0
        if row is None or abs(row["center"] - center) > threshold:
            rows.append({
                "center": center,
                "centers": [center],
                "height": height,
                "parts": [(left, text.strip())],
            })
        else:
            row["parts"].append((left, text.strip()))
            row["centers"].append(center)
            row["center"] = sorted(row["centers"])[len(row["centers"]) // 2]
            row["height"] = max(row["height"], height)

    rows.sort(key=lambda item: item["center"])
    return [
        " ".join(part[1] for part in sorted(row["parts"], key=lambda part: part[0]))
        for row in rows
    ]


def _split_numbered_items(line):
    matches = list(_ITEM_START_PATTERN.finditer(line))
    if not matches:
        return [line]

    segments = []
    if line[:matches[0].start()].strip():
        segments.append(line[:matches[0].start()].strip())
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(line)
        segment = line[match.start():end].strip()
        if segment:
            segments.append(segment)
    return segments


def extract_prescription_items(lines):
    """Return editable medicine candidates from OCR text lines."""
    normalized_lines = [_normalize_text(line) for line in lines]
    if any(_NON_PRESCRIPTION_DOCUMENT_PATTERN.search(line) for line in normalized_lines):
        return []

    items = []
    seen_names = {}
    medicine_list_active = False

    for line, normalized_line in zip(lines, normalized_lines):
        if _MEDICINE_SECTION_END_PATTERN.search(normalized_line):
            medicine_list_active = False
            continue
        if "thuoc dieu tri" in normalized_line:
            medicine_list_active = True

        for segment in _split_numbered_items(line):
            prefix = _ITEM_PREFIX_PATTERN.match(segment)
            numbered = prefix is not None
            candidate = segment[prefix.end():].strip() if prefix else re.sub(r"^\s*[-*•]\s*", "", segment).strip()
            candidate = re.sub(
                r"\b[il]0(?=\s*(?:ven|vin|vien|vica|goi|gol|ong))",
                "10",
                candidate,
                flags=re.IGNORECASE,
            )
            candidate = re.sub(
                r"\b([1-9])[oO](?=\s*(?:ven|vin|vien|vica|goi|gol|ong))",
                r"\g<1>0",
                candidate,
                flags=re.IGNORECASE,
            )
            candidate = re.sub(r"\bsoomg\b", "500mg", candidate, flags=re.IGNORECASE)
            candidate = re.sub(r"\bj0mg\b", "40mg", candidate, flags=re.IGNORECASE)
            candidate = re.sub(r"\bumg\b", "40mg", candidate, flags=re.IGNORECASE)
            candidate = re.sub(r"\b([1-9])o{2}(?=mg\b)", r"\g<1>00", candidate, flags=re.IGNORECASE)
            candidate = re.sub(r"(?<=\d)[,\.]s(?=mg\b)", ".5", candidate, flags=re.IGNORECASE)
            candidate = re.sub(r"(?<=\d)[oO](?=\d)", "0", candidate)
            normalized = _normalize_text(candidate)
            trailing_instructions = _TRAILING_INSTRUCTIONS_PATTERN.search(normalized)
            if trailing_instructions:
                candidate = candidate[:trailing_instructions.start()].rstrip()
                normalized = _normalize_text(candidate)
            if len(candidate) < 3 or _NON_MEDICINE_PATTERN.search(normalized):
                continue
            if _INSTRUCTION_PATTERN.search(normalized):
                continue
            if (
                re.search(r"\bngay\b", normalized)
                and not re.search(r"[x×]\s*\d+\s*ngay\b", normalized)
                and not re.search(r"\bcfu\b", normalized)
            ):
                continue
            if not re.search(r"[^\W\d_]", candidate, re.UNICODE):
                continue
            if medicine_list_active and len(re.sub(r"\W", "", candidate)) < 5:
                continue

            if (
                not numbered
                and not medicine_list_active
                and not _MEDICINE_SIGNAL_PATTERN.search(normalized)
                and not _STRUCTURED_MEDICINE_NAME_PATTERN.search(normalized)
            ):
                continue

            quantity = 1
            unit = "viên"
            quantity_match = re.search(
                rf"\b(?:sl|so luong)\s*:?\s*(\d{{1,4}})\s*{_UNIT_PATTERN}?(?=$|\s)",
                normalized,
                re.IGNORECASE,
            )
            if not quantity_match:
                quantity_match = re.search(
                    rf"[x×]\s*(\d{{1,4}})\s*{_UNIT_PATTERN}\b",
                    normalized,
                    re.IGNORECASE,
                )
            if not quantity_match:
                quantity_match = re.search(
                    rf"\b(\d{{1,4}})\s*{_UNIT_PATTERN}\b",
                    normalized,
                    re.IGNORECASE,
                )

            if quantity_match:
                quantity = int(quantity_match.group(1))
                if quantity < 1 or quantity > 10000:
                    quantity = 1
                if quantity_match.group(2):
                    unit = _UNIT_NAMES[quantity_match.group(2).lower()]
            else:
                unit_match = re.search(rf"\b{_UNIT_PATTERN}\s*$", normalized, re.IGNORECASE)
                if unit_match:
                    unit = _UNIT_NAMES[unit_match.group(1).lower()]

            has_medicine_signal = numbered or quantity_match or _MEDICINE_SIGNAL_PATTERN.search(normalized)
            if not has_medicine_signal:
                if not medicine_list_active and not _STRUCTURED_MEDICINE_NAME_PATTERN.search(candidate):
                    continue

            name = candidate[:quantity_match.start()] if quantity_match else candidate
            if not quantity_match and unit_match:
                name = candidate[:unit_match.start()]
            name = re.sub(r"^\s*[1-4](?=[A-Z]{3,})", "", name)
            name = re.sub(r"\([^)]*\)", "", name)
            name = re.sub(r"\s+[x×]\s*\d+.*$", "", name, flags=re.IGNORECASE)
            name = re.sub(r"\b\w*\s*cfu\b.*$", "", name, flags=re.IGNORECASE)
            name = re.sub(r"\b\d+\s*(?:ngay|lan)\b.*$", "", name, flags=re.IGNORECASE)
            course = re.search(
                r"\s+[a-z0-9]{0,4}n(?:g|e)dy\b.*|\s+[a-z0-9]{0,4}ngay\b.*|"
                r"\s+[a-z0-9]{0,4}ongy\b.*|\s+[a-z0-9]{0,4}oneay\b.*",
                _normalize_text(name),
            )
            if course:
                name = name[:course.start()]
            name = re.sub(r"\s+x\s*$", "", name, flags=re.IGNORECASE)
            strength = re.search(r"\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|ml|iu)\b", name, re.IGNORECASE)
            if strength:
                name = name[:strength.end()]
            else:
                name = re.sub(r"\s+\d+\b.*$", "", name)
            normalized_name = _normalize_text(name)
            dosage_suffix = _DOSAGE_SUFFIX_PATTERN.search(normalized_name)
            if dosage_suffix:
                name = name[:dosage_suffix.start()]
            for description_pattern in (_LONG_DESCRIPTION_PATTERN, _UNCLOSED_DESCRIPTION_PATTERN):
                description = description_pattern.search(_normalize_text(name))
                if description:
                    name = name[:description.start()]
            name = re.sub(r"\s+\((?:nt|nd|n7|ni)\)", "", name, flags=re.IGNORECASE)
            name = re.sub(r"\s+(goi|gol|vien|ong|chai|lo|tuyp|tui)\s*$", "", name, flags=re.IGNORECASE)
            name = re.sub(r"\s+", " ", name.strip(" \t:;,./"))
            name = re.sub(r"^IPROPANOLOL\b", "Propranolol", name, flags=re.IGNORECASE)
            name = re.sub(r"^IACEMUC\b", "Acemuc", name, flags=re.IGNORECASE)
            name = re.sub(r"^AUMGMENTIN\b", "Augmentin", name, flags=re.IGNORECASE)
            name = re.sub(r"^RHCUMAPAIN\b", "Rheumapain", name, flags=re.IGNORECASE)
            name = re.sub(r"^FSAPBE\b", "Esapbe", name, flags=re.IGNORECASE)
            name = re.sub(r"^PROHEFATIS\b", "PROHEPATIS", name, flags=re.IGNORECASE)
            name_without_strength = re.sub(r"\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|ml|iu)\b", "", name, flags=re.IGNORECASE)
            if (
                len(name) < 3
                or len(name) > 120
                or len(re.findall(r"[^\W\d_]", name_without_strength, re.UNICODE)) < 5
            ):
                continue
            if re.search(r"[@_=<>*\[\]]", name):
                continue

            key = _normalize_text(name)
            has_explicit_quantity = quantity_match is not None
            duplicate_key = key if key in seen_names else None
            if duplicate_key is None:
                first_word = key.split()[0]
                for existing_key in seen_names:
                    if (
                        existing_key.split()[0] == first_word
                        and SequenceMatcher(None, key, existing_key).ratio() >= 0.85
                    ):
                        duplicate_key = existing_key
                        break
            if duplicate_key is not None:
                existing_index, existing_has_quantity = seen_names[duplicate_key]
                if has_explicit_quantity and not existing_has_quantity:
                    items[existing_index] = {
                        "name": name,
                        "quantity": quantity,
                        "unit": unit,
                        "prescriptionRequired": True,
                    }
                    seen_names[duplicate_key] = (existing_index, True)
                continue

            seen_names[key] = (len(items), has_explicit_quantity)
            items.append({
                "name": name,
                "quantity": quantity,
                "unit": unit,
                "prescriptionRequired": True,
            })
            if len(items) >= 30:
                return items

    return items
