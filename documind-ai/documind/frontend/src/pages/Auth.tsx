import { FormEvent, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Logo } from '../components/Layout';
import { Button, ErrorNote, Input } from '../components/ui';
import { useAuth } from '../lib/auth';

function Hl({ children, d }: { children: string; d: number }) {
  return <span className="marker marker-sweep text-ink" style={{ ['--d' as string]: `${d}s` }}>{children}</span>;
}

function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-deep-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Logo dark />
        <div className="max-w-lg">
          <div className="rounded-lg bg-paper p-8 text-ink">
            <p className="font-serif text-[19px] leading-8">
              This Agreement begins on <Hl d={0.5}>1 March 2027</Hl> and continues for <Hl d={1.1}>24 months</Hl>. The Client will pay
              a monthly fee of <Hl d={1.7}>₹4,80,000</Hl> within <Hl d={2.3}>15 days</Hl> of each invoice. Either party may
              terminate with <Hl d={2.9}>60 days’ written notice</Hl>.
            </p>
          </div>
          <p className="mt-8 text-2xl font-semibold leading-snug tracking-tight">Every date, amount and obligation in your documents, found and summarized in seconds.</p>
        </div>
        <p className="text-sm text-white/60">Summaries, key facts and answers from PDF, Word and text files.</p>
      </aside>
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mb-7 mt-1.5 text-sm text-ink-soft">{subtitle}</p>
          {children}
        </div>
      </main>
    </div>
  );
}

export function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from || '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try { await login(email, password); nav(from, { replace: true }); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <Shell title="Sign in" subtitle="Welcome back. Pick up where you left off.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <ErrorNote message={error} />}
        <Input label="Work email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <Button type="submit" loading={busy} className="w-full">Sign in</Button>
      </form>
      <p className="mt-6 text-sm text-ink-soft">New to DocuMind? <Link to="/register" className="font-medium text-deep-600 underline underline-offset-2">Create an account</Link></p>
    </Shell>
  );
}

export function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pwError = f.password && (f.password.length < 8 || !/\d/.test(f.password) || !/[A-Za-z]/.test(f.password))
    ? 'Use at least 8 characters with a letter and a number.' : undefined;

  async function submit(e: FormEvent) {
    e.preventDefault(); if (pwError) return;
    setError(''); setBusy(true);
    try { await register(f.name, f.email, f.password); nav('/', { replace: true }); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <Shell title="Create your account" subtitle="Start analyzing documents in a couple of minutes.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <ErrorNote message={error} />}
        <Input label="Full name" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} />
        <Input label="Work email" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
        <Input label="Password" type="password" autoComplete="new-password" value={f.password} error={pwError}
          hint="At least 8 characters, with a letter and a number." onChange={(e) => setF({ ...f, password: e.target.value })} required />
        <Button type="submit" loading={busy} className="w-full">Create account</Button>
      </form>
      <p className="mt-6 text-sm text-ink-soft">Already registered? <Link to="/login" className="font-medium text-deep-600 underline underline-offset-2">Sign in</Link></p>
    </Shell>
  );
}
