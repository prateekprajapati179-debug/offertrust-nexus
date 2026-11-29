from __future__ import annotations

import base64
import difflib
import hashlib
import json
import re
from dataclasses import dataclass

try:
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric.ed25519 import (
        Ed25519PrivateKey,
        Ed25519PublicKey,
    )
    HAS_CRYPTOGRAPHY = True
except ImportError:  # pragma: no cover
    HAS_CRYPTOGRAPHY = False


def compute_sha256_bytes(data: bytes) -> str:
    """Hash actual uploaded document bytes (never filenames)."""
    return hashlib.sha256(data).hexdigest()


def normalize_offer_text(text: str) -> str:
    lowered = text.lower()
    alnum = re.sub(r"[^a-z0-9$\s.]", " ", lowered)
    return re.sub(r"\s+", " ", alnum).strip()


def compute_normalized_text_hash(text: str) -> str:
    return hashlib.sha256(normalize_offer_text(text).encode("utf-8")).hexdigest()


def _trigrams(text: str) -> set[str]:
    norm = normalize_offer_text(text)
    if len(norm) < 3:
        return {norm} if norm else set()
    return {norm[i : i + 3] for i in range(len(norm) - 2)}


def compute_jaccard_similarity(text_a: str, text_b: str) -> float:
    a = _trigrams(text_a)
    b = _trigrams(text_b)
    if not a and not b:
        return 1.0
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def compute_simhash64(text: str) -> str:
    tokens = [t for t in normalize_offer_text(text).split(" ") if t]
    if not tokens:
        return "0" * 16
    weights = [0] * 64
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        val = int.from_bytes(digest[:8], "big")
        for bit in range(64):
            if (val >> bit) & 1:
                weights[bit] += 1
            else:
                weights[bit] -= 1
    out = 0
    for bit in range(64):
        if weights[bit] >= 0:
            out |= 1 << bit
    return f"{out:016x}"


def hamming_distance_hex(hex_a: str, hex_b: str) -> int:
    try:
        xor_val = int(hex_a, 16) ^ int(hex_b, 16)
        return xor_val.bit_count()
    except ValueError:
        return 64


def compute_line_diff(original_text: str, submitted_text: str) -> list[dict[str, str]]:
    orig_lines = [line.strip() for line in original_text.splitlines() if line.strip()]
    sub_lines = [line.strip() for line in submitted_text.splitlines() if line.strip()]
    diff_rows: list[dict[str, str]] = []
    for raw in difflib.ndiff(orig_lines, sub_lines):
        if raw.startswith("  "):
            diff_rows.append({"type": "unchanged", "line": raw[2:]})
        elif raw.startswith("- "):
            diff_rows.append({"type": "removed", "line": raw[2:]})
        elif raw.startswith("+ "):
            diff_rows.append({"type": "added", "line": raw[2:]})
    return diff_rows


@dataclass
class Ed25519KeyPair:
    private_key_pem: str
    public_key_pem: str
    key_fingerprint: str


def generate_ed25519_keypair() -> Ed25519KeyPair:
    if not HAS_CRYPTOGRAPHY:
        raise RuntimeError("cryptography library is required for Ed25519 key generation.")
    priv = Ed25519PrivateKey.generate()
    pub = priv.public_key()
    priv_pem = priv.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("utf-8")
    pub_pem = pub.public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode("utf-8")
    fp_hex = hashlib.sha256(pub_pem.encode("utf-8")).hexdigest()[:16].upper()
    pairs = ":".join(fp_hex[i : i + 2] for i in range(0, 16, 2))
    return Ed25519KeyPair(
        private_key_pem=priv_pem,
        public_key_pem=pub_pem,
        key_fingerprint=f"ED25519:{pairs}",
    )


def build_canonical_offer_payload(
    *,
    offer_code: str,
    company_domain: str,
    candidate_email: str,
    role_title: str,
    ctc_amount: float,
    issued_date: str,
    sha256_hash: str,
) -> str:
    return json.dumps(
        {
            "offer_code": offer_code,
            "company_domain": company_domain.lower(),
            "candidate_email": candidate_email.lower(),
            "role_title": role_title,
            "ctc_amount": round(float(ctc_amount), 2),
            "issued_date": issued_date,
            "sha256_hash": sha256_hash,
        },
        sort_keys=True,
        separators=(",", ":"),
    )


def sign_canonical_payload(private_key_pem: str, canonical_payload: str) -> str:
    if not HAS_CRYPTOGRAPHY:
        raise RuntimeError("cryptography library is required for Ed25519 signing.")
    priv = serialization.load_pem_private_key(private_key_pem.encode("utf-8"), password=None)
    assert isinstance(priv, Ed25519PrivateKey)
    sig = priv.sign(canonical_payload.encode("utf-8"))
    return base64.b64encode(sig).decode("ascii")


def verify_canonical_signature(
    public_key_pem: str, canonical_payload: str, signature_base64: str
) -> bool:
    if not HAS_CRYPTOGRAPHY:
        return False
    try:
        pub = serialization.load_pem_public_key(public_key_pem.encode("utf-8"))
        assert isinstance(pub, Ed25519PublicKey)
        sig = base64.b64decode(signature_base64.encode("ascii"))
        pub.verify(sig, canonical_payload.encode("utf-8"))
        return True
    except Exception:
        return False
