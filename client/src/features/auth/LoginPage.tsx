import { useI18n } from '../../ui/i18n';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';

export default function LoginPage() {
  const { t } = useI18n();
  const { login } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await login(email, password); nav('/'); }
    catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--sidebar)' }}>
      <form className="card" style={{ width: 360, padding: 28 }} onSubmit={submit}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--teal)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 800 }}>PF</div>
          <h1 style={{ margin: 0 }}>PhysioFlow</h1>
        </div>
        <p className="muted small" style={{ marginBottom: 18 }}>{t('Physiotherapy clinic management')}</p>
        <label className="f">Email</label>
        <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
        <label className="f">Password</label>
        <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <div className="alert-banner" style={{ marginTop: 12 }}>{error}</div>}
        <button className="btn" style={{ width: '100%', marginTop: 16, padding: 10 }} disabled={busy}>
          {busy ? 'Signing in...' : 'Sign in'}
        </button>
        <p className="muted small" style={{ marginTop: 14 }}>Demo: doctor@demo.physioflow.app / demo-doctor-2026</p>
      </form>
    </div>
  );
}
