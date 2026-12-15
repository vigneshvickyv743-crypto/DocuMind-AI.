import { GitCompare, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, EmptyState, ErrorNote, PageHeader, Select, Spinner, useToast, cn } from '../components/ui';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import type { Comparison, DocumentPage, DocumentSummary } from '../types';

const sig = { high: 'bg-red-50 text-red-800 ring-red-600/20', medium: 'bg-amber-50 text-amber-800 ring-amber-600/20', low: 'bg-slate-100 text-slate-700 ring-slate-500/20' };

function Bullets({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <section className="panel p-5">
      <h3 className="mb-3 font-semibold">{title}</h3>
      <ul className="list-disc space-y-1.5 pl-5 text-sm leading-6">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </section>
  );
}

function Result({ c }: { c: Comparison }) {
  const { semantic: s, text_diff: d } = c.result;
  return (
    <div className="space-y-4">
      <section className="panel grid gap-6 p-6 sm:grid-cols-[auto_1fr]">
        <div>
          <p className="text-5xl font-semibold tracking-tight">{s.similarity_score}%</p>
          <p className="mt-1 text-sm text-ink-soft">similar in meaning</p>
          <p className="mt-3 text-xs text-ink-mute">{d.ratio}% identical text · {d.counts.changed} changed, {d.counts.added} added, {d.counts.removed} removed sections</p>
        </div>
        <p className="font-serif text-[18px] leading-8">{s.overview}</p>
      </section>

      {s.differences.length > 0 && (
        <section className="panel overflow-hidden">
          <h3 className="px-5 py-4 font-semibold">Key differences</h3>
          <div className="overflow-x-auto border-t border-rule">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="bg-paper text-ink-soft"><tr>
                <th className="px-5 py-2.5 font-medium">Topic</th>
                <th className="px-3 py-2.5 font-medium">{c.doc_a_name}</th>
                <th className="px-3 py-2.5 font-medium">{c.doc_b_name}</th>
                <th className="px-5 py-2.5 font-medium">Impact</th>
              </tr></thead>
              <tbody className="divide-y divide-rule align-top">
                {s.differences.map((x, i) => (
                  <tr key={i}>
                    <td className="px-5 py-3 font-medium">{x.topic}</td>
                    <td className="px-3 py-3">{x.document_a}</td>
                    <td className="px-3 py-3">{x.document_b}</td>
                    <td className="px-5 py-3"><span className={cn('rounded-full px-2 py-0.5 text-xs font-medium capitalize ring-1 ring-inset', sig[x.significance])}>{x.significance}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Bullets title={`Only in ${c.doc_a_name}`} items={s.only_in_a} />
        <Bullets title={`Only in ${c.doc_b_name}`} items={s.only_in_b} />
      </div>
      <Bullets title="What they share" items={s.shared_points} />

      {d.ops.length > 0 && (
        <section className="panel p-5">
          <h3 className="font-semibold">Line-by-line changes</h3>
          <p className="mb-4 mt-1 text-sm text-ink-soft">Exact text that differs between the two files.</p>
          <ol className="space-y-3">
            {d.ops.map((op, i) => (
              <li key={i} className="grid gap-2 text-sm md:grid-cols-2">
                <div className={cn('rounded-md border px-3 py-2', op.a.length ? 'border-red-200 bg-red-50/60' : 'border-dashed border-rule text-ink-mute')}>
                  <p className="mb-1 text-xs font-medium text-ink-mute">{op.a.length ? 'Document A' : 'Not in document A'}</p>
                  {op.a.map((l, j) => <p key={j}>{l}</p>)}
                </div>
                <div className={cn('rounded-md border px-3 py-2', op.b.length ? 'border-emerald-200 bg-emerald-50/60' : 'border-dashed border-rule text-ink-mute')}>
                  <p className="mb-1 text-xs font-medium text-ink-mute">{op.b.length ? 'Document B' : 'Not in document B'}</p>
                  {op.b.map((l, j) => <p key={j}>{l}</p>)}
                </div>
              </li>
            ))}
          </ol>
          {d.omitted > 0 && <p className="mt-4 text-xs text-ink-mute">{d.omitted} more changed sections are not shown.</p>}
        </section>
      )}
    </div>
  );
}

export default function Compare() {
  const toast = useToast();
  const [docs, setDocs] = useState<DocumentSummary[] | null>(null);
  const [history, setHistory] = useState<Comparison[]>([]);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [current, setCurrent] = useState<Comparison | null>(null);

  useEffect(() => {
    api<DocumentPage>('/documents?status=ready&page_size=50&sort=name').then((p) => setDocs(p.items)).catch((e) => setError(e.message));
    api<Comparison[]>('/comparisons').then(setHistory).catch(() => {});
  }, []);

  async function run() {
    setBusy(true); setError('');
    try {
      const c = await api<Comparison>('/comparisons', { json: { doc_a_id: Number(a), doc_b_id: Number(b) } });
      setCurrent(c); setHistory((h) => [c, ...h]);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  if (!docs) return error ? <ErrorNote message={error} /> : <Spinner />;
  if (docs.length < 2) return (
    <>
      <PageHeader title="Compare documents" />
      <div className="panel"><EmptyState title="Two analyzed documents are needed" body="Upload at least two documents and wait for them to finish analyzing, then come back to compare them." /></div>
    </>
  );

  return (
    <>
      <PageHeader title="Compare documents" description="Find what changed between two versions, or how two documents differ in substance." />
      <div className="panel grid gap-4 p-5 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <Select label="Document A" value={a} onChange={(e) => setA(e.target.value)}>
          <option value="">Choose a document</option>{docs.filter((d) => String(d.id) !== b).map((d) => <option key={d.id} value={d.id}>{d.filename}</option>)}
        </Select>
        <Select label="Document B" value={b} onChange={(e) => setB(e.target.value)}>
          <option value="">Choose a document</option>{docs.filter((d) => String(d.id) !== a).map((d) => <option key={d.id} value={d.id}>{d.filename}</option>)}
        </Select>
        <Button onClick={run} loading={busy} disabled={!a || !b}><GitCompare className="h-4 w-4" aria-hidden /> Compare</Button>
      </div>
      {error && <div className="mt-4"><ErrorNote message={error} /></div>}
      {busy && <Spinner label="Comparing the documents" />}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_16rem] lg:items-start">
        <div>{current && !busy ? <Result c={current} /> : !busy && <p className="py-10 text-center text-sm text-ink-mute">Pick two documents to see how they differ.</p>}</div>
        {history.length > 0 && (
          <aside className="panel p-4 lg:sticky lg:top-6">
            <h2 className="mb-2 text-sm font-semibold">Earlier comparisons</h2>
            <ul className="space-y-1">
              {history.map((h) => (
                <li key={h.id} className="group flex items-start gap-1">
                  <button onClick={() => setCurrent(h)} className={cn('min-w-0 flex-1 rounded px-2 py-1.5 text-left text-xs hover:bg-paper', current?.id === h.id && 'bg-deep-50')}>
                    <span className="block truncate font-medium">{h.doc_a_name}</span><span className="block truncate text-ink-soft">vs {h.doc_b_name}</span>
                    <span className="text-ink-mute">{formatDate(h.created_at)}</span>
                  </button>
                  <button aria-label="Delete comparison" className="rounded p-1.5 text-ink-mute hover:text-red-700"
                    onClick={async () => { try { await api(`/comparisons/${h.id}`, { method: 'DELETE' }); setHistory((x) => x.filter((c) => c.id !== h.id)); if (current?.id === h.id) setCurrent(null); } catch (e) { toast((e as Error).message, 'error'); } }}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>
    </>
  );
}
