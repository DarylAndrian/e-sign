"use client";

import {
  ArrowDownUp,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  ClipboardList,
  Clock3,
  Download,
  Ellipsis,
  ExternalLink,
  FileCheck2,
  FilePlus2,
  Files,
  Link2,
  PenLine,
  Plus,
  Search,
  Signature,
  Trash2,
  UploadCloud,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AppShell, PageHeader } from "@/components/AppShell";
import { EmptyState, InlineAlert, PageLoading, Spinner } from "@/components/Feedback";
import {
  Badge,
  Button,
  Card,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  FieldLabel,
  Input,
  Select,
} from "@/components/ui/primitives";
import { expiryLabel, type AuditLog, type DocumentSummary } from "@/lib/api-types";
import { friendlyError, requestJson } from "@/lib/client";

type SortOrder = "newest" | "oldest";

function statusTone(status: string): "neutral" | "primary" | "success" {
  if (status === "active") return "primary";
  if (status === "signed") return "success";
  return "neutral";
}

function formatDate(value: string, includeTime = false) {
  const date = new Date(value);
  return new Intl.DateTimeFormat(undefined, includeTime
    ? { dateStyle: "medium", timeStyle: "short" }
    : { dateStyle: "medium" }).format(date);
}

function auditIcon(action: string) {
  const className = "h-4 w-4";
  switch (action) {
    case "document_created": return <FilePlus2 className={className} aria-hidden="true" />;
    case "fields_saved": return <PenLine className={className} aria-hidden="true" />;
    case "link_created": return <Link2 className={className} aria-hidden="true" />;
    case "link_expired": return <Clock3 className={className} aria-hidden="true" />;
    case "document_signed": return <Signature className={className} aria-hidden="true" />;
    case "all_signed": return <CheckCircle2 className={className} aria-hidden="true" />;
    case "document_deleted": return <Trash2 className={className} aria-hidden="true" />;
    default: return <ClipboardList className={className} aria-hidden="true" />;
  }
}

