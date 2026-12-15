import { FileText, Search as SearchIcon } from 'lucide-react';
import { FormEvent, Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, EmptyState, ErrorNote, PageHeader, Tag } from '../components/ui';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import type { SearchResult } from '../types';

const EXAMPLES = ['Contracts that mention a termination notice period', 'Invoices with amounts over 10,000', 'Anything about data privacy obligations'];

/** Renders [[hit]] markers as highlighter marks without using innerHTML. */
function Snippet({ text }: { text: string }) {
  const parts = text.split(/\[\[(.*?)\]\]/gs);
  return <>{parts.map((p, i) => (i % 2 ? <span key={i} className="marker">{p}</span> : <Fragment key={i}>{p}</Fragment>))}</>;
}

export default function Search() {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [res, setRes] = useState<SearchResult | null>(null);
  const [asked, setAsked] = useState('');

  async function run(q: string) {
    if (q.trim().length < 2) return;
    setBusy(true); setError(''); setAsked(q.trim());
    try { setRes(await api<SearchResult>('/search', { json: { query: q.trim() } })); }
    catch (e) { setError((e as Error).message); setRes(null); }
    finally { setBusy(false); }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); run(query); };

  return (
    <>
      <PageHeader title="Search" description="Describe what you are looking for in plain language. DocuMind finds the documents and the passages." />
      <form onSubmit={submit} className="flex gap-2">
        <label className="relative flex-1"><span className="sr-only">Search your documents</span>
          <SearchIcon className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-ink-mute" aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} maxLength={300} placeholder="Which agreements renew automatically?"
            className="h-12 w-full rounded-lg border border-rule bg-white pl-11 pr-4 text-base focus:border-deep-500 focus:outline-none focus:ring-2 focus:ring-deep-500/20" />
        </label>
        <Button type="submit" loading={busy} disabled={query.trim().length < 2} className="h-12 px-6">Search</Button>
      </form>

      {!res && !error && !busy && (
        <div className="mt-6">
          <p className="mb-2 text-sm text-ink-soft">Try asking:</p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((x) => <button key={x} onClick={() => { setQuery(x); run(x); }} className="rounded-full border border-rule bg-white px-3 py-1.5 text-sm hover:border-deep-500">{x}</button>)}
          </div>
        </div>
      )}
      {error && <div className="mt-6"><ErrorNote message={error} /></div>}

      {res && (
        <div className="mt-6">
          <p className="mb-4 text-sm text-ink-soft">
            {res.interpretation.summary || `Results for “${asked}”`}
            {res.interpretation.keywords.length > 0 && <span className="ml-1 text-ink-mute">Searched for: {res.interpretation.keywords.join(', ')}.</span>}
          </p>
          {res.results.length === 0 ? (
            <div className="panel"><EmptyState title="No documents matched" body="Try different words, or upload the document you expected to find. Only fully analyzed documents are searched." /></div>
          ) : (
            <ul className="space-y-3">
              {res.results.map((r) => (
                <li key={r.id}>
                  <Link to={`/documents/${r.id}`} className="panel block p-5 transition-colors hover:border-deep-500">
                    <div className="flex flex-wrap items-center gap-2">
                      <FileText className="h-4 w-4 text-ink-mute" aria-hidden />
                      <span className="font-medium">{r.filename}</span>
                      {r.category && <Tag>{r.category}</Tag>}
                      <span className="ml-auto text-xs text-ink-mute">{formatDate(r.created_at)}</span>
                    </div>
                    <p className="mt-2.5 font-serif text-[17px] leading-7 text-ink-soft"><Snippet text={r.snippet} /></p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
