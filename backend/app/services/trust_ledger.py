from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from typing import Any


GENESIS_PREV_HASH = "0" * 64


def compute_event_hash(
    *,
    event_id: str,
    actor_id: str,
    action: str,
    timestamp: str,
    related_record_id: str,
    prev_event_hash: str,
    details: dict[str, Any] | None = None,
) -> str:
    canonical = json.dumps(
        {
            "event_id": event_id,
            "actor_id": actor_id,
            "action": action,
            "timestamp": timestamp,
            "related_record_id": related_record_id,
            "prev_event_hash": prev_event_hash,
            "details": details or {},
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def create_audit_event(
    chain: list[dict[str, Any]],
    *,
    event_id: str,
    actor_id: str,
    actor_role: str,
    event_category: str,
    action: str,
    related_record_id: str,
    outcome: str = "success",
    details: dict[str, Any] | None = None,
    timestamp: str | None = None,
) -> dict[str, Any]:
    ts = timestamp or datetime.now(timezone.utc).isoformat()
    prev_hash = chain[-1]["current_event_hash"] if chain else GENESIS_PREV_HASH
    current_hash = compute_event_hash(
        event_id=event_id,
        actor_id=actor_id,
        action=action,
        timestamp=ts,
        related_record_id=related_record_id,
        prev_event_hash=prev_hash,
        details=details,
    )
    return {
        "event_id": event_id,
        "actor_id": actor_id,
        "actor_role": actor_role,
        "event_category": event_category,
        "action": action,
        "related_record_id": related_record_id,
        "outcome": outcome,
        "details": details or {},
        "prev_event_hash": prev_hash,
        "current_event_hash": current_hash,
        "created_at": ts,
    }


def verify_audit_chain(chain: list[dict[str, Any]]) -> dict[str, Any]:
    checked_at = datetime.now(timezone.utc).isoformat()
    if not chain:
        return {
            "intact": True,
            "total_events": 0,
            "verified_events": 0,
            "broken_at_index": None,
            "broken_event_id": None,
            "reason": None,
            "head_hash": GENESIS_PREV_HASH,
            "checked_at": checked_at,
        }

    expected_prev = GENESIS_PREV_HASH
    for idx, evt in enumerate(chain):
        if evt.get("prev_event_hash") != expected_prev:
            return {
                "intact": False,
                "total_events": len(chain),
                "verified_events": idx,
                "broken_at_index": idx,
                "broken_event_id": evt.get("event_id"),
                "reason": f"prev_event_hash mismatch at index {idx}.",
                "head_hash": chain[-1].get("current_event_hash"),
                "checked_at": checked_at,
            }

        recomputed = compute_event_hash(
            event_id=str(evt["event_id"]),
            actor_id=str(evt.get("actor_id") or ""),
            action=str(evt["action"]),
            timestamp=str(evt["created_at"]),
            related_record_id=str(evt["related_record_id"]),
            prev_event_hash=str(evt["prev_event_hash"]),
            details=evt.get("details") or {},
        )
        if recomputed != evt.get("current_event_hash"):
            return {
                "intact": False,
                "total_events": len(chain),
                "verified_events": idx,
                "broken_at_index": idx,
                "broken_event_id": evt.get("event_id"),
                "reason": f"current_event_hash mismatch at event {evt.get('event_id')}; payload altered.",
                "head_hash": chain[-1].get("current_event_hash"),
                "checked_at": checked_at,
            }
        expected_prev = str(evt["current_event_hash"])

    return {
        "intact": True,
        "total_events": len(chain),
        "verified_events": len(chain),
        "broken_at_index": None,
        "broken_event_id": None,
        "reason": None,
        "head_hash": expected_prev,
        "checked_at": checked_at,
    }
