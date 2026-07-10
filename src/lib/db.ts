import fs from 'fs';
import path from 'path';

const isNetlify = !!process.env.NETLIFY || !!process.env.SITE_ID || !!process.env.URL;
const DATA_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const DB_KEY = 'database/db.json';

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

interface Database {
  documents: Document[];
  sign_fields: SignField[];
  signing_links: SigningLink[];
  audit_logs: AuditLog[];
}

const emptyDb: Database = { documents: [], sign_fields: [], signing_links: [], audit_logs: [] };

async function readDb(): Promise<Database> {
  if (isNetlify) {
    const { getStore } = await import('@netlify/blobs');
    const store = getStore('database');
    const raw = await store.get(DB_KEY, { type: 'text' });
    if (!raw) {
      await store.set(DB_KEY, JSON.stringify(emptyDb, null, 2));
      return { ...emptyDb };
    }
    return JSON.parse(raw);
  } else {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      fs.writeFileSync(DB_FILE, JSON.stringify(emptyDb, null, 2));
      return { ...emptyDb };
    }
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    return JSON.parse(raw);
  }
}

async function writeDb(data: Database): Promise<void> {
  if (isNetlify) {
    const { getStore } = await import('@netlify/blobs');
    const store = getStore('database');
    await store.set(DB_KEY, JSON.stringify(data, null, 2));
  } else {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
  }
}

// Documents
export async function getAllDocuments(): Promise<Document[]> {
  const db = await readDb();
  return db.documents.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getDocumentById(id: string): Promise<Document | undefined> {
  const db = await readDb();
  return db.documents.find(d => d.id === id);
}

export async function createDocument(doc: Document): Promise<Document> {
  const db = await readDb();
  db.documents.push(doc);
  await writeDb(db);
  return doc;
}

export async function updateDocument(id: string, updates: Partial<Document>): Promise<Document | undefined> {
  const db = await readDb();
  const idx = db.documents.findIndex(d => d.id === id);
  if (idx === -1) return undefined;
  db.documents[idx] = { ...db.documents[idx], ...updates, updated_at: new Date().toISOString() };
  await writeDb(db);
  return db.documents[idx];
}

export async function deleteDocument(id: string): Promise<void> {
  const db = await readDb();
  db.documents = db.documents.filter(d => d.id !== id);
  await writeDb(db);
}

// Sign Fields
export async function getSignFields(documentId: string): Promise<SignField[]> {
  const db = await readDb();
  return db.sign_fields.filter(f => f.document_id === documentId);
}

export async function createSignField(field: SignField): Promise<SignField> {
  const db = await readDb();
  db.sign_fields.push(field);
  await writeDb(db);
  return field;
}

export async function deleteSignField(id: string): Promise<void> {
  const db = await readDb();
  db.sign_fields = db.sign_fields.filter(f => f.id !== id);
  await writeDb(db);
}

export async function deleteSignFields(documentId: string): Promise<void> {
  const db = await readDb();
  db.sign_fields = db.sign_fields.filter(f => f.document_id !== documentId);
  await writeDb(db);
}

export async function updateSignField(id: string, updates: Partial<SignField>): Promise<SignField | undefined> {
  const db = await readDb();
  const idx = db.sign_fields.findIndex(f => f.id === id);
  if (idx === -1) return undefined;
  db.sign_fields[idx] = { ...db.sign_fields[idx], ...updates };
  await writeDb(db);
  return db.sign_fields[idx];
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
  const db = await readDb();
  db.signing_links.push(link);
  await writeDb(db);
  return link;
}

export async function updateSigningLink(id: string, updates: Partial<SigningLink>): Promise<SigningLink | undefined> {
  const db = await readDb();
  const idx = db.signing_links.findIndex(l => l.id === id);
  if (idx === -1) return undefined;
  db.signing_links[idx] = { ...db.signing_links[idx], ...updates };
  await writeDb(db);
  return db.signing_links[idx];
}

// Audit Logs
export async function getAuditLogs(documentId: string): Promise<AuditLog[]> {
  const db = await readDb();
  return db.audit_logs
    .filter(l => l.document_id === documentId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function createAuditLog(log: AuditLog): Promise<AuditLog> {
  const db = await readDb();
  db.audit_logs.push(log);
  await writeDb(db);
  return log;
}

export async function deleteAuditLogs(documentId: string): Promise<void> {
  const db = await readDb();
  db.audit_logs = db.audit_logs.filter(l => l.document_id !== documentId);
  await writeDb(db);
}
