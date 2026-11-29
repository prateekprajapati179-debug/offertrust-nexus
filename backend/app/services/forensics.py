from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

try:
    import fitz  # PyMuPDF
except ImportError:  # pragma: no cover
    fitz = None  # type: ignore

try:
    import easyocr  # type: ignore
except ImportError:  # pragma: no cover
    easyocr = None  # type: ignore


_OCR_READER: Any = None


def _get_easyocr_reader() -> Any:
    global _OCR_READER
    if easyocr is None:
        return None
    if _OCR_READER is None:
        _OCR_READER = easyocr.Reader(["en"], gpu=False, verbose=False)
    return _OCR_READER


@dataclass
class ExtractedOfferFields:
    company_name: str | None = None
    candidate_name: str | None = None
    job_designation: str | None = None
    ctc: str | None = None
    fixed_salary: str | None = None
    variable_salary: str | None = None
    joining_date: str | None = None
    offer_id: str | None = None
    extraction_method: str = "pymupdf"


@dataclass
class ForensicsResult:
    extracted_text: str
    pdf_producer: str
    eof_count: int
    has_incremental_updates: bool
    page_count: int
    fields: ExtractedOfferFields
    evidence: list[dict[str, str]] = field(default_factory=list)
    risk_indicators: list[dict[str, str]] = field(default_factory=list)
    advisory_summary: str = ""
    risk_score: int = 0


def validate_pdf_header_and_eof(raw_bytes: bytes) -> tuple[bool, int]:
    is_pdf = raw_bytes[:5] == b"%PDF-"
    eof_count = raw_bytes.count(b"%%EOF")
    return is_pdf, eof_count


def extract_text_and_metadata(file_bytes: bytes, mime_type: str) -> tuple[str, str, int, int, str]:
    """
    Extract text and PDF metadata using PyMuPDF (fitz) and fall back to EasyOCR
    when dealing with scanned PDFs (no text stream) or image uploads.
    """
    is_pdf, eof_count = validate_pdf_header_and_eof(file_bytes)
    producer = "Unknown"
    page_count = 1
    text_parts: list[str] = []
    method = "pymupdf"

    if mime_type == "application/pdf":
        if not is_pdf:
            raise ValueError("Uploaded PDF lacks a valid %PDF- file signature.")
        if fitz is not None:
            doc = fitz.open(stream=file_bytes, filetype="pdf")
            try:
                page_count = len(doc)
                meta = doc.metadata or {}
                producer = meta.get("producer") or meta.get("creator") or "Unknown PDF Producer"
                for page in doc:
                    txt = page.get_text("text").strip()
                    if txt:
                        text_parts.append(txt)

                # Fallback to EasyOCR on scanned image-only PDF pages
                if not "".join(text_parts).strip():
                    reader = _get_easyocr_reader()
                    if reader is not None:
                        method = "easyocr_scanned_pdf"
                        for page in doc[:5]:  # bound OCR pages for safety
                            pix = page.get_pixmap(dpi=150)
                            ocr_lines = reader.readtext(pix.tobytes("png"), detail=0)
                            text_parts.append("\n".join(ocr_lines))
                    else:
                        method = "pymupdf_no_text_ocr_unavailable"
            finally:
                doc.close()
        else:
            # Lightweight fallback text scan if PyMuPDF is not installed in a minimal test runner
            text_parts.append(file_bytes.decode("latin-1", errors="ignore"))
            method = "raw_pdf_scan"
    elif mime_type in ("image/png", "image/jpeg"):
        reader = _get_easyocr_reader()
        if reader is not None:
            method = "easyocr_image"
            ocr_lines = reader.readtext(file_bytes, detail=0)
            text_parts.append("\n".join(ocr_lines))
        else:
            method = "easyocr_unavailable"
            text_parts.append("")
    else:
        raise ValueError(f"Unsupported MIME type for forensics: {mime_type}")

    return "\n".join(text_parts).strip(), producer, max(1, eof_count), page_count, method


