import { ArrowLeft, Download, FileDown, RefreshCw, Send, Trash2 } from 'lucide-react';
import { FormEvent, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button, Confirm, EmptyState, ErrorNote, Spinner, StatusBadge, Tabs, Tag, useToast } from '../components/ui';
import { api, download } from '../lib/api';
import { formatBytes, formatDate } from '../lib/format';
import type { DocumentDetail as Doc, KeyInfo, Labelled, Message } from '../types';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel p-5">
      <h3 className="mb-3 font-semibold">{title}</h3>
      {children}
    </section>
  );
}
const Value = ({ children }: { children: ReactNode }) => <span className="marker font-serif text-[17px]">{children}</span>;

function Pairs({ items }: { items: Labelled[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((it, i) => (
        <div key={i}><dt className="text-xs text-ink-mute">{it.label}</dt><dd className="mt-0.5 leading-7"><Value>{it.value}</Value></dd></div>
      ))}
    </dl>
  );
}

function Extracted({ info }: { info: KeyInfo }) {
  const blocks: ReactNode[] = [];
  if (info.dates?.length) blocks.push(<Section key="d" title="Dates"><Pairs items={info.dates} /></Section>);
  if (info.amounts?.length) blocks.push(<Section key="a" title="Amounts and figures"><Pairs items={info.amounts} /></Section>);
  if (info.key_facts?.length) blocks.push(<Section key="k" title="Key facts and terms"><Pairs items={info.key_facts} /></Section>);
  if (info.people?.length) blocks.push(
    <Section key="p" title="People">
      <ul className="grid gap-2 sm:grid-cols-2">{info.people.map((p, i) => (
        <li key={i}><Value>{p.name}</Value>{p.role && <span className="ml-2 text-sm text-ink-soft">{p.role}</span>}</li>))}</ul>
    </Section>);
  const chips = (title: string, list?: string[]) => list?.length ? (
    <Section key={title} title={title}><div className="flex flex-wrap gap-2">{list.map((o, i) => <span key={i} className="rounded-md border border-rule px-2.5 py-1 text-sm">{o}</span>)}</div></Section>) : null;
  blocks.push(chips('Organizations', info.organizations), chips('Locations', info.locations));
  if (info.action_items?.length) blocks.push(
    <Section key="ai" title="Action items"><ul className="list-disc space-y-1.5 pl-5 text-sm">{info.action_items.map((a, i) => <li key={i}>{a}</li>)}</ul></Section>);
  const shown = blocks.filter(Boolean);
  if (!shown.length) return <EmptyState title="Nothing to extract" body="No dates, amounts, names or action items were found in this document." />;
  return <div className="grid gap-4">{shown}</div>;
}

const SUGGESTIONS = ['What are the most important points?', 'Who are the parties or people involved?', 'List any deadlines or obligations.', 'Are there any risks or unusual terms?'];

function Ask({ doc }: { doc: Doc }) {
  const toast = useToast();
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { api<Message[]>(`/documents/${doc.id}/messages`).then(setMsgs).catch((e) => toast(e.message, 'error')); }, [doc.id, toast]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs, busy]);

  async function send(q: string) {
    const question = q.trim();
    if (question.length < 2 || busy) return;
    setText(''); setBusy(true);
    setMsgs((m) => [...(m ?? []), { id: -Date.now(), role: 'user', content: question, created_at: new Date().toISOString() }]);
    try {
      const reply = await api<Message>(`/documents/${doc.id}/ask`, { json: { question } });
      setMsgs((m) => [...(m ?? []), reply]);
    } catch (e) {
      toast((e as Error).message, 'error');
      setMsgs((m) => (m ?? []).slice(0, -1)); setText(question);
    } finally { setBusy(false); }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); send(text); };

  if (!msgs) return <Spinner />;
  return (
    <div className="panel flex h-[32rem] flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto p-5" aria-live="polite">
        {msgs.length === 0 && (
          <div>
            <p className="text-sm text-ink-soft">Ask anything about this document. Answers come only from its text.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)} className="rounded-full border border-rule px-3 py-1.5 text-sm hover:border-deep-500 hover:bg-deep-50">{s}</button>)}
            </div>
          </div>
        )}
        {msgs.map((m) => m.role === 'user' ? (
          <div key={m.id} className="flex justify-end"><p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-deep px-4 py-2.5 text-sm text-white">{m.content}</p></div>
        ) : (
          <div key={m.id} className="max-w-[92%] whitespace-pre-wrap font-serif text-[17px] leading-7">{m.content}</div>
        ))}
        {busy && <p className="text-sm text-ink-mute">Reading the document…</p>}
        <div ref={end} />
      </div>
      <form onSubmit={submit} className="flex items-end gap-2 border-t border-rule p-3">
        <label className="flex-1"><span className="sr-only">Your question</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000} placeholder="Ask a question about this document"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }}
            className="max-h-32 min-h-10 w-full resize-none rounded-md border border-rule px-3 py-2 text-sm focus:border-deep-500 focus:outline-none focus:ring-2 focus:ring-deep-500/20" />
        </label>
        <Button type="submit" disabled={busy || text.trim().length < 2} aria-label="Send question"><Send className="h-4 w-4" /></Button>
      </form>
    </div>
  );
}

