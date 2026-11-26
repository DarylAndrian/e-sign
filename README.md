# E-Sign — Electronic Document Signing Platform

A web application for uploading PDF documents, defining signature fields, and collecting legally-style electronic signatures from multiple signatories — all in the browser.

## Features

- **PDF Upload & Management** — Upload PDF documents, track their status (`draft` → `active` → `signed`)
- **Visual Signature Field Placement** — Draw rectangular signature areas directly on the PDF preview and assign them to specific signatories
- **Multi-Signatory Support** — Configure up to 20 signatories per document, each with their own signing link and assigned fields
- **Password-Protected Signing Links** — Each signing link is secured with a password (auto-generated or manually set)
- **Signature Drawing & Upload** — Signatories can draw their signature on a canvas or upload a PNG/JPG image
- **Signed PDF Generation** — Once all parties have signed, the system merges all signatures onto the original PDF using `pdf-lib`
- **Audit Trail** — All actions are logged with timestamps and actor details
- **Netlify Blobs Storage** — Uses Netlify Blobs for persistent storage on Netlify; falls back to local filesystem for development

## Tech Stack

- **Framework:** [Next.js 15](https://nextjs.org/) (App Router)
- **Styling:** [Tailwind CSS 4](https://tailwindcss.com/)
- **PDF Handling:** [pdf-lib](https://pdf-lib.js.org/) (signing), [pdf.js](https://mozilla.github.io/pdf.js/) (preview)
- **Signature Capture:** built-in canvas signature pad
- **Storage:** Local filesystem (dev) / [Netlify Blobs](https://docs.netlify.com/platform/limitations-and-considerations/#blobs) (production)
- **Deployment:** [Netlify](https://www.netlify.com/)

## Getting Started

### Prerequisites

- Node.js 20+
- npm

### Local Development

1. Clone the repository:

   ```bash
   git clone https://github.com/DarylAndrian/e-sign.git
   cd e-sign
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Run the development server:

   ```bash
   npm run dev
   ```

4. Open [http://localhost:3000](http://localhost:3000) in your browser and sign in (default: `admin` / `admin123`).

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `ADMIN_USERNAME` | `admin` | Admin login username |
| `ADMIN_PASSWORD` | `admin123` | Admin login password — **change this in production** |
| `AUTH_SECRET` | dev-only fallback | Secret used to sign admin session cookies — **set a long random value in production** |
| `RETENTION_DAYS` | `7` | Documents, their PDFs, signatures, links and audit logs are deleted this many days after upload |

Expired documents are removed automatically the next time the dashboard or a signing link is opened (checked at most every 10 minutes per server instance).

### Project Structure

```
src/
├── app/
│   ├── page.tsx                      # Landing page
│   ├── admin/
│   │   ├── page.tsx                  # Admin dashboard (document list)
│   │   └── documents/[id]/page.tsx   # Document detail & field placement
│   ├── sign/
│   │   ├── [linkId]/page.tsx         # Signing page (password entry + signature)
│   │   └── [linkId]/view/page.tsx    # View signed document
│   └── api/
│       ├── documents/                # CRUD for documents
│       ├── documents/[id]/fields/    # CRUD for signature fields
│       ├── documents/[id]/links/     # CRUD for signing links
│       ├── documents/[id]/logs/      # Audit logs
│       ├── sign/[linkId]/verify/     # Password verification
│       ├── sign/[linkId]/submit/     # Signature submission
│       └── uploads/[filename]/       # File serving
├── components/                       # Shared React components
└── lib/
    ├── db.ts                         # Database layer (filesystem / Netlify Blobs)
    └── storage.ts                    # File storage layer (filesystem / Netlify Blobs)
```

## Deployment

This project is configured for deployment on **Netlify**.

### Deploy via Netlify UI

1. Push your code to GitHub.
2. Go to [app.netlify.com](https://app.netlify.com/) and click **Add new site → Import an existing project**.
3. Select your repository.
4. Netlify will auto-detect the settings from `netlify.toml`:
   - **Build command:** `npm run build`
   - **Publish directory:** `.next`
   - **Plugin:** `@netlify/next`
5. Click **Deploy site**.

### Deploy via Netlify CLI

```bash
npm install -g netlify-cli
netlify login
netlify init
netlify deploy --prod
```

### How It Works on Netlify

- The `@netlify/next` plugin handles Next.js server-side rendering, API routes, and middleware as Netlify Functions.
- Database and file storage automatically switch to **Netlify Blobs** when the `NETLIFY` environment variable is present (set automatically by Netlify).
- Locally, the app uses the filesystem (`data/` and `uploads/` directories) for storage.

## License

This project is private.