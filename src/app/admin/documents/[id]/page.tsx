"use client";

import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clipboard,
  ExternalLink,
  Eye,
  EyeOff,
  FileSignature,
  KeyRound,
  Link2,
  LockKeyhole,
  Save,
  Send,
  Settings2,
  Trash2,
  UserRound,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell, PageHeader } from "@/components/AppShell";
import { InlineAlert, PageError, PageLoading, Spinner, Toast } from "@/components/Feedback";
import { PdfWorkspace, type PdfField } from "@/components/PdfWorkspace";
import { Badge, Button, Card, Dialog, FieldLabel, Input, Select } from "@/components/ui/primitives";
import { expiryLabel, type DocumentDetailData, type SigningLink } from "@/lib/api-types";
import { friendlyError, RequestError, requestJson } from "@/lib/client";

function generatedPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*";
  const values = new Uint32Array(16);
  crypto.getRandomValues(values);
  return Array.from(values, (value) => chars[value % chars.length]).join("");
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export default function DocumentDetail() {
  const params = useParams();
  const docId = params.id as string;
  const [doc, setDoc] = useState<DocumentDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [signatoryCount, setSignatoryCount] = useState(1);
  const [signerIndex, setSignerIndex] = useState(1);
  const [fieldsSaving, setFieldsSaving] = useState(false);
  const [fieldsSaved, setFieldsSaved] = useState(false);
  const [fieldsError, setFieldsError] = useState("");
  const [signatorySaving, setSignatorySaving] = useState(false);
  const [signatoryError, setSignatoryError] = useState("");
  const [signatoryName, setSignatoryName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [linkCreating, setLinkCreating] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [createdLink, setCreatedLink] = useState<(SigningLink & { password: string }) | null>(null);
  const [copyState, setCopyState] = useState("");
  const [copyError, setCopyError] = useState("");
  const [expireTarget, setExpireTarget] = useState<SigningLink | null>(null);
  const [expiring, setExpiring] = useState(false);
  const fieldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fieldRevision = useRef(0);
  const fieldsDirty = useRef(false);
  const countTouched = useRef(false);

  const fetchDoc = useCallback(async () => {
    setLoadError("");
    try {
      const data = await requestJson<DocumentDetailData>(`/api/documents/${docId}`);
      setDoc(data);
      setSignatoryCount(Math.max(data.signatory_count || 1, 1));
      setSignerIndex((current) => Math.min(Math.max(current, 1), Math.max(data.signatory_count, 1)));
    } catch (error) {
      setLoadError(friendlyError(error, "We couldn't load this document."));
    } finally {
      setLoading(false);
    }
  }, [docId]);

  useEffect(() => { fetchDoc(); }, [fetchDoc]);

  const isSignerLocked = useCallback((index: number) => Boolean(doc?.links.some((link) => link.signer_index === index && link.status === "pending" && !link.is_expired)), [doc?.links]);

  useEffect(() => {
    if (!doc || !countTouched.current || signatoryCount === doc.signatory_count || signatoryCount < 1 || signatoryCount > 20) return;
    if (countTimer.current) clearTimeout(countTimer.current);
    countTimer.current = setTimeout(async () => {
      setSignatorySaving(true);
      setSignatoryError("");
      try {
        await requestJson(`/api/documents/${docId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ signatory_count: signatoryCount }),
        });
        setDoc((current) => current ? { ...current, signatory_count: signatoryCount } : current);
        setSignerIndex((current) => Math.min(current, signatoryCount));
        countTouched.current = false;
      } catch (error) {
        setSignatoryError(friendlyError(error, "We couldn't save the number of signatories."));
      } finally {
        setSignatorySaving(false);
      }
    }, 600);
    return () => { if (countTimer.current) clearTimeout(countTimer.current); };
  }, [doc, docId, signatoryCount]);

  const saveFields = useCallback(async (fields: PdfField[], revision: number) => {
    setFieldsSaving(true);
    setFieldsSaved(false);
    setFieldsError("");
    try {
      const saved = await requestJson<PdfField[]>(`/api/documents/${docId}/fields`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields }),
      });
      if (revision === fieldRevision.current) {
        fieldsDirty.current = false;
        setDoc((current) => current ? { ...current, fields: saved, status: current.status === "draft" ? "active" : current.status } : current);
      }
      setFieldsSaved(true);
      window.setTimeout(() => setFieldsSaved(false), 2400);
    } catch (error) {
      if (error instanceof RequestError && error.status === 409) {
        // Server refused a change to locked fields: reload the stored layout.
        fieldsDirty.current = false;
        setLinkError(error.message);
        await fetchDoc();
      } else {
        setFieldsError(friendlyError(error, "We couldn't save your field changes."));
      }
    } finally {
      setFieldsSaving(false);
    }
  }, [docId, fetchDoc]);

  const handleFieldsChange = (fields: PdfField[]) => {
    if (!doc || doc.status === "signed") return;
    fieldRevision.current += 1;
    fieldsDirty.current = true;
    setDoc({ ...doc, fields });
    if (fieldTimer.current) clearTimeout(fieldTimer.current);
    const revision = fieldRevision.current;
    fieldTimer.current = setTimeout(() => saveFields(fields, revision), 800);
  };

  useEffect(() => () => { if (fieldTimer.current) clearTimeout(fieldTimer.current); }, []);

  const copyToClipboard = async (value: string, name: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyState(name);
      setCopyError("");
      window.setTimeout(() => setCopyState(""), 2200);
    } catch {
      setCopyError("We couldn't copy that value. Select it and copy it manually.");
    }
  };

  const createSigningLink = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!doc || !signatoryName.trim()) {
      setLinkError("Enter a signatory name before creating a link.");
      return;
    }
    if (!doc.fields.some((field) => field.signer_index === signerIndex)) {
      setLinkError(`Place at least one field for signatory #${signerIndex} first.`);
      return;
    }
    if (fieldsDirty.current || fieldsSaving) {
      setLinkError("Wait for the field changes to finish saving, then try again.");
      return;
    }
    setLinkCreating(true);
    setLinkError("");
    try {
      const data = await requestJson<SigningLink & { password: string }>(`/api/documents/${docId}/links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signatory_name: signatoryName.trim(), signer_index: signerIndex, password: password || undefined }),
      });
      setCreatedLink(data);
      setSignatoryName("");
      setPassword("");
      setShowPassword(false);
      await fetchDoc();
    } catch (error) {
      setLinkError(friendlyError(error, "We couldn't create the signing link."));
    } finally {
      setLinkCreating(false);
    }
  };

  const expireLink = async () => {
    if (!expireTarget) return;
    setExpiring(true);
    setLinkError("");
    try {
      await requestJson(`/api/documents/${docId}/links/${expireTarget.id}`, { method: "PATCH" });
      setExpireTarget(null);
      await fetchDoc();
    } catch (error) {
      setLinkError(friendlyError(error, "We couldn't cancel the signing link."));
    } finally {
      setExpiring(false);
    }
  };

  if (loading) return <AppShell><PageLoading label="Loading document…" /></AppShell>;
  if (loadError) return <AppShell><PageError title="We couldn't load this document" message={loadError} onRetry={() => { setLoading(true); fetchDoc(); }} action={<Link href="/admin" className="inline-flex min-h-11 items-center rounded-[10px] border border-border px-4 text-sm font-semibold">Dashboard</Link>} /></AppShell>;
  if (!doc) return <AppShell><PageError title="Document not found" message="It may have been deleted or the link is incorrect." action={<Link href="/admin" className="inline-flex min-h-11 items-center rounded-[10px] bg-primary px-4 text-sm font-semibold text-white">Back to documents</Link>} /></AppShell>;

  const activeSignerFields = doc.fields.filter((field) => field.signer_index === signerIndex);
  const completedLinks = doc.links.filter((link) => link.status === "signed").length;
  // signatory_count can be 0 for documents whose count was never explicitly
  // saved; fall back to the number of signed links so progress reads sensibly
  // (e.g. "1/1" rather than "1/0") and matches the completion logic.
  const effectiveSignatoryCount = Math.max(doc.signatory_count, 1);

  return (
    <AppShell actions={
      <a href={`/api/uploads/${doc.original_pdf_path}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-border bg-surface px-3 text-sm font-semibold text-foreground hover:bg-surface-subtle">
        <ExternalLink className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Original PDF</span><span className="sm:hidden">PDF</span>
      </a>
    }>
      <Link href="/admin" className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-lg pr-3 text-sm font-semibold text-muted hover:text-primary-text"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Documents</Link>
      <PageHeader
        eyebrow="Document setup"
        title={doc.title}
        description={`${doc.fields.length} signature field${doc.fields.length === 1 ? "" : "s"} · ${completedLinks}/${effectiveSignatoryCount} signatories completed · ${expiryLabel(doc.expires_at)} (${formatDate(doc.expires_at)})`}
        actions={<Badge tone={doc.status === "signed" ? "success" : doc.status === "active" ? "primary" : "neutral"}>{doc.status === "active" ? "in progress" : doc.status}</Badge>}
      />

      <nav aria-label="Document setup stages" className="mt-7 grid gap-3 sm:grid-cols-3">
        {[
          { number: 1, title: "Configure signers", detail: `${signatoryCount} required`, icon: UsersRound },
          { number: 2, title: "Place fields", detail: `${doc.fields.length} placed`, icon: FileSignature },
          { number: 3, title: "Share links", detail: `${doc.links.length} created`, icon: Send },
        ].map((stage) => (
          <a key={stage.number} href={`#stage-${stage.number}`} className="flex min-h-20 items-center gap-3 rounded-[14px] border border-border bg-surface px-4 shadow-sm transition-colors hover:border-primary/50">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-primary-text"><stage.icon className="h-5 w-5" aria-hidden="true" /></span>
            <span><span className="block text-xs font-bold uppercase tracking-wider text-subtle">Step {stage.number}</span><span className="block text-sm font-bold text-foreground">{stage.title}</span><span className="block text-xs text-muted">{stage.detail}</span></span>
          </a>
        ))}
      </nav>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card id="stage-1" className="scroll-mt-24 p-5 lg:col-start-2 lg:row-start-1">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-primary-text"><Settings2 className="h-5 w-5" aria-hidden="true" /></span>
            <div><p className="text-xs font-bold uppercase tracking-wider text-subtle">Step 1</p><h2 className="font-bold text-foreground">Configure signers</h2></div>
          </div>
          <div className="mt-5">
            <FieldLabel htmlFor="signatory-count">Number of signatories</FieldLabel>
            <Input id="signatory-count" type="number" min={1} max={20} value={signatoryCount} disabled={doc.status === "signed" || signatorySaving} onChange={(event) => { countTouched.current = true; setSignatoryCount(clampCount(Number(event.target.value))); }} />
            <div className="mt-2 min-h-5 text-xs text-muted" role="status" aria-live="polite">
              {signatorySaving ? <span className="inline-flex items-center gap-2"><Spinner className="h-3.5 w-3.5" /> Saving…</span> : signatoryError ? <span className="text-danger">{signatoryError}</span> : "Between 1 and 20 people can sign."}
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {Array.from({ length: signatoryCount }, (_, index) => index + 1).map((index) => {
              const link = doc.links.find((item) => item.signer_index === index && !item.is_expired);
              return <button type="button" key={index} onClick={() => setSignerIndex(index)} className={`min-h-14 rounded-[10px] border px-3 text-left text-sm transition-colors ${signerIndex === index ? "border-primary bg-indigo-50 text-indigo-950 dark:bg-indigo-950/40 dark:text-indigo-100" : "border-border bg-surface-subtle text-muted"}`}>
                <span className="block font-bold">Signer #{index}</span><span className="block truncate text-xs">{link ? link.status : "Not shared"}</span>
              </button>;
            })}
          </div>
        </Card>

        <Card id="stage-2" className="scroll-mt-24 p-4 sm:p-5 lg:col-start-1 lg:row-span-3 lg:row-start-1">
          <div className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div><p className="text-xs font-bold uppercase tracking-wider text-subtle">Step 2</p><h2 className="text-lg font-bold text-foreground">Place signature fields</h2><p className="mt-1 text-sm text-muted">Draw on the PDF, then move, resize, or fine-tune the selected field.</p></div>
            <div className="w-full sm:w-44"><FieldLabel htmlFor="active-signer" className="text-xs">Assign new fields to</FieldLabel><Select id="active-signer" value={signerIndex} onChange={(event) => setSignerIndex(Number(event.target.value))}>{Array.from({ length: signatoryCount }, (_, index) => <option key={index + 1} value={index + 1} disabled={isSignerLocked(index + 1)}>Signatory #{index + 1}{isSignerLocked(index + 1) ? " · locked" : ""}</option>)}</Select></div>
          </div>

          <div className="mt-4">
            {isSignerLocked(signerIndex) && <div className="mb-4 flex items-start gap-3 rounded-[10px] bg-warning-soft p-3 text-sm text-warning"><LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span>This signatory has an active link. Cancel the link before changing their fields.</span></div>}
            <PdfWorkspace pdfUrl={`/api/uploads/${doc.original_pdf_path}`} fields={doc.fields} editable={doc.status !== "signed" && !isSignerLocked(signerIndex)} activeSignerIndex={signerIndex} onFieldsChange={handleFieldsChange} />
          </div>

          <div className="mt-5 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-foreground">Fields for signatory #{signerIndex}</h3>
              <span className="text-xs font-semibold text-muted" role="status" aria-live="polite">
                {fieldsSaving ? <span className="inline-flex items-center gap-2"><Spinner className="h-3.5 w-3.5" /> Saving fields…</span> : fieldsError ? <button type="button" className="text-danger underline" onClick={() => saveFields(doc.fields, fieldRevision.current)}>Save failed · Retry</button> : fieldsSaved ? <span className="inline-flex items-center gap-1.5 text-success"><Check className="h-4 w-4" aria-hidden="true" /> Saved</span> : <span className="inline-flex items-center gap-1.5"><Save className="h-3.5 w-3.5" aria-hidden="true" /> Changes save automatically</span>}
              </span>
            </div>
            {activeSignerFields.length === 0 ? <p className="mt-3 rounded-[10px] bg-surface-subtle px-4 py-3 text-sm text-muted">No fields yet. Draw a rectangle on the relevant PDF page.</p> : <ul className="mt-3 grid gap-2 sm:grid-cols-2">{activeSignerFields.map((field) => <li key={field.id || `${field.page_number}-${field.x}-${field.y}`} className="flex min-h-11 items-center justify-between rounded-[10px] bg-surface-subtle px-3 text-sm"><span className="font-semibold text-foreground">Page {field.page_number}</span><span className="text-xs text-muted">{roundField(field.width)} × {roundField(field.height)}%</span>{field.is_locked && <LockKeyhole className="h-4 w-4 text-warning" aria-label="Locked" />}</li>)}</ul>}
          </div>
        </Card>

        <div id="stage-3" className="scroll-mt-24 space-y-6 lg:col-start-2 lg:row-start-2">
          {doc.status !== "signed" && (
            <Card className="p-5">
              <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-primary-text"><Link2 className="h-5 w-5" aria-hidden="true" /></span><div><p className="text-xs font-bold uppercase tracking-wider text-subtle">Step 3</p><h2 className="font-bold text-foreground">Create signing link</h2></div></div>
              <form onSubmit={createSigningLink} className="mt-5 space-y-4">
                <div><FieldLabel htmlFor="signatory-name">Signatory name</FieldLabel><Input id="signatory-name" value={signatoryName} onChange={(event) => setSignatoryName(event.target.value)} placeholder="e.g. Jordan Lee" required /></div>
                <div><FieldLabel htmlFor="link-signer">Signatory slot</FieldLabel><Select id="link-signer" value={signerIndex} onChange={(event) => setSignerIndex(Number(event.target.value))}>{Array.from({ length: signatoryCount }, (_, index) => <option key={index + 1} value={index + 1} disabled={isSignerLocked(index + 1)}>Signatory #{index + 1}{isSignerLocked(index + 1) ? " · link active" : ""}</option>)}</Select></div>
                <div>
                  <FieldLabel htmlFor="link-password">Password</FieldLabel>
                  <div className="flex gap-2"><div className="relative min-w-0 flex-1"><Input id="link-password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Auto-generate if empty" className="pr-11" /><button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-[10px] text-muted" aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}</button></div><Button type="button" variant="outline" size="icon" onClick={() => { setPassword(generatedPassword()); setShowPassword(true); }} aria-label="Generate secure password"><KeyRound className="h-4 w-4" aria-hidden="true" /></Button></div>
                  <p className="mt-2 text-xs leading-5 text-muted">A password is generated securely when this is left empty.</p>
                </div>
                {linkError && <InlineAlert message={linkError} />}
                <Button type="submit" className="w-full" disabled={linkCreating || isSignerLocked(signerIndex) || fieldsSaving}>{linkCreating ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" aria-hidden="true" />}{linkCreating ? "Creating link…" : isSignerLocked(signerIndex) ? "Link already active" : "Create secure link"}</Button>
              </form>
            </Card>
          )}

          <Card className="p-5">
            <div className="flex items-center justify-between gap-3"><div><h2 className="font-bold text-foreground">Signing links</h2><p className="mt-1 text-xs text-muted">{doc.links.length} link{doc.links.length === 1 ? "" : "s"} created</p></div><Badge tone={completedLinks >= effectiveSignatoryCount && effectiveSignatoryCount > 0 ? "success" : "neutral"}>{completedLinks}/{effectiveSignatoryCount} signed</Badge></div>
            {doc.links.length === 0 ? <div className="mt-4 rounded-[10px] bg-surface-subtle p-4 text-center text-sm text-muted">Links will appear here after they are created.</div> : <ul className="mt-4 space-y-3">{doc.links.map((link) => {
              const expired = Boolean(link.is_expired || (link.expires_at && new Date(link.expires_at) < new Date()));
              return <li key={link.id} className="rounded-[12px] border border-border bg-surface-subtle p-3">
                <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-bold text-foreground">{link.signatory_name}</p><p className="mt-0.5 text-xs text-muted">Signatory #{link.signer_index}</p></div><Badge tone={expired ? "danger" : link.status === "signed" ? "success" : "warning"}>{expired ? "expired" : link.status}</Badge></div>
                {link.signed_at && <p className="mt-2 text-xs text-muted">Signed {formatDate(link.signed_at)}</p>}
                {!expired && link.status === "pending" && <div className="mt-3 flex gap-2"><Button variant="outline" size="sm" className="flex-1" onClick={() => copyToClipboard(`${window.location.origin}/sign/${link.id}`, `link-${link.id}`)}>{copyState === `link-${link.id}` ? <Check className="h-4 w-4" aria-hidden="true" /> : <Clipboard className="h-4 w-4" aria-hidden="true" />}{copyState === `link-${link.id}` ? "Copied" : "Copy link"}</Button><Button variant="ghost" size="sm" className="text-danger" onClick={() => setExpireTarget(link)}>Cancel</Button></div>}
              </li>;
            })}</ul>}
            {copyError && <InlineAlert message={copyError} className="mt-4" />}
          </Card>
        </div>
      </div>

      <Dialog open={Boolean(createdLink)} onOpenChange={(open) => { if (!open) { setCreatedLink(null); setCopyState(""); } }} title="Signing link created" description="Share the link and password separately. The password is shown only in this confirmation." size="md" footer={<Button onClick={() => setCreatedLink(null)}>Done</Button>}>
        {createdLink && <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-[10px] bg-success-soft p-3 text-success"><CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" /><p className="text-sm font-semibold">Ready for {createdLink.signatory_name}</p></div>
          <div><FieldLabel htmlFor="created-link">Signing link</FieldLabel><div className="flex gap-2"><Input id="created-link" readOnly value={`${window.location.origin}/sign/${createdLink.id}`} /><Button variant="outline" size="icon" onClick={() => copyToClipboard(`${window.location.origin}/sign/${createdLink.id}`, "created-link")} aria-label="Copy signing link">{copyState === "created-link" ? <Check className="h-4 w-4" aria-hidden="true" /> : <Clipboard className="h-4 w-4" aria-hidden="true" />}</Button></div></div>
          <div><FieldLabel htmlFor="created-password">One-time password</FieldLabel><div className="flex gap-2"><Input id="created-password" readOnly value={createdLink.password} className="font-mono" /><Button variant="outline" size="icon" onClick={() => copyToClipboard(createdLink.password, "created-password")} aria-label="Copy signing password">{copyState === "created-password" ? <Check className="h-4 w-4" aria-hidden="true" /> : <Clipboard className="h-4 w-4" aria-hidden="true" />}</Button></div></div>
          {copyError && <InlineAlert message={copyError} />}
        </div>}
      </Dialog>

      <Dialog open={Boolean(expireTarget)} onOpenChange={(open) => { if (!open && !expiring) setExpireTarget(null); }} title="Cancel this signing link?" description="The recipient will no longer be able to use it, and their fields will be unlocked for editing." size="sm" footer={<><Button variant="outline" onClick={() => setExpireTarget(null)} disabled={expiring}>Keep link</Button><Button variant="danger" onClick={expireLink} disabled={expiring}>{expiring ? <Spinner className="h-4 w-4" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}{expiring ? "Cancelling…" : "Cancel link"}</Button></>}><p className="flex items-center gap-2 text-sm text-muted"><UserRound className="h-4 w-4" aria-hidden="true" /> {expireTarget?.signatory_name}</p></Dialog>
      {copyState && <Toast message="Copied to clipboard" />}
    </AppShell>
  );
}

function clampCount(value: number) {
  if (!Number.isFinite(value)) return 1;
  return Math.min(Math.max(Math.round(value), 1), 20);
}

function roundField(value: number) {
  return Math.round(value * 10) / 10;
}