function FullText({ id }: { id: number }) {
  const [t, setT] = useState<{ text: string; truncated: boolean } | null>(null);
  useEffect(() => { api<{ text: string; truncated: boolean }>(`/documents/${id}/text`).then(setT); }, [id]);
  if (!t) return <Spinner />;
  return (
    <div className="panel p-6">
      <pre className="max-h-[36rem] overflow-auto whitespace-pre-wrap font-serif text-[16px] leading-7">{t.text}</pre>
      {t.truncated && <p className="mt-3 text-xs text-ink-mute">Showing the first 200,000 characters.</p>}
    </div>
  );
}

export default function DocumentDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const [doc, setDoc] = useState<Doc | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'overview' | 'info' | 'ask' | 'text'>('overview');
  const [confirm, setConfirm] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(() => api<Doc>(`/documents/${id}`).then(setDoc).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (doc?.status !== 'processing') return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [doc?.status, load]);

  if (error) return <div className="space-y-4"><ErrorNote message={error} /><Link to="/documents" className="text-sm text-deep-600 underline">Back to documents</Link></div>;
  if (!doc) return <Spinner />;

  const exportAs = (fmt: string) => download(`/documents/${doc.id}/export?format=${fmt}`, `summary.${fmt}`).catch((e) => toast(e.message, 'error'));
  const ready = doc.status === 'ready';

  return (
    <>
      <Link to="/documents" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> Documents</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold tracking-tight">{doc.filename}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
            <StatusBadge status={doc.status} />
            {doc.category && <Tag>{doc.category}</Tag>}
            <span>{doc.file_type.toUpperCase()} · {formatBytes(doc.size_bytes)}{doc.page_count ? ` · ${doc.page_count} pages` : ''} · Uploaded {formatDate(doc.created_at)}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {ready && (
            <div className="flex overflow-hidden rounded-md border border-rule bg-white" role="group" aria-label="Export summary">
              <span className="flex items-center gap-1.5 px-3 text-sm text-ink-soft"><FileDown className="h-4 w-4" aria-hidden /> Export</span>
              {[['md', 'Markdown'], ['docx', 'Word'], ['json', 'JSON']].map(([f, l]) => (
                <button key={f} onClick={() => exportAs(f)} className="border-l border-rule px-3 text-sm hover:bg-paper">{l}</button>
              ))}
            </div>
          )}
          <Button variant="secondary" onClick={() => download(`/documents/${doc.id}/file`, doc.filename).catch((e) => toast(e.message, 'error'))}><Download className="h-4 w-4" aria-hidden /> Original</Button>
          <Button variant="ghost" onClick={() => setConfirm(true)} aria-label="Delete document"><Trash2 className="h-4 w-4" /></Button>
        </div>
      </div>

      {doc.status === 'processing' && <div className="panel"><Spinner label="Reading and analyzing this document. This usually takes under a minute" /></div>}
      {doc.status === 'failed' && (
        <div className="space-y-4">
          <ErrorNote message={doc.error || 'This document could not be processed.'} />
          <Button loading={retrying} onClick={async () => {
            setRetrying(true);
            try { await api(`/documents/${doc.id}/reprocess`, { method: 'POST' }); await load(); } catch (e) { toast((e as Error).message, 'error'); } finally { setRetrying(false); }
          }}><RefreshCw className="h-4 w-4" aria-hidden /> Try again</Button>
        </div>
      )}

      {ready && (
        <>
          <Tabs tabs={[{ id: 'overview', label: 'Overview' }, { id: 'info', label: 'Extracted information' }, { id: 'ask', label: 'Ask a question' }, { id: 'text', label: 'Full text' }]} value={tab} onChange={setTab} />
          {tab === 'overview' && (
            <div className="grid gap-4 lg:grid-cols-5">
              <section className="panel p-6 lg:col-span-3">
                <h2 className="mb-3 font-semibold">Summary</h2>
                <p className="font-serif text-[19px] leading-8">{doc.summary}</p>
                {doc.truncated && <p className="mt-4 text-xs text-ink-mute">This document is very long, so the middle section was skipped during analysis.</p>}
              </section>
              <section className="panel p-6 lg:col-span-2">
                <h2 className="mb-3 font-semibold">Key takeaways</h2>
                <ul className="list-disc space-y-2.5 pl-5 text-sm leading-6">{doc.bullet_points.map((b, i) => <li key={i}>{b}</li>)}</ul>
                {doc.tags.length > 0 && <div className="mt-5 flex flex-wrap gap-1.5">{doc.tags.map((t) => <Tag key={t}>{t}</Tag>)}</div>}
              </section>
            </div>
          )}
          {tab === 'info' && <Extracted info={doc.key_info} />}
          {tab === 'ask' && <Ask doc={doc} />}
          {tab === 'text' && <FullText id={doc.id} />}
        </>
      )}

      {confirm && (
        <Confirm title="Delete this document?" confirmLabel="Delete" onClose={() => setConfirm(false)}
          body="The document, its summary and its question history will be permanently removed."
          onConfirm={async () => { try { await api(`/documents/${doc.id}`, { method: 'DELETE' }); toast('Document deleted'); nav('/documents'); } catch (e) { toast((e as Error).message, 'error'); } }} />
      )}
    </>
  );
}
