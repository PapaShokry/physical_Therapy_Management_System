import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useDebounced } from '../../ui/useDebounced';

export default function ExercisesPage() {
  const [q, setQ] = useState(''); const dq = useDebounced(q);
  const [region, setRegion] = useState(''); const [category, setCategory] = useState('');
  const [filters, setFilters] = useState<any>({ regions: [], categories: [] });
  const [rows, setRows] = useState<any[]>([]);
  const [open, setOpen] = useState<any>(null);
  useEffect(() => { api('/api/exercises/filters').then(setFilters); }, []);
  useEffect(() => { api(`/api/exercises?q=${encodeURIComponent(dq)}&region=${region}&category=${category}`).then((r) => setRows(r.exercises)); }, [dq, region, category]);
  const show = async (id: number) => setOpen((await api(`/api/exercises/${id}`)).exercise);
  return (
    <div>
      <h1>Exercise library</h1><div className="tagline">{rows.length} exercises. Illustrations are drawn for this app, not copied from any commercial library.</div>
      <div className="row" style={{ margin: '12px 0' }}>
        <input className="input" placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" style={{ width: 160 }} value={region} onChange={(e) => setRegion(e.target.value)}><option value="">All regions</option>{filters.regions.map((r: string) => <option key={r}>{r}</option>)}</select>
        <select className="input" style={{ width: 160 }} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All types</option>{filters.categories.map((r: string) => <option key={r}>{r}</option>)}</select>
        <button className="btn ghost" onClick={() => window.print()}>Print</button></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
        {rows.map((x) => (<div key={x.id} className="card" style={{ cursor: 'pointer', padding: 10 }} onClick={() => show(x.id)}>
          <div dangerouslySetInnerHTML={{ __html: x.svg }} />
          <div style={{ fontWeight: 700, marginTop: 6 }}>{x.name}</div>
          <div className="row small" style={{ marginTop: 4 }}><span className="chip">{x.body_region}</span><span className="chip grey">{x.category}</span><span className="chip grey">{x.difficulty}</span></div></div>))}
      </div>
      {open && (<div className="modal-veil" onClick={() => setOpen(null)}><div className="modal" onClick={(e) => e.stopPropagation()}>
        <div dangerouslySetInnerHTML={{ __html: open.svg }} />
        <h2 style={{ marginTop: 10 }}>{open.name}</h2><p>{open.description}</p>
        <h3>How to do it</h3><div style={{ whiteSpace: 'pre-line' }}>{open.instructions}</div>
        <h3 style={{ marginTop: 10 }}>Dose</h3><div>{open.default_dose}</div>
        {open.equipment && <><h3 style={{ marginTop: 10 }}>You need</h3><div>{open.equipment}</div></>}
        {open.precautions && <div className="alert-banner" style={{ marginTop: 10 }}>{open.precautions}</div>}
        <div className="row" style={{ marginTop: 14, justifyContent: 'flex-end' }}><button className="btn ghost" onClick={() => window.print()}>Print for patient</button><button className="btn" onClick={() => setOpen(null)}>Close</button></div>
      </div></div>)}
    </div>
  );
}
