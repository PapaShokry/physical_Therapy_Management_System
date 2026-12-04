import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useDebounced } from '../../ui/useDebounced';
import { useI18n } from '../../ui/i18n';

export default function ExercisesPage() {
  const { t } = useI18n();
  const [q, setQ] = useState(''); const dq = useDebounced(q);
  const [region, setRegion] = useState(''); const [category, setCategory] = useState('');
  const [filters, setFilters] = useState<any>({ regions: [], categories: [] });
  const [rows, setRows] = useState<any[]>([]);
  const [open, setOpen] = useState<any>(null);
  const [sheetLang, setSheetLang] = useState<'en' | 'ar'>('en');
  useEffect(() => { api('/api/exercises/filters').then(setFilters); }, []);
  useEffect(() => { api(`/api/exercises?q=${encodeURIComponent(dq)}&region=${region}&category=${category}`).then((r) => setRows(r.exercises)); }, [dq, region, category]);
  const show = async (id: number) => setOpen((await api(`/api/exercises/${id}`)).exercise);
  const ar = sheetLang === 'ar' && open?.name_ar;
  return (
    <div>
      <div className="spread"><h1>{t('nav.exercises')}</h1>
        <div className="row">
          <span className="muted small">Patient sheet:</span>
          <button className={`btn ${sheetLang === 'en' ? '' : 'ghost'}`} style={{ padding: '4px 10px' }} onClick={() => setSheetLang('en')}>EN</button>
          <button className={`btn ${sheetLang === 'ar' ? '' : 'ghost'}`} style={{ padding: '4px 10px' }} onClick={() => setSheetLang('ar')}>ع</button>
        </div></div>
      <div className="tagline">{rows.length} exercises. Illustrations are drawn for this app, not copied from any commercial library.</div>
      <div className="row no-print" style={{ margin: '12px 0' }}>
        <input className="input" placeholder={t('Search exercises')} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" style={{ width: 160 }} value={region} onChange={(e) => setRegion(e.target.value)}><option value="">{t('All regions')}</option>{filters.regions.map((r: string) => <option key={r}>{r}</option>)}</select>
        <select className="input" style={{ width: 160 }} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">{t('All types')}</option>{filters.categories.map((r: string) => <option key={r}>{r}</option>)}</select>
      </div>
      <div className="grid no-print" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
        {rows.map((x) => (<div key={x.id} className="card" style={{ cursor: 'pointer', padding: 10 }} onClick={() => show(x.id)}>
          <div dangerouslySetInnerHTML={{ __html: x.svg }} />
          <div style={{ fontWeight: 700, marginTop: 6 }}>{x.name}</div>
          {x.name_ar ? <div dir="rtl" className="small muted">{x.name_ar}</div> : null}
          <div className="row small" style={{ marginTop: 4 }}><span className="chip">{x.body_region}</span><span className="chip grey">{x.category}</span><span className="chip grey">{x.difficulty}</span></div></div>))}
      </div>
      {open && (<div className="modal-veil" onClick={() => setOpen(null)}><div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="print-sheet" dir={ar ? 'rtl' : 'ltr'}>
          {/* the illustration never mirrors: anatomy has a side */}
          <div dir="ltr" dangerouslySetInnerHTML={{ __html: open.svg }} />
          <h2 style={{ marginTop: 10 }}>{ar ? open.name_ar : open.name}</h2>
          {!ar && <p>{open.description}</p>}
          <h3>{ar ? 'طريقة التمرين' : 'How to do it'}</h3>
          <div style={{ whiteSpace: 'pre-line' }}>{ar ? open.instructions_ar : open.instructions}</div>
          <h3 style={{ marginTop: 10 }}>{ar ? 'الجرعة' : 'Dose'}</h3>
          <div>{ar ? (open.dose_ar ?? '') : open.default_dose}</div>
          {open.equipment && <><h3 style={{ marginTop: 10 }}>{ar ? 'تحتاج' : 'You need'}</h3><div>{open.equipment}</div></>}
          {(ar ? open.precautions_ar : open.precautions) && (
            <div className="alert-banner" style={{ marginTop: 10 }}>
              {ar ? `توقف وأخبر معالجك إذا: ${open.precautions_ar}` : open.precautions}
            </div>)}
        </div>
        <div className="row no-print" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => window.print()}>{t('Print for patient')}</button>
          <button className="btn" onClick={() => setOpen(null)}>{t('Close')}</button>
        </div>
      </div></div>)}
    </div>
  );
}
