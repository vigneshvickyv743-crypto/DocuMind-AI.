export type Role = 'user' | 'admin';
export type Status = 'processing' | 'ready' | 'failed';

export interface User {
  id: number; email: string; full_name: string; role: Role; is_active: boolean;
  created_at: string; last_login_at?: string | null;
}
export interface AdminUser extends User { document_count: number; storage_bytes: number }

export interface Labelled { label: string; value: string }
export interface KeyInfo {
  people?: { name: string; role?: string }[];
  organizations?: string[]; locations?: string[];
  dates?: Labelled[]; amounts?: Labelled[]; key_facts?: Labelled[];
  action_items?: string[];
}
export interface DocumentSummary {
  id: number; filename: string; file_type: string; size_bytes: number; status: Status; error: string | null;
  page_count: number | null; char_count: number; summary: string | null; category: string | null;
  tags: string[]; created_at: string; updated_at: string;
}
export interface DocumentDetail extends DocumentSummary { bullet_points: string[]; key_info: KeyInfo; truncated: boolean }
export interface DocumentPage { items: DocumentSummary[]; total: number; page: number; page_size: number }
export interface Message { id: number; role: 'user' | 'assistant'; content: string; created_at: string }

export interface Difference { topic: string; document_a: string; document_b: string; significance: 'high' | 'medium' | 'low' }
export interface DiffOp { op: 'insert' | 'delete' | 'replace'; a: string[]; b: string[] }
export interface Comparison {
  id: number; doc_a_id: number; doc_b_id: number; doc_a_name: string; doc_b_name: string; created_at: string;
  result: {
    semantic: { overview: string; similarity_score: number; shared_points: string[]; differences: Difference[]; only_in_a: string[]; only_in_b: string[] };
    text_diff: { ratio: number; counts: { added: number; removed: number; changed: number }; ops: DiffOp[]; omitted: number };
  };
}
export interface SearchResult {
  interpretation: { keywords: string[]; category: string | null; summary: string };
  results: { id: number; filename: string; category: string | null; snippet: string; score: number; created_at: string }[];
}
export interface DayCount { date: string; count: number }
export interface Dashboard {
  total: number; ready: number; processing: number; failed: number; storage_bytes: number; questions: number;
  comparisons: number; by_category: { category: string; count: number }[]; uploads_per_day: DayCount[];
  recent: DocumentSummary[];
}
export interface AdminStats {
  users: number; active_users: number; admins: number; documents: number; by_status: Record<string, number>;
  storage_bytes: number; questions: number; active_last_7_days: number; uploads_per_day: DayCount[];
}
