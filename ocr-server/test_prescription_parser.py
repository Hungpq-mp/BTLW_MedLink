import unittest

from prescription_parser import extract_prescription_items, group_text_detections


class PrescriptionParserTests(unittest.TestCase):
    def test_groups_boxes_by_nearby_text_baselines(self):
        detections = [
            ([[10, 10], [70, 10], [70, 20], [10, 20]], "Baciamin", 0.9),
            ([[80, 11], [110, 11], [110, 21], [80, 21]], "Plus", 0.9),
            ([[10, 36], [25, 36], [25, 46], [10, 46]], "2.", 0.9),
            ([[35, 36], [75, 36], [75, 46], [35, 46]], "Esapbe", 0.9),
        ]

        self.assertEqual(
            group_text_detections(detections),
            ["Baciamin Plus", "2. Esapbe"],
        )

    def test_extracts_medicine_name_and_explicit_quantity(self):
        items = extract_prescription_items([
            "ĐƠN THUỐC",
            "1. Paracetamol 500 mg x 10 viên",
        ])

        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["name"], "Paracetamol 500 mg")
        self.assertEqual(items[0]["quantity"], 10)
        self.assertEqual(items[0]["unit"], "viên")
        self.assertTrue(items[0]["prescriptionRequired"])

    def test_ignores_headers_instructions_and_duplicate_names(self):
        items = extract_prescription_items([
            "Bệnh nhân: Nguyễn Văn A",
            "Uống 1 viên sau ăn",
            "Amoxicillin 500 mg",
            "amoxicillin 500 MG",
        ])

        self.assertEqual(items, [{
            "name": "Amoxicillin 500 mg",
            "quantity": 1,
            "unit": "viên",
            "prescriptionRequired": True,
        }])

    def test_removes_clinic_patient_and_schedule_text_from_sample(self):
        items = extract_prescription_items([
            "PHÒNG KHÁM NỌI BS.CKI ĐÌNH CHI",
            "Đia chi: 120 Nguyén Xien; Long BInh, Thú Đức",
            "Zalo đat lịch khám: 0962.831.327",
            "SĐT: 0962.831.327",
            "Ho ten: TRAN NAM VĂN HOẢNG Tuoi: 7 thang (Nam)",
            "Sinh hieu: Mach: 102 Vp. Than nhỉẹt: 38.5",
            "Chan doán: J02 Vlêm họng cap",
            "Dicu trị",
            "Ngày 1/2v x 2 lan",
            "sang chieu",
            "Ngày tái khám: 18/1/2024",
            "Giờ khám bệnh",
            "Thứ Thử 6 từ 17h00-20hoO",
            "IACEMUC 100 mg gól",
            "2IPROPANOLOL 40 mg 03 Vien",
            "3/AUMGMENTIN 320MG 06 vien",
        ])

        self.assertEqual(
            [(item["name"], item["quantity"], item["unit"]) for item in items],
            [
                ("Acemuc 100 mg", 1, "gói"),
                ("Propranolol 40 mg", 3, "viên"),
                ("Augmentin 320MG", 6, "viên"),
            ],
        )

    def test_extracts_numbered_medicines_from_merged_ocr_line(self):
        items = extract_prescription_items([
            "Chẩn đoán: Sốt. Chỉ định dùng thuốc: "
            "1. Baciamin Plus (NT) 1 ti CFU x 10 ngày = 20 Ong "
            "2. Esapbe (NT) 40mg x 10 ngày = 10 Vien "
            "3. QA Alipro (NT) x 30 ngày = 60 Vien "
            "4. PROHEPATIS (NT) 200mg x 30 ngày = 60 Vien "
            "Cách dùng: Uống trước ăn 30p",
        ])

        self.assertEqual(
            [(item["name"], item["quantity"], item["unit"]) for item in items],
            [
                ("Baciamin Plus", 20, "ống"),
                ("Esapbe 40mg", 10, "viên"),
                ("QA Alipro", 60, "viên"),
                ("PROHEPATIS 200mg", 60, "viên"),
            ],
        )

    def test_removes_fragments_and_duplicate_noise_from_supplied_ocr(self):
        items = extract_prescription_items([
            "arg",
            "ls Ian phu",
            "Douguc",
            "deng",
            "umg omg",
            "Sargs San",
            "durg 2o0mg",
            "Khỉ tai kham ... 2 Esapbe (ND) 3. QA Alipro (NT) "
            "(uUc PuAMCMicnanG) 4. PROHEFATIS (NT) 2O0mg "
            "(Ursateancholic ai) 718' Racillus Subralo 1. Baciamin Plus (N7) ...",
            "2 Esapbe (N7) 3. QA Alipro (NI)(HUCPhauCHUCNaNG) "
            "71e*Rculu, Subrlo 1. Baciamin Plus (3DIti CFU(Raulas Claatra -",
            "15 1 J6@a 8001g Iongay Iongay JOneay Guins",
        ])

        self.assertEqual(
            [item["name"] for item in items],
            ["Esapbe", "QA Alipro", "PROHEPATIS 200mg", "Baciamin Plus"],
        )

    def test_extracts_unlabelled_items_only_inside_treatment_section(self):
        items = extract_prescription_items([
            "Thuốc điều trị:",
            "Paracetamol(Partamol Tah ) Soomg",
            "Uống sau ăn sáng 1 viên",
            "Rhcumapain-F",
            "Uống sau ăn: sáng 2 viên tối 2 viên",
            "Vitamin 3B-PV",
            "Uống sau ăn: sáng 2 viên",
            "Meloxicam(Dimicox) 7,Smg",
            "Doro",
            "daun",
            "Ngày 07 tháng 03 năm 2025",
        ])

        self.assertEqual(
            [item["name"] for item in items],
            ["Paracetamol 500mg", "Rheumapain-F", "Vitamin 3B-PV", "Meloxicam 7.5mg"],
        )

    def test_ignores_invoice_and_extracts_explicit_ingredient_from_prescription(self):
        self.assertEqual(extract_prescription_items([
            "ĐƠN THUỐC",
            "Glucosamine sulfate (dưới dạng tinh thể)",
        ])[0]["name"], "Glucosamine sulfate")
        self.assertEqual(extract_prescription_items([
            "NHÀ THUỐC",
            "HÓA ĐƠN BÁN HÀNG",
            "Augmentin 625mg 10 viên",
        ]), [])

    def test_corrects_common_ocr_errors_in_strength_and_quantity(self):
        items = extract_prescription_items(["2. Esapbe J0mg (Esemietvane) Iongay I0 Vin"])

        self.assertEqual(
            [(item["name"], item["quantity"], item["unit"]) for item in items],
            [("Esapbe 40mg", 10, "viên")],
        )

    def test_extracts_unindexed_cfu_medicine_with_noisy_ocr(self):
        items = extract_prescription_items([
            "Baciamin Plus (NT)/ tỉ CFU (Bacatlus Claussat - [0 ngay 20one",
        ])

        self.assertEqual([item["name"] for item in items], ["Baciamin Plus"])


if __name__ == "__main__":
    unittest.main()
