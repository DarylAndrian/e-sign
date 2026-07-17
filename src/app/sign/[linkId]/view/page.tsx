"use client";
/* eslint-disable @next/next/no-img-element */

import * as Tabs from "@radix-ui/react-tabs";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  FileImage,
  FileText,
  PenLine,
  RotateCcw,
  Send,
  ShieldCheck,
  Signature as SignatureIcon,
  UploadCloud,
  UserRound,
} from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { InlineAlert, PageError, PageLoading, Spinner } from "@/components/Feedback";
import { Logo } from "@/components/Logo";
import { PdfWorkspace } from "@/components/PdfWorkspace";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Badge, Button, Card, Dialog, FieldLabel } from "@/components/ui/primitives";
import type { SignVerificationData } from "@/lib/api-types";
import { friendlyError, requestJson } from "@/lib/client";

export default function SignViewPage() {
  const params = useParams();
  const router = useRouter();
  const linkId = params.linkId as string;
  const [data, setData] = useState<SignVerificationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("draw");
  const [hasInk, setHasInk] = useState(false);
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [signatureError, setSignatureError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [allSigned, setAllSigned] = useState(false);
  const [submissionError, setSubmissionError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPosition = useRef({ x: 0, y: 0 });

  const loadData = useCallback(async () => {
    setError("");
    setLoading(true);
    try {
      setData(await requestJson<SignVerificationData>(`/api/sign/${linkId}/verify`));
    } catch (loadError) {
      setError(friendlyError(loadError, "We couldn't verify access to this document."));
    } finally {
      setLoading(false);
    }
  }, [linkId]);

  useEffect(() => { loadData(); }, [loadData, retryKey]);

  const initializeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    canvas.width = 900;
    canvas.height = 320;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#0f172a";
    context.lineWidth = 5;
    context.lineCap = "round";
    context.lineJoin = "round";
    setHasInk(false);
  }, []);

  useEffect(() => {
    if (signatureOpen && activeTab === "draw") window.requestAnimationFrame(initializeCanvas);
  }, [activeTab, initializeCanvas, signatureOpen]);

  const canvasPosition = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * canvas.width, y: ((event.clientY - rect.top) / rect.height) * canvas.height };
  };

  const startDrawing = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    drawingRef.current = true;
    lastPosition.current = canvasPosition(event);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const context = canvasRef.current.getContext("2d");
    if (!context) return;
    const position = canvasPosition(event);
    context.beginPath();
    context.moveTo(lastPosition.current.x, lastPosition.current.y);
    context.lineTo(position.x, position.y);
    context.stroke();
    lastPosition.current = position;
    setHasInk(true);
  };

  const stopDrawing = (event: React.PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const acceptDrawnSignature = () => {
    if (!hasInk || !canvasRef.current) {
      setSignatureError("Draw your signature before accepting it.");
      return;
    }
    setSignatureDataUrl(canvasRef.current.toDataURL("image/png"));
    setSignatureError("");
    setSignatureOpen(false);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setSignatureError("");
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setSignatureError("Choose a PNG or JPG image for your signature.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setSignatureError("Choose an image smaller than 10 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setUploadPreview(reader.result as string);
    reader.onerror = () => setSignatureError("We couldn't read that image. Try another file.");
    reader.readAsDataURL(file);
  };

  const acceptUploadedSignature = () => {
    if (!uploadPreview) {
      setSignatureError("Choose a signature image before accepting it.");
      return;
    }
    setSignatureDataUrl(uploadPreview);
    setSignatureOpen(false);
  };

  const handleSubmit = async () => {
    if (!signatureDataUrl) return;
    setConfirmOpen(false);
    setSubmitting(true);
    setSubmissionError("");
    try {
      const response = await fetch(signatureDataUrl);
      if (!response.ok) throw new Error("We couldn't prepare your signature image.");
      const blob = await response.blob();
      const file = new File([blob], "signature.png", { type: "image/png" });
      const formData = new FormData();
      formData.append("signature", file);
      const result = await requestJson<{ success: true; allSigned: boolean }>(`/api/sign/${linkId}/submit`, { method: "POST", body: formData });
      setAllSigned(result.allSigned);
      try { setData(await requestJson<SignVerificationData>(`/api/sign/${linkId}/verify`)); } catch { /* Keep the verified pre-submit data for the success state. */ }
      setSubmitted(true);
    } catch (submitError) {
      setSubmissionError(friendlyError(submitError, "We couldn't submit your signature."));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <main className="min-h-screen"><PageLoading label="Opening secure document…" /></main>;
  if (error || !data) return <main className="min-h-screen"><PageError title="Secure access required" message={error || "Enter the document password to continue."} onRetry={() => setRetryKey((value) => value + 1)} action={<Button variant="outline" onClick={() => router.push(`/sign/${linkId}`)}><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Enter password</Button>} /></main>;

  const alreadySigned = data.status === "signed";
  const finalAvailable = allSigned || data.document.status === "signed";

  if (submitted) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4 py-10">
        <Card className="w-full max-w-lg p-7 text-center sm:p-9">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-success-soft text-success"><CheckCircle2 className="h-8 w-8" aria-hidden="true" /></span>
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-foreground">Signature submitted</h1>
          <p className="mt-2 text-sm leading-6 text-muted">Your signature was securely applied to the assigned fields.</p>
          {finalAvailable ? (
            <a href={data.document.status === "signed" ? data.document.pdf_url : `/api/uploads/${data.document.id}-signed.pdf`} target="_blank" rel="noreferrer" className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-[10px] bg-success px-5 text-sm font-bold text-white dark:text-slate-950"><Download className="h-4 w-4" aria-hidden="true" /> Download signed PDF</a>
          ) : (
            <div className="mt-6 rounded-[10px] bg-warning-soft p-4 text-sm leading-6 text-warning">The final PDF will be available when every required signatory has completed their fields.</div>
          )}
        </Card>
      </main>
    );
  }

  const signingActions = !alreadySigned && (
    <>
      <Button variant={signatureDataUrl ? "outline" : "primary"} onClick={() => setSignatureOpen(true)} disabled={submitting}>
        <PenLine className="h-4 w-4" aria-hidden="true" /> {signatureDataUrl ? "Redo signature" : "Add signature"}
      </Button>
      {signatureDataUrl && <Button variant="success" onClick={() => setConfirmOpen(true)} disabled={submitting}>{submitting ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" aria-hidden="true" />}{submitting ? "Submitting…" : "Submit signature"}</Button>}
    </>
  );

  return (
    <div className="min-h-screen pb-24 sm:pb-0">
      <header className="sticky top-0 z-40 border-b border-border bg-background/92 backdrop-blur-xl">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <Logo size="sm" showText />
            <div className="hidden h-8 w-px bg-border md:block" />
            <div className="hidden min-w-0 md:block"><h1 className="max-w-md truncate text-sm font-bold text-foreground" title={data.document.title}>{data.document.title}</h1><p className="mt-0.5 text-xs text-muted">Signing as <span className="font-bold text-accent">{data.signatory_name}</span></p></div>
          </div>
          <div className="flex items-center gap-2"><div className="hidden items-center gap-2 sm:flex">{signingActions}</div><ThemeToggle /></div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div><div className="flex items-center gap-2"><Badge tone={alreadySigned ? "success" : "primary"}>{alreadySigned ? "already signed" : "signature requested"}</Badge><span className="text-xs font-semibold text-muted">Signatory #{data.signer_index}</span></div><h1 className="mt-3 text-xl font-bold tracking-tight text-foreground sm:text-2xl">{data.document.title}</h1><p className="mt-1 flex items-center gap-2 text-sm text-muted"><UserRound className="h-4 w-4" aria-hidden="true" /> {data.signatory_name}</p></div>
          <div className="flex items-center gap-2 rounded-[10px] bg-surface-subtle px-3 py-2 text-xs font-semibold text-muted"><ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" /> Secure signing session</div>
        </div>

        {submissionError && <InlineAlert message={submissionError} onRetry={signatureDataUrl ? handleSubmit : undefined} className="mb-5" />}
        {alreadySigned && <div className="mb-5 flex items-start gap-3 rounded-[12px] border border-emerald-200 bg-success-soft p-4 text-success dark:border-emerald-900/70"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" /><div><p className="text-sm font-bold">You signed this document{data.signed_at ? ` on ${new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(data.signed_at))}` : ""}.</p><p className="mt-1 text-xs leading-5">{data.document.status === "signed" ? "All parties have signed. The final document is shown below." : "Other signatories may still need to complete their fields."}</p></div></div>}
        {!alreadySigned && <Card className="mb-5 flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-primary-text dark:bg-indigo-950/70"><SignatureIcon className="h-5 w-5" aria-hidden="true" /></span><div><h2 className="text-sm font-bold text-foreground">Review before signing</h2><p className="mt-1 text-xs leading-5 text-muted">Your signature will be applied to every highlighted field assigned to you.</p></div></div>{signatureDataUrl && <div className="flex items-center gap-2 text-xs font-bold text-success"><img src={signatureDataUrl} alt="Current signature" className="h-10 w-20 rounded border border-border bg-white object-contain p-1" /><Check className="h-4 w-4" aria-hidden="true" /> Ready</div>}</Card>}

        <Card className="p-3 sm:p-5">
          <div className="mb-4 flex items-center gap-3 border-b border-border pb-4"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-primary-text"><FileText className="h-5 w-5" aria-hidden="true" /></span><div><h2 className="text-sm font-bold text-foreground">Document preview</h2><p className="mt-0.5 text-xs text-muted">Highlighted areas show where your signature will be placed.</p></div></div>
          <PdfWorkspace pdfUrl={data.document.pdf_url} fields={data.fields} showOnlySigner={data.signer_index} signatureDataUrl={signatureDataUrl} signed={alreadySigned || data.document.status === "signed"} />
        </Card>
      </main>

      {!alreadySigned && <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-end gap-2 border-t border-border bg-background/95 p-3 backdrop-blur sm:hidden">{signingActions}</div>}

      <Dialog open={signatureOpen} onOpenChange={(open) => { setSignatureOpen(open); if (!open) setSignatureError(""); }} title="Create your signature" description="Draw with a mouse, pen, or finger, or upload a clear signature image." size="lg">
        <Tabs.Root value={activeTab} onValueChange={setActiveTab}>
          <Tabs.List className="grid grid-cols-2 rounded-[10px] bg-surface-subtle p-1" aria-label="Signature method">
            <Tabs.Trigger value="draw" className="flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-bold text-muted data-[state=active]:bg-surface data-[state=active]:text-foreground data-[state=active]:shadow-sm"><PenLine className="h-4 w-4" aria-hidden="true" /> Draw</Tabs.Trigger>
            <Tabs.Trigger value="upload" className="flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-bold text-muted data-[state=active]:bg-surface data-[state=active]:text-foreground data-[state=active]:shadow-sm"><FileImage className="h-4 w-4" aria-hidden="true" /> Upload image</Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="draw" className="mt-5 outline-none">
            <p className="text-sm font-semibold text-foreground">Signature pad</p>
            <div className="overflow-hidden rounded-[12px] border-2 border-dashed border-border bg-white"><canvas ref={canvasRef} className="block h-48 w-full touch-none cursor-crosshair sm:h-56" aria-label="Draw your signature" onPointerDown={startDrawing} onPointerMove={draw} onPointerUp={stopDrawing} onPointerCancel={stopDrawing} /></div>
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button variant="outline" onClick={initializeCanvas}><RotateCcw className="h-4 w-4" aria-hidden="true" /> Clear</Button><Button onClick={acceptDrawnSignature} disabled={!hasInk}><Check className="h-4 w-4" aria-hidden="true" /> Use this signature</Button></div>
          </Tabs.Content>
          <Tabs.Content value="upload" className="mt-5 outline-none">
            <FieldLabel htmlFor="signature-image">Signature image</FieldLabel>
            <label htmlFor="signature-image" className="flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-[12px] border-2 border-dashed border-border bg-surface-subtle p-5 text-center hover:border-primary">
              {uploadPreview ? <><img src={uploadPreview} alt="Uploaded signature preview" className="max-h-28 max-w-full rounded-lg bg-white object-contain p-2" /><span className="mt-3 text-xs font-semibold text-muted">Choose another image</span></> : <><UploadCloud className="h-8 w-8 text-primary-text" aria-hidden="true" /><span className="mt-3 text-sm font-bold text-foreground">Choose PNG or JPG</span><span className="mt-1 text-xs text-muted">Maximum 10 MB</span></>}
            </label>
            <input id="signature-image" type="file" accept="image/png,image/jpeg" className="sr-only" onChange={handleFileUpload} />
            <div className="mt-4 flex justify-end"><Button onClick={acceptUploadedSignature} disabled={!uploadPreview}><Check className="h-4 w-4" aria-hidden="true" /> Use this image</Button></div>
          </Tabs.Content>
        </Tabs.Root>
        {signatureError && <InlineAlert message={signatureError} className="mt-4" />}
      </Dialog>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen} title="Submit your signature?" description="Your signature will be applied to all assigned fields. This action cannot be undone." size="sm" footer={<><Button variant="outline" onClick={() => setConfirmOpen(false)}>Review again</Button><Button variant="success" onClick={handleSubmit}><Send className="h-4 w-4" aria-hidden="true" /> Apply signature</Button></>}>
        <div className="flex items-center gap-3 rounded-[10px] bg-surface-subtle p-3">{signatureDataUrl && <img src={signatureDataUrl} alt="Signature to submit" className="h-14 w-28 rounded border border-border bg-white object-contain p-1" />}<div><p className="text-sm font-bold text-foreground">{data.signatory_name}</p><p className="mt-1 text-xs text-muted">{data.fields.length} assigned field{data.fields.length === 1 ? "" : "s"}</p></div></div>
      </Dialog>
    </div>
  );
}
