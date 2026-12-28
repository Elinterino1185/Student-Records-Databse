/**
 * Local IndexedDB blob storage + Web Crypto SHA-256 checksum utilities
 * for student supporting documents.
 *
 * Metadata, SHA-256 checksums, and version numbers live in Firestore at
 * students/{studentId}/documents/{docId}. File bytes remain locally cached
 * in IndexedDB so documents stay previewable/downloadable without exceeding
 * Firestore's 1 MB document limit or storage quota.
 */

const DB_NAME = 'tnhs_supporting_documents_v1';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

function openBlobDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local document cache.'));
  });
}

function makeKey(studentId: string, docId: string): string {
  return `${studentId}::${docId}`;
}

export async function saveLocalDocumentBlob(
  studentId: string,
  docId: string,
  blob: Blob
): Promise<void> {
  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, makeKey(studentId, docId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to cache document locally.'));
    });
    db.close();
  } catch (err) {
    console.warn('Local document blob cache failed:', err);
  }
}

export async function getLocalDocumentBlob(
  studentId: string,
  docId: string
): Promise<Blob | null> {
  try {
    const db = await openBlobDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(makeKey(studentId, docId));
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error || new Error('Failed to read local document cache.'));
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

export async function deleteLocalDocumentBlob(
  studentId: string,
  docId: string
): Promise<void> {
  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(makeKey(studentId, docId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to remove local document cache.'));
    });
    db.close();
  } catch (err) {
    console.warn('Failed to delete local blob:', err);
  }
}

export async function listLocalDocumentKeys(): Promise<Set<string>> {
  try {
    const db = await openBlobDb();
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAllKeys();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error || new Error('Failed to list local documents.'));
    });
    db.close();
    return new Set(keys.map((k) => String(k)));
  } catch {
    return new Set();
  }
}

export async function computeSha256Hex(file: File | Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const bytes = new Uint8Array(hashBuffer);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic non-crypto fallback only when subtle crypto is unavailable
  const view = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < view.length; i++) {
    h1 ^= view[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= view[i] + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  ).padEnd(64, '0');
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, i);
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(2)} ${units[i]}`;
}

export function computeNextVersion(
  existingDocs: { fileName: string; versionNumber: number }[],
  fileName: string
): { versionNumber: number; version: string } {
  const normalized = fileName.trim().toLowerCase();
  const maxExisting = existingDocs
    .filter((d) => d.fileName.trim().toLowerCase() === normalized)
    .reduce((max, d) => Math.max(max, d.versionNumber || 1), 0);
  const next = maxExisting + 1;
  return {
    versionNumber: next,
    version: `v1.${next - 1}`,
  };
}

export function guessDocumentCategory(fileName: string) {
  const lower = fileName.toLowerCase();
  if (lower.includes('birth') || lower.includes('psa') || lower.includes('nso')) {
    return 'Birth Certificate' as const;
  }
  if (lower.includes('137') || lower.includes('sf10') || lower.includes('permanent')) {
    return 'Form 137' as const;
  }
  if (lower.includes('transfer') || lower.includes('credential') || lower.includes('honorable')) {
    return 'Transfer Credential' as const;
  }
  if (lower.includes('138') || lower.includes('sf9') || lower.includes('card') || lower.includes('grade')) {
    return 'Report Card' as const;
  }
  if (lower.includes('moral')) {
    return 'Good Moral' as const;
  }
  return 'Other' as const;
}

export function formatShortTimestamp(
  ts?: { seconds: number; nanoseconds: number } | null
): string {
  if (!ts || typeof ts.seconds !== 'number') return 'Just now';
  const d = new Date(ts.seconds * 1000);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeOnly(
  ts?: { seconds: number; nanoseconds: number } | null
): string {
  if (!ts || typeof ts.seconds !== 'number') return 'Now';
  const d = new Date(ts.seconds * 1000);
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}
