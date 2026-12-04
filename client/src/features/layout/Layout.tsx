import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../../ui/i18n';

const items = [
  { to: '/', key: 'nav.dashboard', end: true },
  { to: '/schedule', key: 'nav.schedule' },
  { to: '/patients', key: 'nav.patients' },
  { to: '/money', key: 'nav.money', not: ['readonly'] },
  { to: '/reports', key: 'nav.reports', not: ['frontdesk', 'readonly'] },
  { to: '/codes', key: 'nav.codes', not: ['frontdesk'] },
  { to: '/coding', key: 'nav.coding', not: ['frontdesk'] },
  { to: '/exercises', key: 'nav.exercises' },
  { to: '/outcomes', key: 'nav.outcomes', not: ['frontdesk'] },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const { t, lang, setLang } = useI18n();
  const nav = useNavigate();
  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <aside style={{ width: 210, background: 'var(--sidebar)', color: 'var(--sidebar-text)', display: 'flex', flexDirection: 'column', position: 'sticky', top: 0, height: '100vh' }}>
        <div style={{ padding: '18px 18px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 30, height: 30, borderRadius: 9, background: 'var(--teal)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 800, fontSize: 13 }}>PF</div>
          <div style={{ color: '#fff', fontWeight: 700 }}>PhysioFlow</div>
        </div>
        <nav style={{ flex: 1, padding: '6px 10px' }}>
          {items.filter((i: any) => !i.not?.includes(user?.role)).map((i) => (
            <NavLink key={i.to} to={i.to} end={i.end as any}
              style={({ isActive }) => ({
                display: 'block', padding: '9px 12px', borderRadius: 8, marginBottom: 2, fontSize: 13, fontWeight: 600,
                color: isActive ? '#fff' : 'var(--sidebar-text)', background: isActive ? 'rgba(14,159,138,0.25)' : 'transparent',
              })}>
              {t(i.key)}
            </NavLink>
          ))}
        </nav>
        <div style={{ padding: 14, borderTop: '1px solid rgba(255,255,255,0.08)', fontSize: 12 }}>
          <div style={{ color: '#fff', fontWeight: 600 }}>{user?.full_name}</div>
          <div className="small" style={{ textTransform: 'capitalize', marginBottom: 8 }}>{user?.role}</div>
          <div className="row" style={{ marginBottom: 8 }}>
            <button className={`btn ${lang === 'en' ? '' : 'ghost'}`} style={{ fontSize: 11, padding: '4px 8px' }} onClick={() => setLang('en')}>EN</button>
            <button className={`btn ${lang === 'ar' ? '' : 'ghost'}`} style={{ fontSize: 11, padding: '4px 8px' }} onClick={() => setLang('ar')}>ع</button>
          </div>
          <button className="btn ghost" style={{ fontSize: 11, padding: '5px 10px', color: 'var(--sidebar-text)', borderColor: 'var(--sidebar-text)' }}
            onClick={async () => { await logout(); nav('/login'); }}>
            {t('nav.signOut')}
          </button>
        </div>
      </aside>
      <main style={{ flex: 1, padding: 24, maxWidth: 1200 }}>
        <Outlet />
      </main>
    </div>
  );
}
