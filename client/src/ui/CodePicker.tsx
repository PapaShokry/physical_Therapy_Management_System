import { useEffect, useState } from 'react';
import { api } from '../api';
import { useDebounced } from './useDebounced';

export interface CodeHit { id: number; code: string; display: string; chapter: string }

// Type a code (M54.5) or a term (low back pain); click a hit to choose it.
export default function CodePicker({ onPick }: { onPick: (c: CodeHit) => void }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [hits, setHits] = useState<CodeHit[]>([]);
  useEffect(() => {
    if (!dq.trim()) { setHits([]); return; }
    api<{ codes: CodeHit[] }>(`/api/codes/search?q=${encodeURIComponent(dq)}`).then((r) => setHits(r.codes)).catch(() => setHits([]));
  }, [dq]);
  return (
    <div>
      <input className="input" autoFocus placeholder="Search ICD-10-CM by code or term, e.g. M54.5 or knee sprain" value={q} onChange={(e) => setQ(e.target.value)} />
      {hits.length > 0 && (
        <div className="search-results">
          {hits.map((h) => (
            <button key={h.id} onClick={() => onPick(h)}>
              <span className="mono" style={{ fontWeight: 700 }}>{h.code}</span> {h.display}
              <span className="muted small"> · {h.chapter}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