def extract_structured_fields(text: str, extraction_method: str = "pymupdf") -> ExtractedOfferFields:
    def _find(pattern: str) -> str | None:
        m = re.search(pattern, text, flags=re.IGNORECASE | re.MULTILINE)
        return m.group(1).strip() if m else None

    return ExtractedOfferFields(
        company_name=_find(r"(?:Company|Employer|Organization)\s*[:\-]\s*(.+)$"),
        candidate_name=_find(r"(?:Candidate|Name|Issued To)\s*[:\-]\s*(.+)$"),
        job_designation=_find(r"(?:Designation|Role|Title|Position)\s*[:\-]\s*(.+)$"),
        ctc=_find(r"(?:CTC|Total Compensation|Package)\s*[:\-]\s*([^\n]+)"),
        fixed_salary=_find(r"(?:Fixed Salary|Base Salary|Annual Base)\s*[:\-]\s*([^\n]+)"),
        variable_salary=_find(r"(?:Variable Salary|Variable Pay|Performance Bonus)\s*[:\-]\s*([^\n]+)"),
        joining_date=_find(r"(?:Joining Date|Start Date)\s*[:\-]\s*([^\n]+)"),
        offer_id=_find(r"(?:Offer\s*(?:ID|Code))\s*[:\-]\s*(OTN-[A-Z0-9\-]+|[A-Z0-9\-]{6,})"),
        extraction_method=extraction_method,
    )


def analyze_offer_forensics(
    *,
    file_bytes: bytes,
    mime_type: str,
    baseline_fields: dict[str, Any] | None = None,
) -> ForensicsResult:
    """
    Runs OfferForensics inspection and returns explainable risk indicators.
    Every indicator includes a clear reason and supporting extracted snippet.
    Never automatically classifies any person or company as fraudulent.
    """
    text, producer, eof_count, page_count, method = extract_text_and_metadata(file_bytes, mime_type)
    fields = extract_structured_fields(text, extraction_method=method)

    evidence: list[dict[str, str]] = [
        {
            "check": "Text & OCR Extraction",
            "status": "info" if text else "warn",
            "detail": f"Processed {page_count} page(s) via {method}; extracted {len(text)} characters.",
        },
        {
            "check": "PDF Producer & Incremental Revisions",
            "status": "warn" if eof_count > 1 else "pass",
            "detail": f"Producer='{producer}', %%EOF markers={eof_count}.",
        },
    ]

    indicators: list[dict[str, str]] = []
    risk_score = 5

    if eof_count > 1:
        risk_score += 22
        indicators.append(
            {
                "id": "IND_MULTI_EOF",
                "severity": "medium",
                "field": "PDF Structure",
                "reason": "Document contains multiple %%EOF trailers, indicating incremental re-saving or editing after creation.",
                "supporting_info": f"Observed {eof_count} %%EOF markers; producer metadata: {producer}.",
            }
        )

    if any(editor in producer.lower() for editor in ("acrobat", "foxit", "ilovepdf", "sejda", "desktop pdf editor")):
        risk_score += 18
        indicators.append(
            {
                "id": "IND_DESKTOP_EDITOR",
                "severity": "medium",
                "field": "PDF Producer",
                "reason": "PDF producer header reflects a consumer/desktop editing tool rather than an automated HR signing pipeline.",
                "supporting_info": f"Extracted /Producer header: '{producer}'.",
            }
        )

    if baseline_fields:
        expected_fixed = str(baseline_fields.get("fixed_salary") or "")
        if expected_fixed and fields.fixed_salary:
            extracted_digits = re.sub(r"[^\d.]", "", fields.fixed_salary)
            expected_digits = re.sub(r"[^\d.]", "", expected_fixed)
            if extracted_digits and expected_digits and float(extracted_digits) != float(expected_digits):
                risk_score += 45
                indicators.append(
                    {
                        "id": "IND_SALARY_MISMATCH",
                        "severity": "high",
                        "field": "Fixed Salary",
                        "reason": "Extracted fixed salary diverges from the employer-registered baseline value.",
                        "supporting_info": f"Extracted '{fields.fixed_salary}' vs. registered '{expected_fixed}'.",
                    }
                )

    risk_score = min(100, risk_score)
    advisory = (
        "Advisory Assessment (Non-Accusatory): Indicators highlight technical anomalies or metadata "
        "differences for human review and do not automatically classify any person or company as fraudulent."
    )

    return ForensicsResult(
        extracted_text=text,
        pdf_producer=producer,
        eof_count=eof_count,
        has_incremental_updates=eof_count > 1,
        page_count=page_count,
        fields=fields,
        evidence=evidence,
        risk_indicators=indicators,
        advisory_summary=advisory,
        risk_score=risk_score,
    )
