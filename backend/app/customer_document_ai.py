
import re
from io import BytesIO

from pypdf import PdfReader


MAX_PDF_BYTES = 5 * 1024 * 1024
MAX_PAGES = 20


def extract_pdf_pages(raw):

    if not raw.startswith(b"%PDF-"):
        raise ValueError("Only PDF documents are supported.")

    if len(raw) > MAX_PDF_BYTES:
        raise ValueError("PDF must be 5 MB or smaller.")

    try:

        reader = PdfReader(BytesIO(raw), strict=False)

        if reader.is_encrypted:
            raise ValueError(
                "Password-protected PDFs are not supported."
            )

        if len(reader.pages) > MAX_PAGES:
            raise ValueError(
                "Choose a PDF with no more than 20 pages."
            )

        pages = []

        for index, page in enumerate(reader.pages, start=1):

            extracted = (page.extract_text() or "").strip()

            if extracted:
                pages.append({
                    "page": index,
                    "text": extracted[:4000]
                })

    except ValueError:
        raise

    except Exception:
        raise ValueError(
            "The PDF could not be read safely."
        ) from None

    if not pages:
        raise ValueError(
            "No extractable text found. "
            "Scanned PDFs require OCR, which is not enabled."
        )

    return pages


def relevant_pages(pages, question, mode):

    keywords = {
        "project": "equipment project machinery scope materials work",
        "quotation": "quotation rent price cost charges discount total",
        "contract": "agreement terms return delivery payment rental",
        "general": ""
    }

    tokens = set(re.findall(
        r"[^\W_]+",
        (question + " " + keywords[mode]).casefold()
    ))

    def score(page):

        words = set(re.findall(
            r"[^\W_]+",
            page["text"].casefold()
        ))

        return len(words & tokens)

    ranked = sorted(
        pages,
        key=lambda page: (-score(page), page["page"])
    )[:5]

    return sorted(ranked, key=lambda page: page["page"])
