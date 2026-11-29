import type {
  FraudGraphLink,
  FraudGraphNode,
  FraudGraphPayload,
  FraudReport,
  OfferRecord,
} from '../src/types/index.ts';
import { computeJaccardSimilarity } from './cryptoEngine.ts';

export function buildFraudGraph(
  offers: OfferRecord[],
  fraudReports: FraudReport[],
  documentTexts: Record<string, string>
): FraudGraphPayload {
  const nodes: FraudGraphNode[] = [];
  const links: FraudGraphLink[] = [];
  const nodeIds = new Set<string>();

  const addNode = (node: FraudGraphNode) => {
    if (!nodeIds.has(node.id)) {
      nodeIds.add(node.id);
      nodes.push(node);
    }
  };

  // 1. Add Company, Offer, and Fingerprint nodes
  for (const offer of offers) {
    const compId = `company:${offer.companyDomain}`;
    addNode({
      id: compId,
      type: 'company',
      label: offer.companyName,
      status: offer.issuerConfirmationStatus,
      attributes: {
        domain: offer.companyDomain,
        keyFingerprint: offer.signingKeyFingerprint ?? 'None',
      },
    });

    const offerNodeId = `offer:${offer.offerCode}`;
    addNode({
      id: offerNodeId,
      type: 'offer',
      label: offer.offerCode,
      status: offer.status,
      riskScore: offer.riskScore,
      attributes: {
        roleTitle: offer.roleTitle,
        issuedDate: offer.issuedDate,
        issuerSigned: offer.issuerSigned,
      },
    });

    links.push({
      source: offerNodeId,
      target: compId,
      relationship: 'ISSUED_BY',
      weight: 1,
      label: offer.issuerSigned ? 'Signed Issuance' : 'Claimed Issuer',
    });

    const fpId = `fp:${offer.sha256Hash.slice(0, 12)}`;
    addNode({
      id: fpId,
      type: 'fingerprint',
      label: `SHA:${offer.sha256Hash.slice(0, 10)}...`,
      status: offer.status,
      attributes: {
        sha256Hash: offer.sha256Hash,
        normalizedTextHash: offer.normalizedTextHash,
        simhash64: offer.simhash64,
      },
    });

    links.push({
      source: offerNodeId,
      target: fpId,
      relationship: 'HAS_FINGERPRINT',
      weight: 1,
      label: 'Primary SHA-256',
    });
  }

  // 2. Detect duplicate SHA-256 and high content similarity between offers
  const leads: FraudGraphPayload['investigationLeads'] = [];

  for (let i = 0; i < offers.length; i++) {
    for (let j = i + 1; j < offers.length; j++) {
      const a = offers[i];
      const b = offers[j];

      if (a.sha256Hash === b.sha256Hash) {
        links.push({
          source: `offer:${a.offerCode}`,
          target: `offer:${b.offerCode}`,
          relationship: 'EXACT_DUPLICATE',
          weight: 1,
          label: 'Exact SHA-256 Match',
        });
        leads.push({
          id: `lead-dup-${a.offerCode}-${b.offerCode}`,
          title: `Shared Exact Document Digest (${a.offerCode} ↔ ${b.offerCode})`,
          severity: 'medium',
          connectedNodes: [`offer:${a.offerCode}`, `offer:${b.offerCode}`],
          explanation: `Both ${a.offerCode} and ${b.offerCode} share identical byte-level SHA-256 (${a.sha256Hash.slice(
            0,
            12
          )}...). Verify whether a template or duplicate upload occurred.`,
          nonAccusatoryNote:
            'Duplicate hashes commonly occur from candidate re-uploads or un-personalized templates and are NOT proof of fraud.',
        });
      } else {
        const textA = documentTexts[a.offerCode] ?? `${a.companyName} ${a.roleTitle} ${a.issuedDate}`;
        const textB = documentTexts[b.offerCode] ?? `${b.companyName} ${b.roleTitle} ${b.issuedDate}`;
        const sim = computeJaccardSimilarity(textA, textB);
        if (sim >= 0.45 || a.normalizedTextHash === b.normalizedTextHash) {
          links.push({
            source: `offer:${a.offerCode}`,
            target: `offer:${b.offerCode}`,
            relationship: 'SIMILAR_CONTENT',
            weight: sim,
            label: `Similarity ${(sim * 100).toFixed(0)}%`,
          });
        }
      }
    }
  }

  // 3. Connect Fraud Reports & Cross-Offer Anomalies
  for (const report of fraudReports) {
    const repId = `report:${report.id}`;
    addNode({
      id: repId,
      type: 'report',
      label: `Case ${report.id.toUpperCase()}`,
      status: report.status,
      attributes: {
        severity: report.severity,
        claimedCompany: report.claimedCompany,
        reportedAt: report.reportedAt,
      },
    });

    const offerNodeId = `offer:${report.offerCode}`;
    if (nodeIds.has(offerNodeId)) {
      links.push({
        source: repId,
        target: offerNodeId,
        relationship: 'FLAGGED_BY',
        weight: 1,
        label: `${report.severity.toUpperCase()} Report`,
      });
    } else {
      // Link to claimed company if offer isn't in ledger
      const matchingComp = offers.find(
        (o) => o.companyName.toLowerCase() === report.claimedCompany.toLowerCase()
      );
      if (matchingComp) {
        links.push({
          source: repId,
          target: `company:${matchingComp.companyDomain}`,
          relationship: 'FLAGGED_BY',
          weight: 0.8,
          label: 'Unregistered Claimed Issuer',
        });
      }
    }

    leads.push({
      id: `lead-rep-${report.id}`,
      title: `Investigation Lead: ${report.submittedFileName} (${report.offerCode})`,
      severity: report.severity === 'critical' ? 'high' : 'medium',
      connectedNodes: [repId, offerNodeId],
      explanation:
        report.anomalies[0] ??
        `Case ${report.id} links submitted artifact hash ${report.submittedHash.slice(0, 12)}... to ${report.claimedCompany}.`,
      nonAccusatoryNote:
        'A linked fraud report or hash divergence indicates a review queue item — final determination requires issuer & appeal verification.',
    });
  }

  return {
    directed: false,
    multigraph: false,
    graph: {
      schema: 'networkx-node-link-v1',
      generatedAt: new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
      advisoryNotice:
        'NetworkX-compatible structural graph. Connected edges show shared digests, issuers, or review reports for investigation triage only—never proof of fraud.',
    },
    nodes,
    links,
    investigationLeads: leads,
  };
}
