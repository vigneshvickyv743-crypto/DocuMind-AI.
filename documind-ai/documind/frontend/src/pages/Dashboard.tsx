import { ArrowUpRight, FileText, Files, MessageSquareText, TriangleAlert } from 'lucide-react';
import { ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart, Button, EmptyState, ErrorNote, PageHeader, Spinner, StatusBadge } from '../components/ui';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { formatBytes, timeAgo } from '../lib/format';
import type { Dashboard as DashboardData } from '../types';

function Stat({ label, value, note, icon }: { label: string; value: string | number; note?: string; icon: ReactNode }) {
  return (
    <div className="panel p-5">
      <div className="flex items-center justify-between text-ink-mute">
        <span className="text-sm">{label}</span>{icon}
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight">{value}</p>
      {note && <p className="mt-1 text-xs text-ink-mute">{note}</p>}
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = () => api<DashboardData>('/dashboard').then(setData).catch((e) => setError(e.message));
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 8000);
    return () => clearInterval(t);
  }, []);

  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return <Spinner />;
  const maxCat = Math.max(1, ...data.by_category.map((c) => c.count));

  return (
    <>
      <PageHeader
        title={`Hello, ${user?.full_name.split(' ')[0]}`}
        description="Here is what is happening across your documents."
        actions={<Link to="/documents?upload=1"><Button>Upload documents</Button></Link>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Documents" value={data.total} note={formatBytes(data.storage_bytes) + ' stored'} icon={<Files className="h-4 w-4" />} />
        <Stat label="Ready to use" value={data.ready} note={data.processing ? `${data.processing} analyzing now` : 'All analyzed'} icon={<FileText className="h-4 w-4" />} />
        <Stat label="Questions asked" value={data.questions} note={`${data.comparisons} comparisons run`} icon={<MessageSquareText className="h-4 w-4" />} />
        <Stat label="Needs attention" value={data.failed} note={data.failed ? 'Open Documents to retry' : 'Nothing failed'} icon={<TriangleAlert className="h-4 w-4" />} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <section className="panel p-5 lg:col-span-3">
          <h2 className="font-semibold">Uploads, last 14 days</h2>
          <div className="mt-4"><BarChart data={data.uploads_per_day} label="Documents uploaded per day over the last 14 days" /></div>
        </section>
        <section className="panel p-5 lg:col-span-2">
          <h2 className="font-semibold">By category</h2>
          {data.by_category.length === 0 ? (
            <p className="mt-4 text-sm text-ink-soft">Categories appear automatically after your first upload.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {data.by_category.slice(0, 6).map((c) => (
                <li key={c.category}>
                  <div className="flex justify-between text-sm"><span>{c.category}</span><span className="text-ink-mute">{c.count}</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-rule"><div className="h-full rounded-full bg-deep-500" style={{ width: `${(c.count / maxCat) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="panel mt-6">
        <div className="flex items-center justify-between px-5 py-4">
          <h2 className="font-semibold">Recent documents</h2>
          <Link to="/documents" className="text-sm font-medium text-deep-600 hover:underline">View all</Link>
        </div>
        {data.recent.length === 0 ? (
          <EmptyState title="No documents yet" body="Upload a PDF, Word or text file and DocuMind will summarize it and pull out the key facts."
            action={<Link to="/documents?upload=1"><Button>Upload your first document</Button></Link>} />
        ) : (
          <ul className="divide-y divide-rule border-t border-rule">
            {data.recent.map((d) => (
              <li key={d.id}>
                <Link to={`/documents/${d.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-paper">
                  <FileText className="h-5 w-5 shrink-0 text-ink-mute" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{d.filename}</p>
                    <p className="truncate text-xs text-ink-mute">{d.category ?? 'Analyzing'} · {timeAgo(d.created_at)}</p>
                  </div>
                  <StatusBadge status={d.status} />
                  <ArrowUpRight className="hidden h-4 w-4 text-ink-mute sm:block" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
