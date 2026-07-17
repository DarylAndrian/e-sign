export interface PdfField {
  id?: string;
  page_number: number;
  x: number;
  y: number;
  width: number;
  height: number;
  signer_index: number;
  is_locked?: boolean;
}

export interface DocumentSummary {
  id: string;
  title: string;
  status: "draft" | "active" | "signed" | string;
  signatory_count: number;
  signed_count: number;
  link_count: number;
  original_pdf_path: string;
  signed_pdf_path: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  document_id: string;
  action: string;
  details: string;
  actor: string;
  created_at: string;
}

export interface SigningLink {
  id: string;
  signatory_name: string;
  signatory_email: string | null;
  signer_index: number;
  status: string;
  signed_at: string | null;
  password?: string;
  created_at: string;
  expires_at: string | null;
  is_expired?: boolean;
}

export interface DocumentDetailData {
  id: string;
  title: string;
  status: string;
  signatory_count: number;
  original_pdf_path: string;
  signed_pdf_path: string | null;
  fields: PdfField[];
  links: SigningLink[];
}

export interface SignVerificationData {
  verified: boolean;
  document: {
    id: string;
    title: string;
    status: string;
    signed_pdf_path: string | null;
    pdf_url: string;
  };
  signatory_name: string;
  signer_index: number;
  status: string;
  signed_at: string | null;
  fields: PdfField[];
}
