import { CheckCircle2, FileText, Loader2, Search as SearchIcon, Trash2, Upload, XCircle } from 'lucide-react';
import { DragEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Confirm, EmptyState, ErrorNote, Modal, PageHeader, Pagination, Spinner, StatusBadge, Tag, useToast } from '../components/ui';
import { api } from '../lib/api';
import { CATEGORIES, formatBytes, formatDate } from '../lib/format';
import type { DocumentPage, DocumentSummary } from '../types';

const MAX_MB = 20;
const OK_EXT = ['.pdf', '.docx', '.txt'];
type Item = { file: File; state: 'queued' | 'uploading' | 'done' | 'error'; error?: string };

function UploadModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [drag, setDrag] = useState(false);
  const [running, setRunning] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  function add(files: FileList | File[]) {
    const next: Item[] = Array.from(files).map((file) => {
      const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      if (!OK_EXT.includes(ext)) return { file, state: 'error', error: 'Only PDF, DOCX and TXT files are supported.' };
      if (file.size > MAX_MB * 1024 * 1024) return { file, state: 'error', error: `Larger than ${MAX_MB} MB.` };
      return { file, state: 'queued' };
    });
    setItems((s) => [...s, ...next]);
  }

  async function start() {
    setRunning(true);
    for (let i = 0; i < items.length; i++) {
      if (items[i].state !== 'queued') continue;
      setItems((s) => s.map((it, n) => (n === i ? { ...it, state: 'uploading' } : it)));
      try {
        const form = new FormData(); form.append('file', items[i].file);
        await api('/documents', { form });
        setItems((s) => s.map((it, n) => (n === i ? { ...it, state: 'done' } : it)));
      } catch (e) {
        setItems((s) => s.map((it, n) => (n === i ? { ...it, state: 'error', error: (e as Error).message } : it)));
      }
    }
    setRunning(false); onDone();
  }

  const queued = items.some((i) => i.state === 'queued');
  const allDone = items.length > 0 && !queued && !running;
  return (
    <Modal title="Upload documents" onClose={onClose} wide>
      <div
        onDragOver={(e: DragEvent) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e: DragEvent) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        className={`rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors ${drag ? 'border-deep-500 bg-deep-50' : 'border-rule'}`}
      >
        <Upload className="mx-auto h-7 w-7 text-ink-mute" aria-hidden />
        <p className="mt-3 text-sm font-medium">Drop files here, or <button className="text-deep-600 underline underline-offset-2" onClick={() => input.current?.click()}>browse</button></p>
        <p className="mt-1 text-xs text-ink-mute">PDF, DOCX or TXT, up to {MAX_MB} MB each. Scanned images are not supported.</p>
        <input ref={input} type="file" multiple accept=".pdf,.docx,.txt" className="sr-only" aria-label="Choose files"
          onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ''; }} />
      </div>
      {items.length > 0 && (
        <ul className="mt-4 max-h-60 divide-y divide-rule overflow-y-auto rounded-lg border border-rule">
          {items.map((it, i) => (
            <li key={i} className="flex items-start gap-3 px-3 py-2.5 text-sm">
              {it.state === 'done' ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" aria-label="Uploaded" />
                : it.state === 'error' ? <XCircle className="mt-0.5 h-4 w-4 text-red-600" aria-label="Failed" />
                : it.state === 'uploading' ? <Loader2 className="mt-0.5 h-4 w-4 animate-spin text-deep-500" aria-label="Uploading" />
                : <FileText className="mt-0.5 h-4 w-4 text-ink-mute" aria-label="Waiting" />}
              <div className="min-w-0 flex-1">
                <p className="truncate">{it.file.name}</p>
                <p className={`text-xs ${it.state === 'error' ? 'text-red-700' : 'text-ink-mute'}`}>{it.error ?? formatBytes(it.file.size)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>{allDone ? 'Close' : 'Cancel'}</Button>
        {!allDone && <Button onClick={start} loading={running} disabled={!queued}>Upload and analyze</Button>}
      </div>
    </Modal>
  );
}

export default function Documents() {
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const [showUpload, setShowUpload] = useState(sp.get('upload') === '1');
  const [data, setData] = useState<DocumentPage | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [del, setDel] = useState<DocumentSummary | null>(null);

  const load = useCallback(async () => {
    const p = new URLSearchParams({ page: String(page), page_size: '10', sort });
    if (q.trim()) p.set('q', q.trim());
    if (category) p.set('category', category);
    if (status) p.set('status', status);
    try { setData(await api<DocumentPage>(`/documents?${p}`)); setError(''); }
    catch (e) { setError((e as Error).message); }
  }, [page, q, category, status, sort]);

  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  const processing = data?.items.some((d) => d.status === 'processing');
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [processing, load]);

  const closeUpload = () => { setShowUpload(false); if (sp.has('upload')) { sp.delete('upload'); setSp(sp, { replace: true }); } };
  const filtered = !!(q || category || status);

  return (
    <>
      <PageHeader title="Documents" description="Everything you have uploaded, with its summary and category."
        actions={<Button onClick={() => setShowUpload(true)}><Upload className="h-4 w-4" aria-hidden /> Upload</Button>} />

      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
        <label className="relative block">
          <span className="sr-only">Filter by file name</span>
          <SearchIcon className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-mute" aria-hidden />
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Filter by file name"
            className="h-10 w-full rounded-md border border-rule bg-white pl-9 pr-3 text-sm focus:border-deep-500 focus:outline-none focus:ring-2 focus:ring-deep-500/20" />
        </label>
        {[
          { label: 'Category', value: category, set: setCategory, options: CATEGORIES.map((c) => [c, c]) },
          { label: 'Status', value: status, set: setStatus, options: [['ready', 'Ready'], ['processing', 'Analyzing'], ['failed', 'Failed']] },
        ].map((f) => (
          <select key={f.label} aria-label={f.label} value={f.value} onChange={(e) => { f.set(e.target.value); setPage(1); }}
            className="h-10 rounded-md border border-rule bg-white px-2.5 text-sm">
            <option value="">All {f.label.toLowerCase() === 'status' ? 'statuses' : 'categories'}</option>
            {f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        ))}
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} className="h-10 rounded-md border border-rule bg-white px-2.5 text-sm">
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option>
        </select>
      </div>

      {error && <ErrorNote message={error} />}
      {!data && !error ? <Spinner /> : data && (
        <div className="panel overflow-hidden">
          {data.items.length === 0 ? (
            filtered ? <EmptyState title="No matching documents" body="Try a different file name, category or status." />
              : <EmptyState title="Upload your first document" body="DocuMind reads it, writes a summary, files it by category and pulls out names, dates and amounts."
                  action={<Button onClick={() => setShowUpload(true)}>Upload documents</Button>} />
          ) : (
            <ul className="divide-y divide-rule">
              {data.items.map((d) => (
                <li key={d.id} className="group flex items-center gap-4 px-4 py-4 hover:bg-paper sm:px-5">
                  <FileText className="hidden h-6 w-6 shrink-0 text-ink-mute sm:block" aria-hidden />
                  <Link to={`/documents/${d.id}`} className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium">{d.filename}</span>
                      <StatusBadge status={d.status} />
                    </div>
                    <p className="mt-1 line-clamp-1 text-sm text-ink-soft">
                      {d.status === 'failed' ? d.error : d.summary ?? 'Reading and summarizing this document…'}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-mute">
                      {d.category && <Tag>{d.category}</Tag>}
                      <span>{d.file_type.toUpperCase()} · {formatBytes(d.size_bytes)}{d.page_count ? ` · ${d.page_count} pages` : ''} · {formatDate(d.created_at)}</span>
                    </div>
                  </Link>
                  <button onClick={() => setDel(d)} aria-label={`Delete ${d.filename}`}
                    className="rounded p-2 text-ink-mute hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
          )}
          <Pagination page={data.page} total={data.total} pageSize={data.page_size} onChange={setPage} />
        </div>
      )}

      {showUpload && <UploadModal onClose={closeUpload} onDone={load} />}
      {del && (
        <Confirm title="Delete this document?" confirmLabel="Delete" onClose={() => setDel(null)}
          body={`“${del.filename}”, its summary and its question history will be permanently removed.`}
          onConfirm={async () => {
            try { await api(`/documents/${del.id}`, { method: 'DELETE' }); toast('Document deleted'); setDel(null); load(); }
            catch (e) { toast((e as Error).message, 'error'); }
          }} />
      )}
    </>
  );
}
