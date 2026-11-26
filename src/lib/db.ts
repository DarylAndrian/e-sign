import fs from 'fs';
import path from 'path';
import { getNetlifyStore } from './netlify-blobs';

const isNetlify = !!process.env.NETLIFY || !!process.env.SITE_ID || !!process.env.URL;
const DATA_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const DB_KEY = 'database/db.json';
const MAX_WRITE_ATTEMPTS = 10;

export interface Document {
  id: string;
  title: string;
  original_pdf_path: string;
  signed_pdf_path: string | null;
  status: 'draft' | 'active' | 'signed';
  signatory_count: number;
  created_at: string;
  updated_at: string;
}

export interface SignField {
  id: string;
  document_id: string;
  page_number: number;
  x: number;
  y: number;
  width: number;
  height: number;
  signer_index: number;
  created_at: string;
  is_locked: boolean;
}

export interface SigningLink {
  id: string;
  document_id: string;
  password_hash: string;
  signatory_name: string;
  signatory_email: string | null;
  signer_index: number;
  status: 'pending' | 'signed';
  signature_image_path: string | null;
  signed_at: string | null;
  created_at: string;
  expires_at: string | null;
}

export interface AuditLog {
  id: string;
  document_id: string;
  action: string;
  details: string;
  actor: string;
  created_at: string;
}

export interface SigningSession {
  token_hash: string;
  link_id: string;
  created_at: string;
  expires_at: string;
}

interface Database {
  documents: Document[];
  sign_fields: SignField[];
  signing_links: SigningLink[];
  audit_logs: AuditLog[];
  signing_sessions: SigningSession[];
}

function createEmptyDb(): Database {
  return { documents: [], sign_fields: [], signing_links: [], audit_logs: [], signing_sessions: [] };
}

function normalizeDb(value: Partial<Database>): Database {
  return {
    documents: Array.isArray(value.documents) ? value.documents : [],
    sign_fields: Array.isArray(value.sign_fields) ? value.sign_fields : [],
    signing_links: Array.isArray(value.signing_links) ? value.signing_links : [],
    audit_logs: Array.isArray(value.audit_logs) ? value.audit_logs : [],
    signing_sessions: Array.isArray(value.signing_sessions) ? value.signing_sessions : [],
  };
}

function readLocalDb(): Database {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const emptyDb = createEmptyDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(emptyDb, null, 2));
    return emptyDb;
  }
  return normalizeDb(JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')));
}

function writeLocalDb(data: Database): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

let localMutationQueue: Promise<void> = Promise.resolve();

async function mutateDb<T>(mutation: (db: Database) => T): Promise<T> {
  if (!isNetlify) {
    const operation = localMutationQueue.then(() => {
      const db = readLocalDb();
      const result = mutation(db);
      writeLocalDb(db);
      return result;
    });
    localMutationQueue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  const store = await getNetlifyStore('database');
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
    const snapshot = await store.getWithMetadata(DB_KEY, { type: 'text' });
    const db = snapshot ? normalizeDb(JSON.parse(snapshot.data) as Partial<Database>) : createEmptyDb();
    const result = mutation(db);
    const serialized = JSON.stringify(db, null, 2);

    if (!snapshot) {
      const write = await store.set(DB_KEY, serialized, { onlyIfNew: true });
      if (write.modified) return result;
      continue;
    }

    if (!snapshot.etag) {
      throw new Error('Database blob is missing an ETag.');
    }
    const write = await store.set(DB_KEY, serialized, { onlyIfMatch: snapshot.etag });
    if (write.modified) return result;
  }

  throw new Error(`Database write conflicted ${MAX_WRITE_ATTEMPTS} times.`);
}

async function readDb(): Promise<Database> {
  if (isNetlify) {
    const store = await getNetlifyStore('database');
    const raw = await store.get(DB_KEY, { type: 'text' });
    if (!raw) {
      return createEmptyDb();
    }
    return normalizeDb(JSON.parse(raw) as Partial<Database>);
  } else {
    return readLocalDb();
  }
}

