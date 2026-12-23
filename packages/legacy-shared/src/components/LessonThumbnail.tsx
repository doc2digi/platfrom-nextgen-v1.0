import { useEffect, useState } from 'react';
import { DEFAULT_LESSON_THUMBNAIL } from '../../../domain/src/shared/helpers';

export function DefaultThumbnailTitle({ title }: { title: string }) {
  if (!title.trim()) return null;
  return <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-[#071a14]/95 via-[#071a14]/75 to-transparent px-[5%] pb-[10%] pt-[4%] text-left text-white" title={title}>
    <span className="block line-clamp-2 break-words font-bold leading-tight" style={{ fontSize: 'clamp(9px, 5cqw, 24px)', textShadow: '0 1px 3px rgba(0,0,0,.6)' }}>{title}</span>
  </span>;
}

export function LessonThumbnail({ src, title, alt = '', className = '' }: { src?: string; title: string; alt?: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const resolved = failed ? DEFAULT_LESSON_THUMBNAIL : src?.trim() || DEFAULT_LESSON_THUMBNAIL;
  return <span className={`relative block h-full w-full overflow-hidden ${className}`} style={{ containerType: 'inline-size' }}>
    <img src={resolved} alt={alt} loading="lazy" className="h-full w-full object-cover" onError={() => { if (!failed) setFailed(true); }} />
    {resolved === DEFAULT_LESSON_THUMBNAIL && <DefaultThumbnailTitle title={title} />}
  </span>;
}
