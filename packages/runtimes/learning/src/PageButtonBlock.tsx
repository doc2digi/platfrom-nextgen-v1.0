import type { MouseEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import type { AssessmentAddress } from './WrittenAssessment';
import { validId, type Block, type CourseNode } from '../../../domain/src/course/courseModel';

export type PageButtonNavigation = {
  pageHref?: (pageId: string) => string | undefined;
  openPage?: (pageId: string) => void;
  editing?: boolean;
  assessment?: AssessmentAddress;
};

export function safeButtonUrl(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value.trim());
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}

export function validatePageButton({ fields }: Block) {
  const issues: string[] = [];
  if (!fields.title?.trim()) issues.push('Enter a button label');
  if (fields.target === 'url' ? !safeButtonUrl(fields.url) : !validId(fields.pageId || ''))
    issues.push(fields.target === 'url' ? 'Enter a valid website URL' : 'Choose a destination page');
  return issues;
}

export function PageButtonBlock({ block, navigation }: { block: Block; navigation?: PageButtonNavigation }) {
  const { fields } = block;
  const external = fields.target === 'url';
  const href = navigation?.editing ? undefined : external ? safeButtonUrl(fields.url) :
    validId(fields.pageId || '') ? navigation?.pageHref?.(fields.pageId) : undefined;
  const text = <>{fields.title?.trim() || 'Open page'} <ArrowRight size={15} aria-hidden="true"/></>;
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (external || !navigation?.openPage || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigation.openPage(fields.pageId);
  }
  return href ? <a className="cv-page-button" href={href} onClick={follow}>{text}</a>
    : <span className="cv-page-button" aria-disabled="true">{text}</span>;
}

export function PageButtonFields({ block, pages, change }: {
  block: Block; pages: readonly CourseNode[]; change: (block: Block) => void;
}) {
  const { fields } = block;
  const external = fields.target === 'url';
  const missing = fields.pageId && !pages.some(page => page.id === fields.pageId);
  function update(values: Record<string, string>) {
    change({ ...block, updatedAt: Date.now(), fields: { ...fields, ...values } });
  }
  return <>
    <label>Button label<input maxLength={100} value={fields.title ?? ''} onChange={event => update({ title: event.target.value })}/></label>
    <label>Link to<select value={external ? 'url' : 'page'} onChange={event => update({ target: event.target.value })}>
      <option value="page">Page in this course</option><option value="url">Website URL</option>
    </select></label>
    {external ? <label>Website URL<input type="url" value={fields.url ?? ''} onChange={event => update({ url: event.target.value })} placeholder="https://example.com"/></label>
      : <label>Destination page<select value={fields.pageId ?? ''} onChange={event => update({ pageId: event.target.value })}>
        <option value="">Choose a page</option>
        {missing && <option value={fields.pageId} disabled>Page unavailable</option>}
        {pages.map(page => <option key={page.id} value={page.id}>{page.title || 'Untitled page'}</option>)}
      </select></label>}
  </>;
}
