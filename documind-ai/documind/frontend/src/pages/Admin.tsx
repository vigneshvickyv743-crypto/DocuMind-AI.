import { Plus, Search as SearchIcon, Trash2 } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { BarChart, Button, Confirm, ErrorNote, Input, Modal, PageHeader, Select, Spinner, cn, useToast } from '../components/ui';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { formatBytes, formatDate, timeAgo } from '../lib/format';
import type { AdminStats, AdminUser, Role } from '../types';

function CreateUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ full_name: '', email: '', password: '', role: 'user' as Role });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/admin/users', { json: f }); toast('User created'); onDone(); onClose(); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Add a user" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorNote message={error} />}
        <Input label="Full name" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required minLength={2} />
        <Input label="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
        <Input label="Temporary password" type="text" value={f.password} hint="At least 8 characters, with a letter and a number." onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={8} />
        <Select label="Role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
          <option value="user">User</option><option value="admin">Administrator</option>
        </Select>
        <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Create user</Button></div>
      </form>
    </Modal>
  );
}

export default function Admin() {
  const { user: me } = useAuth();
  const toast = useToast();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [del, setDel] = useState<AdminUser | null>(null);

  const loadStats = useCallback(() => api<AdminStats>('/admin/stats').then(setStats).catch((e) => setError(e.message)), []);
  const loadUsers = useCallback(() => api<AdminUser[]>(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`).then(setUsers).catch((e) => setError(e.message)), [q]);
  useEffect(() => { loadStats(); }, [loadStats]);
  useEffect(() => { const t = setTimeout(loadUsers, 250); return () => clearTimeout(t); }, [loadUsers]);

  async function patch(u: AdminUser, body: { role?: Role; is_active?: boolean }) {
    try { await api(`/admin/users/${u.id}`, { method: 'PATCH', json: body }); loadUsers(); loadStats(); toast('User updated'); }
    catch (e) { toast((e as Error).message, 'error'); }
  }

  if (error && !stats) return <ErrorNote message={error} />;
  if (!stats) return <Spinner />;
  const tiles = [
    ['Users', stats.users, `${stats.active_users} active accounts`],
    ['Signed in this week', stats.active_last_7_days, `${stats.admins} administrators`],
    ['Documents', stats.documents, `${stats.by_status.failed ?? 0} failed`],
    ['Storage used', formatBytes(stats.storage_bytes), `${stats.questions} questions asked`],
  ];

  return (
    <>
      <PageHeader title="Administration" description="Manage accounts and keep an eye on platform usage. Administrators cannot read users’ documents."
        actions={<Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" aria-hidden /> Add user</Button>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(([l, v, n]) => (
          <div key={l as string} className="panel p-5"><p className="text-sm text-ink-mute">{l}</p><p className="mt-2 text-3xl font-semibold tracking-tight">{v}</p><p className="mt-1 text-xs text-ink-mute">{n}</p></div>
        ))}
      </div>
      <section className="panel mt-6 p-5">
        <h2 className="font-semibold">Platform uploads, last 14 days</h2>
        <div className="mt-4"><BarChart data={stats.uploads_per_day} label="Documents uploaded across the platform per day" /></div>
      </section>

      <section className="panel mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <h2 className="font-semibold">Users</h2>
          <label className="relative block w-full sm:w-64"><span className="sr-only">Search users</span>
            <SearchIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-mute" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="h-9 w-full rounded-md border border-rule pl-9 pr-3 text-sm focus:border-deep-500 focus:outline-none" />
          </label>
        </div>
        {!users ? <Spinner /> : (
          <div className="overflow-x-auto border-t border-rule">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <thead className="bg-paper text-ink-soft"><tr>
                {['User', 'Role', 'Documents', 'Last sign-in', 'Status', ''].map((h) => <th key={h} className="px-5 py-2.5 font-medium">{h}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-rule">
                {users.map((u) => {
                  const self = u.id === me?.id;
                  return (
                    <tr key={u.id} className={cn(!u.is_active && 'text-ink-mute')}>
                      <td className="px-5 py-3"><p className="font-medium">{u.full_name}{self && <span className="ml-2 text-xs font-normal text-ink-mute">(you)</span>}</p><p className="text-xs text-ink-mute">{u.email}</p></td>
                      <td className="px-5 py-3">
                        <select aria-label={`Role for ${u.full_name}`} value={u.role} disabled={self} onChange={(e) => patch(u, { role: e.target.value as Role })} className="rounded-md border border-rule bg-white px-2 py-1 text-sm disabled:bg-paper">
                          <option value="user">User</option><option value="admin">Administrator</option>
                        </select>
                      </td>
                      <td className="px-5 py-3">{u.document_count} <span className="text-xs text-ink-mute">· {formatBytes(u.storage_bytes)}</span></td>
                      <td className="px-5 py-3 text-ink-soft">{u.last_login_at ? timeAgo(u.last_login_at) : 'Never'}<span className="block text-xs text-ink-mute">Joined {formatDate(u.created_at)}</span></td>
                      <td className="px-5 py-3">
                        <button role="switch" aria-checked={u.is_active} aria-label={`${u.is_active ? 'Deactivate' : 'Activate'} ${u.full_name}`} disabled={self} onClick={() => patch(u, { is_active: !u.is_active })}
                          className={cn('relative h-6 w-11 rounded-full transition-colors disabled:opacity-50', u.is_active ? 'bg-deep-500' : 'bg-rule')}>
                          <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all', u.is_active ? 'left-[22px]' : 'left-0.5')} />
                        </button>
                      </td>
                      <td className="px-5 py-3 text-right"><button disabled={self} onClick={() => setDel(u)} aria-label={`Delete ${u.full_name}`} className="rounded p-2 text-ink-mute hover:bg-red-50 hover:text-red-700 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {users.length === 0 && <p className="px-5 py-10 text-center text-sm text-ink-mute">No users match your search.</p>}
          </div>
        )}
      </section>

      {creating && <CreateUser onClose={() => setCreating(false)} onDone={() => { loadUsers(); loadStats(); }} />}
      {del && (
        <Confirm title={`Delete ${del.full_name}?`} confirmLabel="Delete user" onClose={() => setDel(null)}
          body={`This permanently removes the account and its ${del.document_count} documents. This cannot be undone.`}
          onConfirm={async () => { try { await api(`/admin/users/${del.id}`, { method: 'DELETE' }); toast('User deleted'); setDel(null); loadUsers(); loadStats(); } catch (e) { toast((e as Error).message, 'error'); } }} />
      )}
    </>
  );
}
