import { useState } from 'react';
import { Image, Smile } from 'lucide-react';
import type { CourseNode } from '../../../domain/src/course/courseModel';

const icons = ['📚', '💡', '🔬', '🧩', '🚀', '🌱', '🎨', '💻'];
const presets: Record<string, string> = {
  dawn: 'linear-gradient(115deg, #f6d8cc, #eadcf7)',
  coast: 'linear-gradient(125deg, #bddfef, #deeed7)',
  meadow: 'linear-gradient(115deg, #cee6c9, #f7edce)',
};
function imageUrl(value: string) {
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : ''; }
  catch { return ''; }
}
export function LessonCover({ cover }: { cover?: string }) {
  if (!cover) return null;
  if (Object.hasOwn(presets, cover))
    return <div className="cv-lesson-cover" style={{ background: presets[cover] }} aria-hidden="true"/>;
  const url = imageUrl(cover);
  return url ? <img className="cv-lesson-cover" src={url} alt="" referrerPolicy="no-referrer"/> : null;
}
export function PageAppearance({ page, change }: { page: CourseNode; change: (page: CourseNode) => void }) {
  const [menu, setMenu] = useState<'icon' | 'cover'>();
  const [custom, setCustom] = useState('');
  const [error, setError] = useState('');
  return <>
    <LessonCover cover={page.cover}/>
    {page.icon && <div className="cv-lesson-icon" aria-hidden="true">{page.icon}</div>}
    <div className="cv-page-appearance">
      <button type="button" onClick={() => setMenu(menu === 'icon' ? undefined : 'icon')} aria-expanded={menu === 'icon'}><Smile size={15}/> {page.icon ? 'Change icon' : 'Add icon'}</button>
      <button type="button" onClick={() => setMenu(menu === 'cover' ? undefined : 'cover')} aria-expanded={menu === 'cover'}><Image size={15}/> {page.cover ? 'Change cover' : 'Add cover'}</button>
      {menu && <div className="cv-page-appearance-menu" onKeyDown={event => { if (event.key === 'Escape') setMenu(undefined); }}>
        {menu === 'icon' ? <div className="cv-page-icons" aria-label="Page icons">{icons.map(icon =>
          <button type="button" key={icon} aria-label={'Use ' + icon + ' icon'} onClick={() => { change({ ...page, icon }); setMenu(undefined); }}>{icon}</button>)}</div>
          : <>
            <div className="cv-page-covers">{Object.entries(presets).map(([cover, background]) =>
              <button key={cover} type="button" style={{ background }} onClick={() => { change({ ...page, cover }); setMenu(undefined); }}>{cover}</button>)}</div>
            <form onSubmit={event => {
              event.preventDefault();
              const cover = imageUrl(custom);
              if (!cover || cover.length > 2048) { setError('Enter a valid HTTPS image URL.'); return; }
              change({ ...page, cover }); setMenu(undefined); setCustom(''); setError('');
            }}>
              <label>Cover image URL<input type="url" value={custom} onChange={event => setCustom(event.target.value)} required maxLength={2048}/></label>
              <button type="submit">Use image</button>{error && <p role="alert">{error}</p>}
            </form>
          </>}
        {(menu === 'icon' ? page.icon : page.cover) && <button type="button" onClick={() => {
          const next = { ...page };
          delete next[menu];
          change(next); setMenu(undefined);
        }}>Remove {menu}</button>}
      </div>}
    </div>
  </>;
}
