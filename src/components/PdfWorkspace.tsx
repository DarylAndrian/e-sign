"use client";

import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";
import {
  Check,
  Focus,
  Minus,
  MousePointer2,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { InlineAlert, PageLoading } from "@/components/Feedback";
import { Badge, Button, Card, FieldLabel, Input } from "@/components/ui/primitives";
import type { PdfField } from "@/lib/api-types";
import { cn } from "@/lib/cn";

export type { PdfField } from "@/lib/api-types";

interface PageInfo {
  pageNumber: number;
  width: number;
  height: number;
}

interface PdfWorkspaceProps {
  pdfUrl: string;
  fields: PdfField[];
  editable?: boolean;
  activeSignerIndex?: number;
  onFieldsChange?: (fields: PdfField[]) => void;
  signatureDataUrl?: string | null;
  showOnlySigner?: number;
  signed?: boolean;
  className?: string;
}

const signerStyles = [
  { border: "#4f46e5", fill: "rgba(79, 70, 229, 0.16)" },
  { border: "#0f766e", fill: "rgba(15, 118, 110, 0.16)" },
  { border: "#a16207", fill: "rgba(161, 98, 7, 0.16)" },
  { border: "#b91c1c", fill: "rgba(185, 28, 28, 0.14)" },
  { border: "#7e22ce", fill: "rgba(126, 34, 206, 0.14)" },
];

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function PdfCanvas({ document, page, zoom }: { document: PDFDocumentProxy; page: PageInfo; zoom: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderRef = useRef<RenderTask | null>(null);
  const [width, setWidth] = useState(0);
  const [nearViewport, setNearViewport] = useState(false);
  const [renderError, setRenderError] = useState("");

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => setWidth(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    if (!("IntersectionObserver" in window)) {
      setNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setNearViewport(entry.isIntersecting), { rootMargin: "700px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!nearViewport || !width || !canvasRef.current) return;
    let cancelled = false;
    const render = async () => {
      setRenderError("");
      const pdfPage: PDFPageProxy = await document.getPage(page.pageNumber);
      if (cancelled || !canvasRef.current) return;
      const cssWidth = width * zoom;
      const cssScale = cssWidth / page.width;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = pdfPage.getViewport({ scale: cssScale * pixelRatio });
      const canvas = canvasRef.current;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${(page.height / page.width) * cssWidth}px`;
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("Canvas unavailable");
      renderRef.current?.cancel();
      const task = pdfPage.render({ canvas, canvasContext: context, viewport });
      renderRef.current = task;
      try {
        await task.promise;
      } catch (error) {
        if (!cancelled && error instanceof Error && error.name !== "RenderingCancelledException") throw error;
      }
    };
    render().catch(() => { if (!cancelled) setRenderError("This page could not be rendered."); });
    return () => {
      cancelled = true;
      renderRef.current?.cancel();
    };
  }, [document, nearViewport, page.height, page.pageNumber, page.width, width, zoom]);

  const displayWidth = Math.max(width * zoom, 1);
  return (
    <div ref={containerRef} className="relative w-full overflow-visible" style={{ minHeight: `${(page.height / page.width) * displayWidth}px` }}>
      {renderError && <div className="absolute inset-0 z-10 flex items-center justify-center bg-danger-soft p-4 text-sm font-semibold text-danger">{renderError}</div>}
      <canvas ref={canvasRef} role="img" aria-label={`PDF page ${page.pageNumber}`} className="block bg-white shadow-sm" />
    </div>
  );
}

type PointerAction = {
  type: "draw" | "move" | "resize";
  fieldIndex: number;
  startX: number;
  startY: number;
  original: PdfField;
};

function PageLayer({
  document,
  page,
  zoom,
  fields,
  editable,
  activeSignerIndex,
  selectedField,
  setSelectedField,
  getFields,
  onFieldsChange,
  signatureDataUrl,
  signed,
}: {
  document: PDFDocumentProxy;
  page: PageInfo;
  zoom: number;
  fields: Array<{ field: PdfField; index: number }>;
  editable: boolean;
  activeSignerIndex: number;
  selectedField: number | null;
  setSelectedField: (index: number | null) => void;
  getFields: () => PdfField[];
  onFieldsChange: (fields: PdfField[]) => void;
  signatureDataUrl?: string | null;
  signed?: boolean;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [action, setAction] = useState<PointerAction | null>(null);

  const pointerPosition = (event: React.PointerEvent) => {
    const rect = layerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100),
      y: clamp(((event.clientY - rect.top) / rect.height) * 100, 0, 100),
    };
  };

  const beginDraw = (event: React.PointerEvent) => {
    if (!editable || event.button !== 0 || !layerRef.current) return;
    const position = pointerPosition(event);
    const newField: PdfField = { page_number: page.pageNumber, x: position.x, y: position.y, width: 0, height: 0, signer_index: activeSignerIndex };
    const allFields = getFields();
    const fieldIndex = allFields.length;
    onFieldsChange([...allFields, newField]);
    setSelectedField(fieldIndex);
    setAction({ type: "draw", fieldIndex, startX: position.x, startY: position.y, original: newField });
    layerRef.current.setPointerCapture(event.pointerId);
  };

  const updatePointer = (event: React.PointerEvent) => {
    if (!action) return;
    const position = pointerPosition(event);
    const allFields = [...getFields()];
    const current = allFields[action.fieldIndex];
    if (!current) return;
    if (action.type === "draw") {
      allFields[action.fieldIndex] = {
        ...current,
        x: round(Math.min(action.startX, position.x)),
        y: round(Math.min(action.startY, position.y)),
        width: round(Math.abs(position.x - action.startX)),
        height: round(Math.abs(position.y - action.startY)),
      };
    } else if (action.type === "move") {
      const dx = position.x - action.startX;
      const dy = position.y - action.startY;
      allFields[action.fieldIndex] = {
        ...current,
        x: round(clamp(action.original.x + dx, 0, 100 - action.original.width)),
        y: round(clamp(action.original.y + dy, 0, 100 - action.original.height)),
      };
    } else {
      allFields[action.fieldIndex] = {
        ...current,
        width: round(clamp(action.original.width + position.x - action.startX, 2, 100 - action.original.x)),
        height: round(clamp(action.original.height + position.y - action.startY, 2, 100 - action.original.y)),
      };
    }
    onFieldsChange(allFields);
  };

  const finishPointer = (event: React.PointerEvent) => {
    if (!action) return;
    const allFields = [...getFields()];
    const current = allFields[action.fieldIndex];
    if (current && (current.width < 2 || current.height < 2)) {
      allFields.splice(action.fieldIndex, 1);
      onFieldsChange(allFields);
      setSelectedField(null);
    }
    setAction(null);
    if (layerRef.current?.hasPointerCapture(event.pointerId)) layerRef.current.releasePointerCapture(event.pointerId);
  };

  const beginFieldAction = (event: React.PointerEvent, index: number, type: "move" | "resize") => {
    const field = getFields()[index];
    if (!editable || !field || field.is_locked) return;
    event.stopPropagation();
    const position = pointerPosition(event);
    setSelectedField(index);
    setAction({ type, fieldIndex: index, startX: position.x, startY: position.y, original: { ...field } });
    layerRef.current?.setPointerCapture(event.pointerId);
  };

  const handleKey = (event: React.KeyboardEvent, index: number) => {
    if (!editable || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Delete", "Backspace"].includes(event.key)) return;
    const allFields = [...getFields()];
    const field = allFields[index];
    if (!field || field.is_locked) return;
    event.preventDefault();
    if (event.key === "Delete" || event.key === "Backspace") {
      allFields.splice(index, 1);
      onFieldsChange(allFields);
      setSelectedField(null);
      return;
    }
    const step = event.shiftKey ? 1 : 0.2;
    const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
    const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
    allFields[index] = { ...field, x: round(clamp(field.x + dx, 0, 100 - field.width)), y: round(clamp(field.y + dy, 0, 100 - field.height)) };
    onFieldsChange(allFields);
  };

  return (
    <div className="relative mx-auto w-full overflow-auto rounded-lg bg-slate-200/70 p-2 dark:bg-slate-950/60 sm:p-3">
      <div className="relative min-w-full" style={{ width: `${zoom * 100}%` }}>
        <PdfCanvas document={document} page={page} zoom={1} />
        <div
          ref={layerRef}
          className={cn("absolute inset-0", editable && "touch-none cursor-crosshair")}
          onPointerDown={beginDraw}
          onPointerMove={updatePointer}
          onPointerUp={finishPointer}
          onPointerCancel={finishPointer}
          aria-label={editable ? `Draw signature fields on page ${page.pageNumber}` : undefined}
        >
          {fields.map(({ field, index }) => {
            const style = signerStyles[(Math.max(field.signer_index, 1) - 1) % signerStyles.length];
            const selected = index === selectedField;
            return (
              <div
                key={field.id || `${page.pageNumber}-${index}`}
                role={editable ? "button" : undefined}
                tabIndex={editable ? 0 : undefined}
                aria-label={editable ? `Signature field for signatory ${field.signer_index}. Use arrow keys to move and Delete to remove.` : undefined}
                className={cn("absolute flex items-center justify-center rounded-md border-2 border-dashed font-bold", editable && !field.is_locked && "cursor-move", selected && "ring-2 ring-white ring-offset-2")}
                style={{ left: `${field.x}%`, top: `${field.y}%`, width: `${field.width}%`, height: `${field.height}%`, borderColor: style.border, backgroundColor: style.fill, minWidth: 44, minHeight: 32 }}
                onPointerDown={(event) => beginFieldAction(event, index, "move")}
                onKeyDown={(event) => handleKey(event, index)}
                onFocus={() => setSelectedField(index)}
              >
                {signatureDataUrl && !signed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={signatureDataUrl} alt="Signature preview" className="h-full w-full object-contain p-1" />
                ) : (
                  <span className="rounded bg-surface/90 px-2 py-1 text-[11px] text-foreground shadow-sm">#{field.signer_index}{field.is_locked ? " · locked" : ""}</span>
                )}
                {editable && !field.is_locked && selected && (
                  <button
                    type="button"
                    aria-label="Resize signature field"
                    className="absolute -bottom-3 -right-3 flex h-7 w-7 cursor-se-resize items-center justify-center rounded-full border-2 border-white bg-primary text-white shadow"
                    onPointerDown={(event) => beginFieldAction(event, index, "resize")}
                  ><span className="h-2 w-2 border-b-2 border-r-2 border-current" aria-hidden="true" /></button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function PdfWorkspace({
  pdfUrl,
  fields,
  editable = false,
  activeSignerIndex = 1,
  onFieldsChange,
  signatureDataUrl,
  showOnlySigner,
  signed,
  className,
}: PdfWorkspaceProps) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState<PageInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [selectedField, setSelectedField] = useState<number | null>(null);
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;

  useEffect(() => {
    let cancelled = false;
    let loaded: PDFDocumentProxy | null = null;
    setLoading(true);
    setError("");
    setPages([]);
    import("pdfjs-dist").then(async (pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      loaded = await pdfjs.getDocument({ url: pdfUrl }).promise;
      if (cancelled) return;
      const nextPages: PageInfo[] = [];
      for (let pageNumber = 1; pageNumber <= loaded.numPages; pageNumber += 1) {
        const page = await loaded.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        nextPages.push({ pageNumber, width: viewport.width, height: viewport.height });
      }
      if (!cancelled) {
        setDocument(loaded);
        setPages(nextPages);
        setLoading(false);
      }
    }).catch(() => {
      if (!cancelled) {
        setError("We couldn't load this PDF. Check the connection and try again.");
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
      loaded?.cleanup();
    };
  }, [pdfUrl, retryKey]);

  const updateFields = useCallback((next: PdfField[]) => {
    fieldsRef.current = next;
    onFieldsChange?.(next);
  }, [onFieldsChange]);

  const visibleFields = useMemo(() => fields
    .map((field, index) => ({ field, index }))
    .filter(({ field }) => showOnlySigner === undefined || field.signer_index === showOnlySigner), [fields, showOnlySigner]);

  const updateSelected = (updates: Partial<PdfField>) => {
    if (selectedField === null || !onFieldsChange) return;
    const field = fields[selectedField];
    if (!field || field.is_locked) return;
    const candidate = { ...field, ...updates };
    candidate.page_number = Math.round(clamp(candidate.page_number, 1, pages.length));
    candidate.x = round(clamp(candidate.x, 0, 100 - candidate.width));
    candidate.y = round(clamp(candidate.y, 0, 100 - candidate.height));
    candidate.width = round(clamp(candidate.width, 2, 100 - candidate.x));
    candidate.height = round(clamp(candidate.height, 2, 100 - candidate.y));
    const next = [...fields];
    next[selectedField] = candidate;
    onFieldsChange(next);
  };

  const deleteSelected = () => {
    if (selectedField === null || !onFieldsChange || fields[selectedField]?.is_locked) return;
    onFieldsChange(fields.filter((_, index) => index !== selectedField));
    setSelectedField(null);
  };

  if (loading) return <PageLoading label="Loading PDF…" />;
  if (error || !document) return <InlineAlert message={error || "The PDF is unavailable."} onRetry={() => setRetryKey((value) => value + 1)} />;

  const selected = selectedField === null ? null : fields[selectedField];
  return (
    <div className={className}>
      <div className="sticky top-16 z-20 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-surface/95 p-2 shadow-sm backdrop-blur">
        <div className="flex items-center gap-2 px-1 text-sm font-semibold text-muted">
          {editable ? <MousePointer2 className="h-4 w-4 text-primary-text" aria-hidden="true" /> : <Focus className="h-4 w-4 text-primary-text" aria-hidden="true" />}
          <span>{editable ? `Placing fields for signatory #${activeSignerIndex}` : `${pages.length} page${pages.length === 1 ? "" : "s"}`}</span>
        </div>
        <div className="flex items-center gap-1" aria-label="PDF zoom controls">
          <Button variant="ghost" size="icon" aria-label="Zoom out" onClick={() => setZoom((value) => clamp(round(value - 0.25), 0.75, 2))} disabled={zoom <= 0.75}><Minus className="h-4 w-4" aria-hidden="true" /></Button>
          <span className="min-w-14 text-center text-xs font-bold text-muted">{Math.round(zoom * 100)}%</span>
          <Button variant="ghost" size="icon" aria-label="Zoom in" onClick={() => setZoom((value) => clamp(round(value + 0.25), 0.75, 2))} disabled={zoom >= 2}><Plus className="h-4 w-4" aria-hidden="true" /></Button>
          <Button variant="ghost" size="icon" aria-label="Fit PDF to width" onClick={() => setZoom(1)}><RotateCcw className="h-4 w-4" aria-hidden="true" /></Button>
        </div>
      </div>

      {editable && selected && (
        <Card className="mb-4 border-primary/30 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2"><Badge tone="primary">Selected field</Badge><span className="text-sm font-semibold text-muted">Signatory #{selected.signer_index}</span></div>
            <Button variant="ghost" size="sm" onClick={deleteSelected} disabled={selected.is_locked} className="text-danger"><Trash2 className="h-4 w-4" aria-hidden="true" /> Remove</Button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {([
              ["Page", "page_number", 1, pages.length],
              ["X %", "x", 0, 98],
              ["Y %", "y", 0, 98],
              ["Width %", "width", 2, 100 - selected.x],
              ["Height %", "height", 2, 100 - selected.y],
            ] as const).map(([label, key, min, max]) => (
              <div key={key}>
                <FieldLabel htmlFor={`field-${key}`} className="text-xs">{label}</FieldLabel>
                <Input id={`field-${key}`} type="number" min={min} max={max} step={key === "page_number" ? 1 : 0.1} value={round(selected[key])} disabled={selected.is_locked} onChange={(event) => updateSelected({ [key]: Number(event.target.value) })} />
              </div>
            ))}
          </div>
          <p className="mt-3 flex items-center gap-2 text-xs text-muted"><Check className="h-3.5 w-3.5 text-success" aria-hidden="true" /> Use arrow keys to move the selected field; hold Shift for larger steps.</p>
        </Card>
      )}

      <div className="space-y-6">
        {pages.map((page) => (
          <section key={page.pageNumber} aria-labelledby={`pdf-page-${page.pageNumber}`}>
            <div className="mb-2 flex items-center justify-between">
              <h3 id={`pdf-page-${page.pageNumber}`} className="text-xs font-bold uppercase tracking-wider text-subtle">Page {page.pageNumber}</h3>
              <span className="text-xs text-subtle">{visibleFields.filter(({ field }) => field.page_number === page.pageNumber).length} field(s)</span>
            </div>
            <PageLayer
              document={document}
              page={page}
              zoom={zoom}
              fields={visibleFields.filter(({ field }) => field.page_number === page.pageNumber)}
              editable={editable}
              activeSignerIndex={activeSignerIndex}
              selectedField={selectedField}
              setSelectedField={setSelectedField}
              getFields={() => fieldsRef.current}
              onFieldsChange={updateFields}
              signatureDataUrl={signatureDataUrl}
              signed={signed}
            />
          </section>
        ))}
      </div>
    </div>
  );
}
