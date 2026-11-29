import crypto from 'node:crypto';

export function computeSha256Hex(buffer: Buffer | Uint8Array): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function computeTextSha256Hex(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

export function normalizeOfferText(rawText: string): string {
  return rawText
    .toLowerCase()
    .replace(/\r\n/g, '\n')
    .replace(/[^\w\s$%.,:/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeNormalizedTextHash(rawText: string): string {
  return computeTextSha256Hex(normalizeOfferText(rawText));
}

function tokenizeShingles(text: string, k = 3): string[] {
  const norm = normalizeOfferText(text);
  const words = norm.split(' ').filter(Boolean);
  if (words.length < k) return words;
  const shingles: string[] = [];
  for (let i = 0; i <= words.length - k; i++) {
    shingles.push(words.slice(i, i + k).join(' '));
  }
  return shingles;
}

export function computeJaccardSimilarity(textA: string, textB: string): number {
  const setA = new Set(tokenizeShingles(textA, 3));
  const setB = new Set(tokenizeShingles(textB, 3));
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : Number((intersection / union).toFixed(4));
}

export function computeSimhash64(text: string): string {
  const tokens = tokenizeShingles(text, 2);
  const weights = new Array<number>(64).fill(0);

  for (const token of tokens) {
    const digest = crypto.createHash('sha256').update(token, 'utf8').digest();
    for (let bit = 0; bit < 64; bit++) {
      const byteIdx = Math.floor(bit / 8);
      const bitMask = 1 << (7 - (bit % 8));
      if ((digest[byteIdx] & bitMask) !== 0) {
        weights[bit] += 1;
      } else {
        weights[bit] -= 1;
      }
    }
  }

  const bytes = Buffer.alloc(8);
  for (let bit = 0; bit < 64; bit++) {
    if (weights[bit] >= 0) {
      const byteIdx = Math.floor(bit / 8);
      const bitMask = 1 << (7 - (bit % 8));
      bytes[byteIdx] |= bitMask;
    }
  }
  return bytes.toString('hex');
}

export function hammingDistanceHex(hexA: string, hexB: string): number {
  const len = Math.min(hexA.length, hexB.length);
  if (len === 0) return 64;
  let dist = 0;
  for (let i = 0; i < len; i += 2) {
    const a = parseInt(hexA.slice(i, i + 2), 16);
    const b = parseInt(hexB.slice(i, i + 2), 16);
    let x = a ^ b;
    while (x > 0) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

export function computeLineDiff(
  originalText: string,
  submittedText: string
): { type: 'unchanged' | 'added' | 'removed'; line: string }[] {
  const origLines = originalText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const subLines = submittedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const origSet = new Set(origLines);
  const subSet = new Set(subLines);
  const diff: { type: 'unchanged' | 'added' | 'removed'; line: string }[] = [];

  for (const line of origLines) {
    if (subSet.has(line)) {
      diff.push({ type: 'unchanged', line });
    } else {
      diff.push({ type: 'removed', line });
    }
  }
  for (const line of subLines) {
    if (!origSet.has(line)) {
      diff.push({ type: 'added', line });
    }
  }
  return diff.slice(0, 32);
}

export interface Ed25519KeyRecord {
  companyDomain: string;
  companyName: string;
  keyFingerprint: string;
  publicKeyPem: string;
  privateKeyPem: string;
}

export function generateEd25519Keypair(companyDomain: string, companyName: string): Ed25519KeyRecord {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const pubHash = crypto
    .createHash('sha256')
    .update(publicKey)
    .digest('hex')
    .toUpperCase()
    .slice(0, 16)
    .match(/.{1,2}/g)!
    .join(':');

  return {
    companyDomain,
    companyName,
    keyFingerprint: `ED25519:${pubHash}`,
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
  };
}

export function buildCanonicalOfferPayload(fields: {
  offerCode: string;
  companyDomain: string;
  candidateEmail: string;
  roleTitle: string;
  baseSalary: number;
  issuedDate: string;
  sha256Hash: string;
}): string {
  return JSON.stringify({
    v: 1,
    offerCode: fields.offerCode,
    companyDomain: fields.companyDomain.toLowerCase(),
    candidateEmail: fields.candidateEmail.toLowerCase(),
    roleTitle: fields.roleTitle,
    baseSalary: fields.baseSalary,
    issuedDate: fields.issuedDate,
    sha256Hash: fields.sha256Hash,
  });
}

export function signCanonicalPayload(privateKeyPem: string, canonicalPayload: string): string {
  const sig = crypto.sign(null, Buffer.from(canonicalPayload, 'utf8'), privateKeyPem);
  return sig.toString('base64');
}

export function verifyCanonicalSignature(
  publicKeyPem: string,
  canonicalPayload: string,
  signatureBase64: string
): boolean {
  try {
    return crypto.verify(
      null,
      Buffer.from(canonicalPayload, 'utf8'),
      publicKeyPem,
      Buffer.from(signatureBase64, 'base64')
    );
  } catch {
    return false;
  }
}

function escapePdfLiteral(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function buildSyntheticOfferPdfBuffer(options: {
  title: string;
  lines: string[];
  producer: string;
  creator?: string;
  creationDate: string;
  modDate?: string;
  extraIncrementalEditComment?: string;
}): Buffer {
  const textOps = options.lines
    .map((line, idx) => {
      const y = 740 - idx * 20;
      return `BT /F1 11 Tf 50 ${y} Td (${escapePdfLiteral(line)}) Tj ET`;
    })
    .join('\n');

  const modDateLine = options.modDate ? `/ModDate (${escapePdfLiteral(options.modDate)})` : '';
  const creatorLine = options.creator
    ? `/Creator (${escapePdfLiteral(options.creator)})`
    : `/Creator (OFFERTRUST NEXUS Synthetic Generator)`;

  const obj1 = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  const obj2 = `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n`;
  const obj3 = `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n`;
  const streamContent = `${textOps}\n`;
  const obj4 = `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}endstream\nendobj\n`;
  const obj5 = `5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;
  const obj6 = `6 0 obj\n<< /Title (${escapePdfLiteral(options.title)}) /Producer (${escapePdfLiteral(
    options.producer
  )}) ${creatorLine} /CreationDate (${escapePdfLiteral(options.creationDate)}) ${modDateLine} >>\nendobj\n`;

  const header = `%PDF-1.4\n%OFFERTRUST-SYNTHETIC\n`;
  const body = obj1 + obj2 + obj3 + obj4 + obj5 + obj6;
  const xref = `xref\n0 7\n0000000000 65535 f \ntrailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${Buffer.byteLength(
    header + body,
    'utf8'
  )}\n%%EOF\n`;

  let pdfStr = header + body + xref;

  if (options.extraIncrementalEditComment) {
    pdfStr += `\n% Incremental update detected: ${options.extraIncrementalEditComment}\n`;
    pdfStr += `6 0 obj\n<< /Title (${escapePdfLiteral(options.title)}) /Producer (${escapePdfLiteral(
      options.producer
    )}) /CreationDate (${escapePdfLiteral(options.creationDate)}) ${modDateLine} >>\nendobj\n`;
    pdfStr += `trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${Buffer.byteLength(
      pdfStr,
      'utf8'
    )}\n%%EOF\n`;
  }

  return Buffer.from(pdfStr, 'utf8');
}
