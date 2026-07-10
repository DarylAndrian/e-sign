import fs from 'fs';
import path from 'path';

const isNetlify = !!process.env.NETLIFY || !!process.env.SITE_ID || !!process.env.URL;
const UPLOADS_DIR = path.join(process.cwd(), 'uploads');

/**
 * Store a file (PDF or signature image).
 * On Netlify: uses Netlify Blobs.
 * Locally: uses filesystem.
 */
export async function storeFile(key: string, data: Buffer | Uint8Array): Promise<void> {
    if (isNetlify) {
        const { getStore } = await import('@netlify/blobs');
        const store = getStore('files');
        const ab = new Uint8Array(data).buffer as ArrayBuffer;
        await store.set(key, ab);
    } else {
        if (!fs.existsSync(UPLOADS_DIR)) {
            fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        }
        fs.writeFileSync(path.join(UPLOADS_DIR, key), data);
    }
}

/**
 * Retrieve a file.
 * Returns null if not found.
 */
export async function getFile(key: string): Promise<Buffer | null> {
    if (isNetlify) {
        const { getStore } = await import('@netlify/blobs');
        const store = getStore('files');
        const data = await store.get(key, { type: 'arrayBuffer' });
        if (!data) return null;
        return Buffer.from(data);
    } else {
        const filePath = path.join(UPLOADS_DIR, key);
        if (!fs.existsSync(filePath)) return null;
        return fs.readFileSync(filePath);
    }
}

/**
 * Delete a file.
 */
export async function deleteFile(key: string): Promise<void> {
    if (isNetlify) {
        const { getStore } = await import('@netlify/blobs');
        const store = getStore('files');
        await store.delete(key);
    } else {
        const filePath = path.join(UPLOADS_DIR, key);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
    }
}