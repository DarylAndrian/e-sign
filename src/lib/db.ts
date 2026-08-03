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
