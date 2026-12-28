"""Create clearly marked, one-page equipment document demo PDFs."""

from pathlib import Path

OUTPUT_DIR = Path(__file__).resolve().parent / "demo_equipment_documents"
SAMPLE_MARK = "SAMPLE – FOR PROJECT DEMONSTRATION ONLY"

SAMPLES = {
    "cat_320_insurance_certificate.pdf": (
        "SAMPLE EQUIPMENT INSURANCE CERTIFICATE",
        [
            "Equipment: CAT 320 Hydraulic Excavator (fictional demo profile)",
            "Policy reference: NOT ASSIGNED - NO INSURANCE COVERAGE",
            "Insured party: MECHVO project demonstration record",
            "Coverage dates: NOT APPLICABLE",
            "This sample is a layout demonstration, not proof of insurance.",
            "No insurer, policy number, or real-world coverage is represented.",
        ],
    ),
    "cat_320_safety_inspection_certificate.pdf": (
        "SAMPLE SAFETY INSPECTION RECORD",
        [
            "Equipment: CAT 320 Hydraulic Excavator (fictional demo profile)",
            "Inspection reference: NOT ASSIGNED",
            "Inspection result: NOT PERFORMED - SAMPLE CONTENT ONLY",
            "Inspector: NOT APPLICABLE",
            "This sample is not a safety inspection or operating clearance.",
            "Do not use this page to assess real equipment condition.",
        ],
    ),
    "cat_320_maintenance_record.pdf": (
        "SAMPLE MAINTENANCE / SERVICE RECORD",
        [
            "Equipment: CAT 320 Hydraulic Excavator (fictional demo profile)",
            "Service reference: NOT ASSIGNED",
            "Service date: DEMONSTRATION DATA - NO WORK PERFORMED",
            "Work summary: Example maintenance record layout only.",
            "Technician: NOT APPLICABLE",
            "This sample is not a real service history or work order.",
        ],
    ),
}


def pdf_escape(value: str) -> bytes:
    return value.encode("cp1252").replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")


def make_pdf(title: str, lines: list[str]) -> bytes:
    commands = [
        b"0.91 0.32 0.04 rg 0 738 612 54 re f",
        b"1 1 1 rg BT /F2 19 Tf 48 759 Td (" + pdf_escape(SAMPLE_MARK) + b") Tj ET",
        b"0.16 0.20 0.25 rg BT /F2 19 Tf 48 680 Td (" + pdf_escape(title) + b") Tj ET",
        b"0.82 0.84 0.87 RG 48 661 m 564 661 l S",
        b"0.72 0.19 0.12 rg BT /F2 12 Tf 48 631 Td (DEMONSTRATION DATA - NOT A GENUINE CERTIFICATE) Tj ET",
    ]
    y = 586
    for line in lines:
        commands.append(b"0.20 0.24 0.29 rg BT /F1 12 Tf 48 " + str(y).encode() + b" Td (" + pdf_escape(line) + b") Tj ET")
        y -= 35
    commands.extend([
        b"0.91 0.32 0.04 rg 0 0 612 44 re f",
        b"1 1 1 rg BT /F2 14 Tf 111 16 Td (" + pdf_escape(SAMPLE_MARK) + b") Tj ET",
    ])
    stream = b"\n".join(commands) + b"\n"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"endstream",
    ]
    result = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for index, obj in enumerate(objects, start=1):
        offsets.append(len(result))
        result.extend(f"{index} 0 obj\n".encode() + obj + b"\nendobj\n")
    xref_position = len(result)
    result.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        result.extend(f"{offset:010d} 00000 n \n".encode())
    result.extend(f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_position}\n%%EOF\n".encode())
    return bytes(result)


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for filename, (title, lines) in SAMPLES.items():
        (OUTPUT_DIR / filename).write_bytes(make_pdf(title, lines))
    print(f"Created {len(SAMPLES)} sample PDFs in {OUTPUT_DIR}.")


if __name__ == "__main__":
    main()