function Progress({ document }: { document: DocumentSummary }) {
  const total = Math.max(document.signatory_count || document.link_count, 0);
  const complete = Math.min(document.signed_count, total);
  const percent = total > 0 ? Math.round((complete / total) * 100) : 0;
  return (
    <div className="min-w-28" aria-label={`${complete} of ${total} signatories signed`}>
      <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted">
        <span>{total ? `${complete}/${total} signed` : "Not configured"}</span>
        {total > 0 && <span>{percent}%</span>}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [showUpload, setShowUpload] = useState(false);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState<SortOrder>("newest");
  const [showLogModal, setShowLogModal] = useState(false);
  const [logDocTitle, setLogDocTitle] = useState("");
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DocumentSummary | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const router = useRouter();

  const fetchDocuments = async () => {
    setLoadError("");
    try {
      setDocuments(await requestJson<DocumentSummary[]>("/api/documents"));
    } catch (error) {
      setLoadError(friendlyError(error, "We couldn't load your documents."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchDocuments(); }, []);

  const metrics = useMemo(() => ({
    total: documents.length,
    active: documents.filter((document) => document.status === "active").length,
    signed: documents.filter((document) => document.status === "signed").length,
    draft: documents.filter((document) => document.status === "draft").length,
  }), [documents]);

  const visibleDocuments = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return documents
      .filter((document) => status === "all" || document.status === status)
      .filter((document) => !normalized || document.title.toLowerCase().includes(normalized) || document.id.toLowerCase().includes(normalized))
      .sort((a, b) => sort === "newest"
        ? b.created_at.localeCompare(a.created_at)
        : a.created_at.localeCompare(b.created_at));
  }, [documents, query, sort, status]);

  const handleUpload = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file || !title.trim()) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setUploadError("Choose a PDF file to upload.");
      return;
    }
    setUploading(true);
    setUploadError("");
    const formData = new FormData();
    formData.append("title", title.trim());
    formData.append("file", file);
    try {
      const document = await requestJson<DocumentSummary>("/api/documents", { method: "POST", body: formData });
      setTitle("");
      setFile(null);
      setShowUpload(false);
      router.push(`/admin/documents/${document.id}`);
    } catch (error) {
      setUploadError(friendlyError(error, "We couldn't upload that PDF."));
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeletingId(deleteTarget.id);
    setLoadError("");
    try {
      await requestJson(`/api/documents/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      await fetchDocuments();
    } catch (error) {
      setLoadError(friendlyError(error, "We couldn't delete that document."));
    } finally {
      setDeletingId(null);
    }
  };

  const handleViewLogs = async (document: DocumentSummary) => {
    setLogDocTitle(document.title);
    setLoadingLogs(true);
    setLogsError("");
    setShowLogModal(true);
    try {
      setAuditLogs(await requestJson<AuditLog[]>(`/api/documents/${document.id}/logs`));
    } catch (error) {
      setLogsError(friendlyError(error, "We couldn't load the audit log."));
    } finally {
      setLoadingLogs(false);
    }
  };

  const actionsFor = (document: DocumentSummary) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Actions for ${document.title}`}>
          <Ellipsis className="h-5 w-5" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => router.push(`/admin/documents/${document.id}`)}>
            <PenLine className="h-4 w-4" aria-hidden="true" /> Edit document
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => handleViewLogs(document)}>
            <ClipboardList className="h-4 w-4" aria-hidden="true" /> View audit log
          </DropdownMenuItem>
          <DropdownMenuItem destructive onSelect={() => setDeleteTarget(document)}>
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete document
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenu>
  );

  return (
    <AppShell actions={
      <Button size="sm" onClick={() => setShowUpload(true)} aria-label="Upload PDF">
        <Plus className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Upload PDF</span>
        <span className="sm:hidden">Upload</span>
      </Button>
    }>
      <PageHeader
        eyebrow="Document operations"
        title="Documents"
        description="Prepare signature fields, share secure links, and track every document through completion. Documents and their files are deleted automatically after the retention period."
      />

      {loadError && <InlineAlert message={loadError} onRetry={() => { setLoading(true); fetchDocuments(); }} className="mt-6" />}

      <section aria-label="Document overview" className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "All documents", value: metrics.total, icon: Files, tone: "text-primary-text" },
          { label: "In progress", value: metrics.active, icon: CircleDashed, tone: "text-primary-text" },
          { label: "Completed", value: metrics.signed, icon: FileCheck2, tone: "text-success" },
          { label: "Drafts", value: metrics.draft, icon: PenLine, tone: "text-muted" },
        ].map((metric) => (
          <Card key={metric.label} className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-muted sm:text-sm">{metric.label}</p>
                <p className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{metric.value}</p>
              </div>
              <div className={`rounded-xl bg-surface-subtle p-2.5 ${metric.tone}`}>
                <metric.icon className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>
          </Card>
        ))}
      </section>

      <Card className="mt-6 overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden="true" />
            <Input aria-label="Search documents" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by title or ID" className="pl-9" />
          </div>
          <div className="grid grid-cols-2 gap-2 lg:flex">
            <Select aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value)} className="lg:w-40">
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="active">In progress</option>
              <option value="signed">Completed</option>
            </Select>
            <div className="relative">
              <ArrowDownUp className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden="true" />
              <Select aria-label="Sort documents" value={sort} onChange={(event) => setSort(event.target.value as SortOrder)} className="pl-9 lg:w-40">
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </Select>
            </div>
          </div>
        </div>

        {loading ? (
          <PageLoading label="Loading documents…" />
        ) : visibleDocuments.length === 0 ? (
          <EmptyState
            icon={Files}
            title={documents.length ? "No documents match" : "No documents yet"}
            description={documents.length ? "Adjust the search or filter to find what you need." : "Upload a PDF to configure signatories and begin collecting signatures."}
            action={!documents.length ? <Button onClick={() => setShowUpload(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Upload your first PDF</Button> : undefined}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[850px] text-left text-sm">
                <caption className="sr-only">Documents and signing progress</caption>
                <thead className="bg-surface-subtle text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-3.5">Document</th>
                    <th scope="col" className="px-5 py-3.5">Progress</th>
                    <th scope="col" className="px-5 py-3.5">Status</th>
                    <th scope="col" className="px-5 py-3.5">Created</th>
                    <th scope="col" className="px-5 py-3.5">Files</th>
                    <th scope="col" className="px-5 py-3.5"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleDocuments.map((document) => (
                    <tr key={document.id} className="transition-colors hover:bg-surface-subtle/70">
                      <td className="px-5 py-4">
                        <Link href={`/admin/documents/${document.id}`} className="inline-flex min-h-11 items-center font-bold text-foreground hover:text-primary-text">{document.title}</Link>
                        <p className="mt-1 max-w-52 truncate font-mono text-xs text-subtle" title={document.id}>{document.id}</p>
                      </td>
                      <td className="px-5 py-4"><Progress document={document} /></td>
                      <td className="px-5 py-4"><Badge tone={statusTone(document.status)}>{document.status === "active" ? "in progress" : document.status}</Badge></td>
                      <td className="whitespace-nowrap px-5 py-4 text-muted">{formatDate(document.created_at)}<span className="mt-1 block text-xs text-subtle" title={formatDate(document.expires_at, true)}>{expiryLabel(document.expires_at)}</span></td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-1">
                          <a href={`/api/uploads/${document.original_pdf_path}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 font-semibold text-primary-text hover:bg-surface-subtle">
                            <ExternalLink className="h-4 w-4" aria-hidden="true" /> Original
                          </a>
                          {document.signed_pdf_path && (
                            <a href={`/api/uploads/${document.signed_pdf_path}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 font-semibold text-success hover:bg-success-soft">
                              <Download className="h-4 w-4" aria-hidden="true" /> Signed
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-4 text-right">{actionsFor(document)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-border md:hidden">
              {visibleDocuments.map((document) => (
                <article key={document.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Badge tone={statusTone(document.status)}>{document.status === "active" ? "in progress" : document.status}</Badge>
                      <h2 className="mt-2 truncate text-base font-bold text-foreground">{document.title}</h2>
                      <p className="mt-1 text-xs text-muted">Created {formatDate(document.created_at)} · <span title={formatDate(document.expires_at, true)}>{expiryLabel(document.expires_at)}</span></p>
                    </div>
                    {actionsFor(document)}
                  </div>
                  <div className="mt-4"><Progress document={document} /></div>
                  <div className="mt-4 flex items-center gap-2 border-t border-border pt-3">
                    <Link href={`/admin/documents/${document.id}`} className="inline-flex min-h-11 flex-1 items-center justify-between rounded-[10px] bg-primary px-3 text-sm font-bold text-white">
                      Open document <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    <a href={`/api/uploads/${document.original_pdf_path}`} target="_blank" rel="noreferrer" className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-border bg-surface text-primary-text" aria-label={`View original PDF for ${document.title}`}>
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </Card>

      <Dialog
        open={showUpload}
        onOpenChange={(open) => { setShowUpload(open); if (!open) setUploadError(""); }}
        title="Upload a document"
        description="Add a PDF, then configure who needs to sign and where their signatures belong."
        footer={
          <>
            <Button variant="outline" onClick={() => setShowUpload(false)} disabled={uploading}>Cancel</Button>
            <Button type="submit" form="upload-document-form" disabled={uploading || !file || !title.trim()}>
              {uploading ? <Spinner className="h-4 w-4" /> : <UploadCloud className="h-4 w-4" aria-hidden="true" />}
              {uploading ? "Uploading…" : "Upload and configure"}
            </Button>
          </>
        }
      >
        <form id="upload-document-form" onSubmit={handleUpload} className="space-y-5">
          <div>
            <FieldLabel htmlFor="document-title">Document title</FieldLabel>
            <Input id="document-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Employment contract" required disabled={uploading} autoFocus />
          </div>
          <div>
            <FieldLabel htmlFor="document-file">PDF file</FieldLabel>
            <label htmlFor="document-file" className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-[14px] border-2 border-dashed border-border bg-surface-subtle px-5 py-6 text-center transition-colors hover:border-primary">
              <UploadCloud className="h-7 w-7 text-primary-text" aria-hidden="true" />
              <span className="mt-3 text-sm font-bold text-foreground">{file ? file.name : "Choose a PDF to upload"}</span>
              <span className="mt-1 text-xs text-muted">PDF format only</span>
            </label>
            <input id="document-file" type="file" accept=".pdf,application/pdf" onChange={(event) => setFile(event.target.files?.[0] || null)} className="sr-only" required disabled={uploading} />
          </div>
          {uploadError && <InlineAlert message={uploadError} />}
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => { if (!open && !deletingId) setDeleteTarget(null); }}
        title="Delete this document?"
        description={deleteTarget ? `“${deleteTarget.title}” and its signing data will be permanently removed. This cannot be undone.` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={Boolean(deletingId)}>Keep document</Button>
            <Button variant="danger" onClick={handleDelete} disabled={Boolean(deletingId)}>
              {deletingId ? <Spinner className="h-4 w-4" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
              {deletingId ? "Deleting…" : "Delete permanently"}
            </Button>
          </>
        }
      ><p className="text-sm text-muted">The original PDF, saved signature images, generated PDF, and audit entries associated with it will be deleted.</p></Dialog>

      <Dialog open={showLogModal} onOpenChange={setShowLogModal} title={`Audit log${logDocTitle ? ` — ${logDocTitle}` : ""}`} description="A chronological record of document activity." size="lg">
        {loadingLogs ? <PageLoading label="Loading audit log…" /> : logsError ? <InlineAlert message={logsError} /> : auditLogs.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted">No audit activity has been recorded.</div>
        ) : (
          <ol className="relative ml-3 space-y-5 border-l border-border pl-6">
            {auditLogs.map((log) => (
              <li key={log.id} className="relative">
                <span className="absolute -left-[2.15rem] top-0 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface text-primary-text">{auditIcon(log.action)}</span>
                <div className="rounded-xl bg-surface-subtle p-4">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                    <p className="text-sm font-bold capitalize text-foreground">{log.action.replaceAll("_", " ")}</p>
                    <time className="text-xs text-subtle">{formatDate(log.created_at, true)}</time>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted">{log.details}</p>
                  <p className="mt-2 text-xs font-semibold text-subtle">Actor: {log.actor}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Dialog>
    </AppShell>
  );
}
