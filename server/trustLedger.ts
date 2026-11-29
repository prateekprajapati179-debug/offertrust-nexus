import { computeTextSha256Hex } from './cryptoEngine.ts';
import type {
  AuditEventCategory,
  AuditLogEntry,
  LedgerVerificationResult,
  UserRole,
} from '../src/types/index.ts';

export function computeLedgerBlockHash(block: Omit<AuditLogEntry, 'recordHash'>): string {
  const canonical = JSON.stringify({
    index: block.index,
    id: block.id,
    timestamp: block.timestamp,
    actor: block.actor,
    actorRole: block.actorRole,
    eventCategory: block.eventCategory,
    action: block.action,
    target: block.target,
    outcome: block.outcome,
    ipHash: block.ipHash,
    details: block.details ?? '',
    prevHash: block.prevHash,
  });
  return computeTextSha256Hex(canonical);
}

export function createLedgerBlock(
  existingChain: AuditLogEntry[],
  input: {
    timestamp?: string;
    actor: string;
    actorRole: UserRole | 'system';
    eventCategory: AuditEventCategory;
    action: string;
    target: string;
    outcome: AuditLogEntry['outcome'];
    ipHash?: string;
    details?: string;
  }
): AuditLogEntry {
  const sorted = [...existingChain].sort((a, b) => a.index - b.index);
  const lastBlock = sorted[sorted.length - 1];
  const nextIndex = lastBlock ? lastBlock.index + 1 : 0;
  const prevHash = lastBlock ? lastBlock.recordHash : '0'.repeat(64);
  const timestamp =
    input.timestamp ?? new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const id = `blk-${String(nextIndex).padStart(4, '0')}-${Date.now().toString(36).slice(-4)}`;

  const partial: Omit<AuditLogEntry, 'recordHash'> = {
    index: nextIndex,
    id,
    timestamp,
    actor: input.actor,
    actorRole: input.actorRole,
    eventCategory: input.eventCategory,
    action: input.action,
    target: input.target,
    outcome: input.outcome,
    ipHash: input.ipHash ?? '198.51.100.x (Server Verified)',
    details: input.details,
    prevHash,
  };

  return {
    ...partial,
    recordHash: computeLedgerBlockHash(partial),
  };
}

export function verifyLedgerChain(chain: AuditLogEntry[]): LedgerVerificationResult {
  const checkedAt = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  if (chain.length === 0) {
    return {
      intact: true,
      totalBlocks: 0,
      verifiedBlocks: 0,
      brokenAtIndex: null,
      brokenBlockId: null,
      brokenReason: null,
      headHash: '0'.repeat(64),
      checkedAt,
    };
  }

  const ordered = [...chain].sort((a, b) => a.index - b.index);
  let verifiedCount = 0;

  for (let i = 0; i < ordered.length; i++) {
    const block = ordered[i];
    const expectedPrev = i === 0 ? '0'.repeat(64) : ordered[i - 1].recordHash;

    if (block.prevHash !== expectedPrev) {
      return {
        intact: false,
        totalBlocks: ordered.length,
        verifiedBlocks: verifiedCount,
        brokenAtIndex: block.index,
        brokenBlockId: block.id,
        brokenReason: `Previous-hash link mismatch at block #${block.index} (${block.id}). Expected ${expectedPrev.slice(
          0,
          12
        )}... but found ${block.prevHash.slice(0, 12)}...`,
        headHash: ordered[ordered.length - 1].recordHash,
        checkedAt,
      };
    }

    const { recordHash, ...rest } = block;
    const recomputed = computeLedgerBlockHash(rest);
    if (recomputed !== recordHash) {
      return {
        intact: false,
        totalBlocks: ordered.length,
        verifiedBlocks: verifiedCount,
        brokenAtIndex: block.index,
        brokenBlockId: block.id,
        brokenReason: `Block #${block.index} (${block.id}) payload hash mismatch! Stored hash ${recordHash.slice(
          0,
          12
        )}... does not match recomputed SHA-256 ${recomputed.slice(0, 12)}...`,
        headHash: ordered[ordered.length - 1].recordHash,
        checkedAt,
      };
    }

    verifiedCount++;
  }

  return {
    intact: true,
    totalBlocks: ordered.length,
    verifiedBlocks: verifiedCount,
    brokenAtIndex: null,
    brokenBlockId: null,
    brokenReason: null,
    headHash: ordered[ordered.length - 1].recordHash,
    checkedAt,
  };
}