// Documents
export async function getAllDocuments(): Promise<Document[]> {
  const db = await readDb();
  return [...db.documents].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getDocumentById(id: string): Promise<Document | undefined> {
  const db = await readDb();
  return db.documents.find(d => d.id === id);
}

export async function createDocument(doc: Document): Promise<Document> {
  return mutateDb(db => {
    db.documents.push(doc);
    return doc;
  });
}

export async function updateDocument(id: string, updates: Partial<Document>): Promise<Document | undefined> {
  const updatedAt = new Date().toISOString();
  return mutateDb(db => {
    const idx = db.documents.findIndex(d => d.id === id);
    if (idx === -1) return undefined;
    db.documents[idx] = { ...db.documents[idx], ...updates, updated_at: updatedAt };
    return db.documents[idx];
  });
}

export async function deleteDocument(id: string): Promise<void> {
  await mutateDb(db => {
    db.documents = db.documents.filter(d => d.id !== id);
  });
}

/** Storage keys (PDFs and signature images) that belong to a document. */
function documentFileKeys(db: Database, document: Document): string[] {
  const keys = [document.original_pdf_path];
  if (document.signed_pdf_path) keys.push(document.signed_pdf_path);
  for (const link of db.signing_links) {
    if (link.document_id === document.id && link.signature_image_path) keys.push(link.signature_image_path);
  }
  return keys;
}

function removeDocumentRecords(db: Database, documentIds: Set<string>) {
  const linkIds = new Set(db.signing_links.filter(l => documentIds.has(l.document_id)).map(l => l.id));
  db.documents = db.documents.filter(d => !documentIds.has(d.id));
  db.sign_fields = db.sign_fields.filter(f => !documentIds.has(f.document_id));
  db.signing_links = db.signing_links.filter(l => !documentIds.has(l.document_id));
  db.signing_sessions = db.signing_sessions.filter(s => !linkIds.has(s.link_id));
  db.audit_logs = db.audit_logs.filter(l => !documentIds.has(l.document_id));
}

/**
 * Remove a document and every record attached to it (fields, links, signing
 * sessions, audit logs) in a single write. Returns the storage keys the caller
 * should delete, or null when the document doesn't exist.
 */
export async function removeDocumentCascade(id: string): Promise<string[] | null> {
  return mutateDb(db => {
    const document = db.documents.find(d => d.id === id);
    if (!document) return null;
    const keys = documentFileKeys(db, document);
    removeDocumentRecords(db, new Set([id]));
    return keys;
  });
}

/**
 * Remove every document created before `cutoff`, with all attached records.
 * Returns the storage keys the caller should delete.
 */
export async function removeDocumentsCreatedBefore(cutoff: Date): Promise<{ documentIds: string[]; fileKeys: string[] }> {
  const cutoffIso = cutoff.toISOString();
  return mutateDb(db => {
    const expired = db.documents.filter(d => d.created_at < cutoffIso);
    // Also sweep records left behind by documents deleted before cascading deletes existed.
    const liveIds = new Set(db.documents.map(d => d.id));
    const orphanIds = new Set([...db.sign_fields, ...db.signing_links, ...db.audit_logs]
      .map(item => item.document_id)
      .filter(documentId => !liveIds.has(documentId)));
    if (!expired.length && !orphanIds.size) return { documentIds: [], fileKeys: [] };
    const fileKeys = [
      ...expired.flatMap(document => documentFileKeys(db, document)),
      ...db.signing_links.filter(l => orphanIds.has(l.document_id) && l.signature_image_path).map(l => l.signature_image_path as string),
    ];
    removeDocumentRecords(db, new Set([...expired.map(d => d.id), ...orphanIds]));
    return { documentIds: expired.map(d => d.id), fileKeys };
  });
}

// Sign Fields
export async function getSignFields(documentId: string): Promise<SignField[]> {
  const db = await readDb();
  return db.sign_fields.filter(f => f.document_id === documentId);
}

export async function createSignField(field: SignField): Promise<SignField> {
  return mutateDb(db => {
    db.sign_fields.push(field);
    return field;
  });
}

export async function deleteSignField(id: string): Promise<void> {
  await mutateDb(db => {
    db.sign_fields = db.sign_fields.filter(f => f.id !== id);
  });
}

export async function deleteSignFields(documentId: string): Promise<void> {
  await mutateDb(db => {
    db.sign_fields = db.sign_fields.filter(f => f.document_id !== documentId);
  });
}

export async function updateSignField(id: string, updates: Partial<SignField>): Promise<SignField | undefined> {
  return mutateDb(db => {
    const idx = db.sign_fields.findIndex(f => f.id === id);
    if (idx === -1) return undefined;
    db.sign_fields[idx] = { ...db.sign_fields[idx], ...updates };
    return db.sign_fields[idx];
  });
}

/** Signers whose fields are frozen: they have a signed link or an active pending one. */
function lockedSignerIndexes(db: Database, documentId: string, now: Date): Set<number> {
  return new Set(db.signing_links
    .filter(l => l.document_id === documentId)
    .filter(l => l.status === 'signed' || !l.expires_at || new Date(l.expires_at) > now)
    .map(l => l.signer_index));
}

const fieldKey = (f: Pick<SignField, 'page_number' | 'x' | 'y' | 'width' | 'height'>) =>
  [f.page_number, f.x, f.y, f.width, f.height].map(n => Math.round(n * 1e4)).join(':');

export type FieldInput = Pick<SignField, 'page_number' | 'x' | 'y' | 'width' | 'height' | 'signer_index'>;

export type ReplaceSignFieldsResult =
  | { status: 'saved'; fields: SignField[] }
  | { status: 'not_found' }
  | { status: 'document_signed' }
  | { status: 'locked'; signer_index: number };

/**
 * Replace a document's fields in one write. Fields of locked signers (signed,
 * or with an active link) are kept exactly as stored; a request that tries to
 * add, move, resize or remove one is rejected.
 */
export async function replaceSignFields(documentId: string, inputs: FieldInput[], now = new Date()): Promise<ReplaceSignFieldsResult> {
  return mutateDb(db => {
    const docIdx = db.documents.findIndex(d => d.id === documentId);
    if (docIdx === -1) return { status: 'not_found' };
    if (db.documents[docIdx].status === 'signed') return { status: 'document_signed' };

    const locked = lockedSignerIndexes(db, documentId, now);
    const existing = db.sign_fields.filter(f => f.document_id === documentId);
    for (const signerIndex of locked) {
      const stored = existing.filter(f => f.signer_index === signerIndex).map(fieldKey).sort();
      const incoming = inputs.filter(f => f.signer_index === signerIndex).map(fieldKey).sort();
      if (stored.length !== incoming.length || stored.some((key, i) => key !== incoming[i])) {
        return { status: 'locked', signer_index: signerIndex };
      }
    }

    const createdAt = now.toISOString();
    const kept = existing.filter(f => locked.has(f.signer_index)).map(f => ({ ...f, is_locked: true }));
    const created: SignField[] = inputs
      .filter(f => !locked.has(f.signer_index))
      .map(f => ({
        id: crypto.randomUUID(),
        document_id: documentId,
        page_number: f.page_number,
        x: f.x,
        y: f.y,
        width: f.width,
        height: f.height,
        signer_index: f.signer_index,
        created_at: createdAt,
        is_locked: false,
      }));

    db.sign_fields = [...db.sign_fields.filter(f => f.document_id !== documentId), ...kept, ...created];
    if (db.documents[docIdx].status === 'draft') {
      db.documents[docIdx] = { ...db.documents[docIdx], status: 'active', updated_at: createdAt };
    }
    return { status: 'saved', fields: [...kept, ...created] };
  });
}

export type CreateLinkResult = 'created' | 'not_found' | 'document_signed' | 'invalid_signer' | 'slot_taken';

/**
 * Create a signing link only if its signer slot is valid and free (no signed
 * link and no active pending one), and lock that signer's fields in the same write.
 */
export async function createSigningLinkForFreeSlot(link: SigningLink, now = new Date()): Promise<CreateLinkResult> {
  return mutateDb(db => {
    const document = db.documents.find(d => d.id === link.document_id);
    if (!document) return 'not_found';
    if (document.status === 'signed') return 'document_signed';
    if (link.signer_index < 1 || link.signer_index > Math.max(document.signatory_count, 1)) return 'invalid_signer';
    if (lockedSignerIndexes(db, link.document_id, now).has(link.signer_index)) return 'slot_taken';
    db.signing_links.push(link);
    db.sign_fields = db.sign_fields.map(f =>
      f.document_id === link.document_id && f.signer_index === link.signer_index ? { ...f, is_locked: true } : f);
    return 'created';
  });
}

export type UpdateSignatoryCountResult =
  | { status: 'updated'; document: Document }
  | { status: 'not_found' }
  | { status: 'document_signed' }
  | { status: 'below_linked'; minimum: number };

/** Change the signatory count, refusing to drop slots that already have a link. */
export async function updateSignatoryCount(documentId: string, count: number, now = new Date()): Promise<UpdateSignatoryCountResult> {
  return mutateDb(db => {
    const idx = db.documents.findIndex(d => d.id === documentId);
    if (idx === -1) return { status: 'not_found' };
    if (db.documents[idx].status === 'signed') return { status: 'document_signed' };
    const minimum = Math.max(0, ...lockedSignerIndexes(db, documentId, now));
    if (count < minimum) return { status: 'below_linked', minimum };
    db.documents[idx] = { ...db.documents[idx], signatory_count: count, updated_at: now.toISOString() };
    return { status: 'updated', document: db.documents[idx] };
  });
}

export type DeleteSignFieldResult = 'deleted' | 'not_found' | 'locked';

export async function deleteUnlockedSignField(documentId: string, fieldId: string, now = new Date()): Promise<DeleteSignFieldResult> {
  return mutateDb(db => {
    const field = db.sign_fields.find(f => f.id === fieldId && f.document_id === documentId);
    const document = db.documents.find(d => d.id === documentId);
    if (!field || !document) return 'not_found';
    if (document.status === 'signed' || lockedSignerIndexes(db, documentId, now).has(field.signer_index)) return 'locked';
    db.sign_fields = db.sign_fields.filter(f => f.id !== fieldId);
    return 'deleted';
  });
}

// Signing Links
export async function getSigningLinkById(id: string): Promise<SigningLink | undefined> {
  const db = await readDb();
  return db.signing_links.find(l => l.id === id);
}

export async function getSigningLinks(documentId: string): Promise<SigningLink[]> {
  const db = await readDb();
  return db.signing_links.filter(l => l.document_id === documentId);
}

export async function createSigningLink(link: SigningLink): Promise<SigningLink> {
  return mutateDb(db => {
    db.signing_links.push(link);
    return link;
  });
}

export async function updateSigningLink(id: string, updates: Partial<SigningLink>): Promise<SigningLink | undefined> {
  return mutateDb(db => {
    const idx = db.signing_links.findIndex(l => l.id === id);
    if (idx === -1) return undefined;
    db.signing_links[idx] = { ...db.signing_links[idx], ...updates };
    return db.signing_links[idx];
  });
}

export async function createSigningSession(session: SigningSession): Promise<void> {
  await mutateDb(db => {
    const now = new Date(session.created_at);
    db.signing_sessions = db.signing_sessions
      .filter(item => new Date(item.expires_at) > now)
      .filter(item => item.token_hash !== session.token_hash);
    db.signing_sessions.push(session);
  });
}

export async function getSigningSession(linkId: string, tokenHash: string, now = new Date()): Promise<SigningSession | undefined> {
  const db = await readDb();
  const session = db.signing_sessions.find(item => item.link_id === linkId && item.token_hash === tokenHash && new Date(item.expires_at) > now);
  if (db.signing_sessions.some(item => new Date(item.expires_at) <= now)) {
    await mutateDb(current => {
      current.signing_sessions = current.signing_sessions.filter(item => new Date(item.expires_at) > now);
    });
  }
  return session;
}

export type RecordSigningSubmissionResult =
  | { status: 'recorded'; link: SigningLink }
  | { status: 'already_signed' | 'document_signed' | 'expired' | 'not_found' };

export async function recordSigningSubmission(
  id: string,
  signatureImagePath: string,
  signedAt: string,
  auditLog: AuditLog,
): Promise<RecordSigningSubmissionResult> {
  return mutateDb(db => {
    const idx = db.signing_links.findIndex(link => link.id === id);
    if (idx === -1) return { status: 'not_found' };

    const currentLink = db.signing_links[idx];
    if (currentLink.status === 'signed') return { status: 'already_signed' };
    if (currentLink.expires_at && new Date(currentLink.expires_at) < new Date(signedAt)) {
      return { status: 'expired' };
    }
    const document = db.documents.find(item => item.id === currentLink.document_id);
    if (!document) return { status: 'not_found' };
    if (document.status === 'signed') return { status: 'document_signed' };

    const updatedLink: SigningLink = {
      ...currentLink,
      status: 'signed',
      signature_image_path: signatureImagePath,
      signed_at: signedAt,
    };
    db.signing_links[idx] = updatedLink;
    db.audit_logs.push(auditLog);
    return { status: 'recorded', link: updatedLink };
  });
}

export type CompleteDocumentSigningResult = 'completed' | 'already_completed' | 'not_found' | 'not_ready';

export async function completeDocumentSigning(
  documentId: string,
  signedPdfPath: string,
  completedAt: string,
  auditLog: AuditLog,
): Promise<CompleteDocumentSigningResult> {
  return mutateDb(db => {
    const idx = db.documents.findIndex(document => document.id === documentId);
    if (idx === -1) return 'not_found';
    const document = db.documents[idx];
    if (document.status === 'signed' && document.signed_pdf_path) {
      return 'already_completed';
    }

    // signatory_count can be 0 for documents whose signatory count was never
    // explicitly saved. Mirror getCompletedSigners' handling: a signature
    // document always requires at least one signer.
    const requiredSignerCount = Math.max(document.signatory_count, 1);
    const completedSignerIndexes = new Set(
      db.signing_links
        .filter(link => link.document_id === documentId && link.status === 'signed' && link.signature_image_path)
        .map(link => link.signer_index),
    );
    for (let signerIndex = 1; signerIndex <= requiredSignerCount; signerIndex += 1) {
      if (!completedSignerIndexes.has(signerIndex)) return 'not_ready';
    }

    db.documents[idx] = {
      ...document,
      status: 'signed',
      signed_pdf_path: signedPdfPath,
      updated_at: completedAt,
    };
    db.audit_logs.push(auditLog);
    return 'completed';
  });
}

export async function rollbackSigningSubmission(
  id: string,
  signatureImagePath: string,
  auditLogId: string,
): Promise<boolean> {
  return mutateDb(db => {
    const idx = db.signing_links.findIndex(link => link.id === id);
    if (idx === -1) return false;
    const link = db.signing_links[idx];
    const document = db.documents.find(item => item.id === link.document_id);
    if (document?.status === 'signed' || link.signature_image_path !== signatureImagePath) return false;

    db.signing_links[idx] = {
      ...link,
      status: 'pending',
      signature_image_path: null,
      signed_at: null,
    };
    db.audit_logs = db.audit_logs.filter(log => log.id !== auditLogId);
    return true;
  });
}

// Audit Logs
export async function getAuditLogs(documentId: string): Promise<AuditLog[]> {
  const db = await readDb();
  return db.audit_logs
    .filter(l => l.document_id === documentId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function createAuditLog(log: AuditLog): Promise<AuditLog> {
  return mutateDb(db => {
    db.audit_logs.push(log);
    return log;
  });
}

export async function deleteAuditLogs(documentId: string): Promise<void> {
  await mutateDb(db => {
    db.audit_logs = db.audit_logs.filter(l => l.document_id !== documentId);
  });
}
