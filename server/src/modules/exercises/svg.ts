// Generated exercise illustrations. Every figure is drawn here, from simple poses,
// so the library ships license-clean artwork with no scraped or commercial images.

type Segment = [number, number, number, number];
interface Pose { head: [number, number]; body: Segment[]; highlight?: [number, number]; arrow?: Segment; }

const POSES: Record<string, Pose> = {
  standing: { head: [110, 42], body: [[110, 52, 110, 96], [110, 62, 84, 82], [110, 62, 136, 82], [110, 96, 94, 140], [110, 96, 126, 140]] },
  'arms-up': { head: [110, 48], body: [[110, 58, 110, 100], [110, 68, 88, 40], [110, 68, 132, 40], [110, 100, 94, 140], [110, 100, 126, 140]] },
  squat: { head: [104, 56], body: [[104, 66, 108, 100], [108, 74, 84, 88], [108, 74, 132, 88], [108, 100, 132, 108], [132, 108, 128, 140], [108, 100, 84, 110], [84, 110, 88, 140]] },
  lunge: { head: [110, 46], body: [[110, 56, 110, 96], [110, 64, 90, 84], [110, 64, 130, 84], [110, 96, 88, 104], [88, 104, 84, 140], [110, 96, 132, 110], [132, 110, 148, 140]] },
  sitting: { head: [104, 44], body: [[104, 54, 104, 96], [104, 62, 82, 78], [104, 62, 126, 78], [104, 96, 134, 100], [134, 100, 134, 140]], },
  'sitting-reach': { head: [112, 48], body: [[112, 58, 100, 98], [108, 66, 136, 76], [100, 98, 132, 100], [132, 100, 132, 140]] },
  supine: { head: [42, 118], body: [[54, 118, 110, 118], [70, 118, 84, 96], [110, 118, 168, 118]], },
  'supine-knees-bent': { head: [42, 120], body: [[54, 120, 104, 120], [70, 120, 84, 102], [104, 120, 122, 96], [122, 96, 146, 120], [146, 120, 146, 140]] },
  bridge: { head: [42, 122], body: [[54, 122, 104, 98], [70, 114, 84, 100], [104, 98, 126, 108], [126, 108, 126, 140]] },
  'side-lying': { head: [44, 110], body: [[56, 112, 112, 118], [70, 114, 92, 100], [112, 118, 170, 118], [112, 116, 160, 96]] },
  prone: { head: [42, 118], body: [[54, 118, 112, 118], [70, 118, 92, 108], [112, 118, 170, 118]] },
  quadruped: { head: [62, 84], body: [[72, 92, 130, 92], [84, 92, 84, 140], [130, 92, 130, 140], [130, 92, 158, 96]] },
  'bird-dog': { head: [62, 84], body: [[72, 92, 130, 92], [84, 92, 56, 76], [130, 92, 130, 140], [130, 92, 168, 84]] },
  plank: { head: [42, 104], body: [[52, 108, 120, 122], [70, 112, 78, 140], [120, 122, 158, 138]] },
  'wall-slide': { head: [96, 44], body: [[96, 54, 96, 96], [96, 60, 78, 40], [96, 60, 78, 88], [96, 96, 82, 140], [96, 96, 110, 140]] },
  'single-leg': { head: [110, 42], body: [[110, 52, 110, 96], [110, 62, 86, 80], [110, 62, 134, 80], [110, 96, 110, 140], [110, 96, 132, 108]] },
};

export function exerciseSvg(pose: string, highlight?: [number, number], arrow?: Segment): string {
  const p = POSES[pose] ?? POSES.standing;
  const lines = p.body.map(([x1, y1, x2, y2]) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#0B2E25" stroke-width="7" stroke-linecap="round"/>`).join('');
  const hl = (highlight ?? p.highlight)
    ? `<circle cx="${(highlight ?? p.highlight)![0]}" cy="${(highlight ?? p.highlight)![1]}" r="13" fill="none" stroke="#0E9F8A" stroke-width="3.5" stroke-dasharray="4 3"/>` : '';
  const ar = (arrow ?? p.arrow)
    ? `<line x1="${(arrow ?? p.arrow)![0]}" y1="${(arrow ?? p.arrow)![1]}" x2="${(arrow ?? p.arrow)![2]}" y2="${(arrow ?? p.arrow)![3]}" stroke="#0E9F8A" stroke-width="3" marker-end="url(#ah)"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 170" role="img">
<defs><marker id="ah" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#0E9F8A"/></marker></defs>
<rect width="220" height="170" rx="14" fill="#E3F5F0"/>
<line x1="16" y1="140" x2="204" y2="140" stroke="#BFDCD3" stroke-width="3" stroke-linecap="round"/>
<circle cx="${p.head[0]}" cy="${p.head[1]}" r="11" fill="#0B2E25"/>
${lines}${hl}${ar}
</svg>`;
}
