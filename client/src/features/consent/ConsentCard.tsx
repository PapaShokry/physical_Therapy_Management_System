import { useI18n } from '../../ui/i18n';
import { useEffect, useState } from 'react';
import { api, post } from '../../api';

export default function ConsentCard({ patientId, canCreate = true }: { patientId: number; canCreate?: boolean }) {
  const { t } = useI18n();
  const [rows, setRows] = useState<any[]>([]);
  const [tpls, setTpls] = useState<any[]>([]);
  const [tpl, setTpl] = useState('');
  const [lang, setLang] = useState('en');
  const [made, setMade] = useState<any>(null);
  const [err, setErr] = useState('');
  const load = () => api(`/api/patients/${patientId}/consents`).then((r) => setRows(r.consents)).catch((e) => setErr(e.message));
  useEffect(() => { load(); api('/api/consent-templates').then((r) => { setTpls(r.templates); setTpl(String(r.templates[0]?.id ?? '')); }).catch(() => {}); }, [patientId]);
  const create = async () => {
    setErr('');
    try { setMade(await post(`/api/patients/${patientId}/consents`, { template_id: Number(tpl), language: lang })); load(); } catch (e: any) { setErr(e.message); }
  };
  const revoke = async (id: number) => { if (confirm('Cancel this link or withdraw this consent?')) { await post(`/api/consents/${id}/revoke`, {}); load(); } };
  return (
    <div className="card">
      <h2>{t('Consent')}</h2>
      {err && <div style={{ color: '#B3261E' }}>{err}</div>}
      <table className="t"><thead><tr><th>{t('Form')}</th><th>{t('Status')}</th><th>{t('Signed by')}</th><th>{t('When')}</th><th></th></tr></thead><tbody>
        {rows.map((r) => (<tr key={r.id}><td>{r.title}</td>
          <td><span className={`chip ${r.status === 'signed' ? '' : r.status === 'pending' ? 'amber' : 'grey'}`}>{r.status}</span></td>
          <td>{r.signer_name ? `${r.signer_name} (${r.signer_relation})` : '-'}</td><td>{(r.signed_at ?? r.created_at).slice(0, 16)}</td>
          <td>{r.status !== 'revoked' && r.status !== 'expired' && canCreate && <button className="btn ghost" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => revoke(r.id)}>{r.status === 'signed' ? 'Withdraw' : 'Cancel link'}</button>}</td></tr>))}
        {!rows.length && <tr><td colSpan={5} className="muted">{t('No consent requested yet.')}</td></tr>}</tbody></table>
      {canCreate && <div className="row" style={{ marginTop: 10 }}>
        <select className="input" style={{ width: 300 }} value={tpl} onChange={(e) => setTpl(e.target.value)}>{tpls.map((t) => <option key={t.id} value={t.id}>{t.title_en}</option>)}</select>
        <select className="input" style={{ width: 120 }} value={lang} onChange={(e) => setLang(e.target.value)}><option value="en">{t('English')}</option><option value="ar">العربية</option></select>
        <button className="btn" disabled={!tpl} onClick={create}>{t('Show QR code')}</button>
      </div>}
      {made && (
        <div style={{ marginTop: 12, display: 'flex', gap: 16, alignItems: 'center' }}>
          <div style={{ width: 180, height: 180 }} dangerouslySetInnerHTML={{ __html: made.qr_svg }} />
          <div className="small"><div>{t('Ask the patient to scan this with their phone camera.')}</div>
            <div className="muted">The link works once and expires in {made.expires_in_days} days. It is shown only now.</div>
            <div className="mono" style={{ wordBreak: 'break-all', marginTop: 6, maxWidth: 420 }}>{made.url}</div></div>
        </div>)}
    </div>
  );
}
