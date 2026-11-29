from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

try:
    import networkx as nx
except ImportError:  # pragma: no cover
    nx = None  # type: ignore


def build_fraud_graph(
    *,
    offers: list[dict[str, Any]],
    fingerprints: list[dict[str, Any]],
    fraud_reports: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Build a NetworkX relationship graph connecting offers, companies,
    SHA-256 document fingerprints, and fraud reports, returning node-link data
    and explainable investigation leads. Graph connections are NEVER proof of fraud.
    """
    advisory_notice = (
        "Investigation leads reflect structural relationships (shared hashes, company links, "
        "or submitted reports). A graph connection is never treated as proof of fraud."
    )

    if nx is None:
        return {
            "directed": False,
            "multigraph": False,
            "graph": {
                "schema": "networkx-node-link-v1",
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "advisory_notice": advisory_notice,
                "networkx_available": False,
            },
            "nodes": [],
            "links": [],
            "investigation_leads": [],
        }

    graph = nx.Graph()
    fp_to_offers: dict[str, list[str]] = {}
    norm_to_offers: dict[str, list[str]] = {}

    for off in offers:
        offer_node = f"offer:{off.get('offer_code') or off.get('id')}"
        company_name = off.get("claimed_company_name") or "Unknown Company"
        company_node = f"company:{company_name}"
        graph.add_node(
            offer_node,
            type="offer",
            label=off.get("offer_code") or str(off.get("id")),
            status=off.get("status", "pending"),
            risk_score=off.get("risk_score", 0),
        )
        graph.add_node(
            company_node,
            type="company",
            label=company_name,
            status=off.get("issuer_confirmation_status", "pending"),
        )
        graph.add_edge(offer_node, company_node, relationship="ISSUED_BY", weight=1.0)

    for fp in fingerprints:
        sha = str(fp.get("sha256_hash") or "")
        norm = str(fp.get("normalized_text_hash") or "")
        offer_ref = f"offer:{fp.get('offer_code') or fp.get('offer_id')}"
        fp_node = f"fp:{sha[:16]}"
        graph.add_node(
            fp_node,
            type="fingerprint",
            label=f"SHA:{sha[:10]}",
            sha256_hash=sha,
        )
        if offer_ref in graph:
            graph.add_edge(offer_ref, fp_node, relationship="HAS_FINGERPRINT", weight=1.0)
        fp_to_offers.setdefault(sha, []).append(offer_ref)
        if norm:
            norm_to_offers.setdefault(norm, []).append(offer_ref)

    for rep in fraud_reports:
        rep_node = f"report:{rep.get('id')}"
        graph.add_node(
            rep_node,
            type="report",
            label=rep.get("submitted_file_name", str(rep.get("id"))),
            status=rep.get("status", "open"),
            severity=rep.get("severity", "high"),
        )
        if rep.get("offer_code") or rep.get("offer_id"):
            off_node = f"offer:{rep.get('offer_code') or rep.get('offer_id')}"
            if off_node in graph:
                graph.add_edge(rep_node, off_node, relationship="FLAGGED_BY", weight=1.0)

    leads: list[dict[str, Any]] = []
    for sha, offer_nodes in fp_to_offers.items():
        unique_offers = sorted(set(offer_nodes))
        if len(unique_offers) > 1:
            for i in range(len(unique_offers) - 1):
                graph.add_edge(
                    unique_offers[i],
                    unique_offers[i + 1],
                    relationship="EXACT_DUPLICATE",
                    weight=1.0,
                )
            leads.append(
                {
                    "id": f"lead-dup-{sha[:8]}",
                    "title": f"Exact Byte-Identical SHA-256 Shared Across {len(unique_offers)} Offers",
                    "severity": "medium",
                    "connected_nodes": unique_offers,
                    "explanation": (
                        f"Offers {', '.join(unique_offers)} share identical SHA-256 digest {sha[:16]}... "
                        "This can occur due to re-upload by the same candidate or duplicate template issuance."
                    ),
                    "non_accusatory_note": "Duplicate hashes prompt verification review and do not prove misconduct.",
                }
            )

    for norm_hash, offer_nodes in norm_to_offers.items():
        unique_offers = sorted(set(offer_nodes))
        if len(unique_offers) > 1:
            leads.append(
                {
                    "id": f"lead-norm-{norm_hash[:8]}",
                    "title": f"Normalized Content Match Across {len(unique_offers)} Versions",
                    "severity": "info",
                    "connected_nodes": unique_offers,
                    "explanation": (
                        f"Documents attached to {', '.join(unique_offers)} share identical normalized text "
                        "despite differing PDF container metadata or re-export formatting."
                    ),
                    "non_accusatory_note": "Formatting re-exports are common when candidates print or save PDFs.",
                }
            )

    data = nx.node_link_data(graph)
    data["graph"] = {
        "schema": "networkx-node-link-v1",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "advisory_notice": advisory_notice,
        "degree_centrality": nx.degree_centrality(graph) if len(graph) > 0 else {},
    }
    data["investigation_leads"] = leads
    return data
