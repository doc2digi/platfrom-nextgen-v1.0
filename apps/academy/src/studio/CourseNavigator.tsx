import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Folder, FolderOpen, FileText, Plus, X, MoreVertical, Copy, Trash2, GripVertical, BookOpen } from 'lucide-react';
import { children, descendants, hierarchy, copyNodes, newNode, type Course, type CourseNode } from '../../../../packages/domain/src/course/courseModel';
import { usePlacement, type Placement } from './placement';

/** Course outline is deliberately independent of the page builder and persists through the existing course change callback. */
export function CourseNavigator({ course, selected, select, change, editable, issues }: {
  course: Course; selected: string; select: (id: string) => void; change: (course: Course) => void;
  editable: boolean; issues: Set<string>;
}) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [menu, setMenu] = useState<string | null>(null);
  const [minimized, setMinimized] = useState(false);
  useEffect(() => {
    const ancestors = new Set<string>();
    let parentId = course.nodes.find(node => node.id === selected)?.parentId;
    while (parentId && parentId !== course.id && !ancestors.has(parentId)) {
      ancestors.add(parentId);
      parentId = course.nodes.find(node => node.id === parentId)?.parentId;
    }
    setCollapsed(items => items.filter(item => !ancestors.has(item)));
  }, [selected, course.id]);
  function nextPosition(parentId: string) { return (children(course, parentId).at(-1)?.position ?? -1) + 1; }
  function add(parentId: string, depth: number) {
    if (!editable || depth < 0 || depth >= hierarchy.length) return;
    const node = newNode(hierarchy[depth], parentId, nextPosition(parentId));
    change({ ...course, nodes: [...course.nodes, node] });
    setCollapsed(items => items.filter(item => item !== parentId));
    setMinimized(false);
    setMenu(null);
    select(node.id);
  }
  function move(node: CourseNode, target: Placement) {
    const siblings = children(course, target.parentId).filter(item => item.id !== node.id);
    const index = target.beforeId ? siblings.findIndex(item => item.id === target.beforeId) : siblings.length;
    siblings.splice(index < 0 ? siblings.length : index, 0, node);
    const positions = new Map(siblings.map((item, position) => [item.id, position]));
    change({ ...course, nodes: course.nodes.map(item => {
      const position = positions.get(item.id);
      if (position === undefined || (item.position === position && item.parentId === target.parentId)) return item;
      return { ...item, parentId: target.parentId, position, updatedAt: Date.now() };
    }) });
    setCollapsed(items => items.filter(item => item !== target.parentId));
    select(node.id);
  }
  const placement = usePlacement(move, (node, target) => {
    if (!editable || node.id === target.beforeId) return false;
    const depth = hierarchy.indexOf(node.kind);
    return depth === 0 ? target.parentId === course.id
      : course.nodes.find(item => item.id === target.parentId)?.kind === hierarchy[depth - 1];
  });
  function duplicate(node: CourseNode) {
    const [root, ...rest] = copyNodes(descendants(course, node), course.id, course.id);
    change({ ...course, nodes: [...course.nodes, { ...root, title: root.title + ' (copy)', position: nextPosition(root.parentId) }, ...rest] });
    setMenu(null);
    select(root.id);
  }
  function remove(node: CourseNode) {
    if (!window.confirm('Delete “' + node.title + '” and everything inside it?')) return;
    const removed = new Set(descendants(course, node).map(item => item.id));
    change({ ...course, nodes: course.nodes.filter(item => !removed.has(item.id)) });
    setMenu(null);
    if (removed.has(selected)) select(node.parentId);
  }
  function branch(parentId: string, depth: number): React.ReactNode {
    const siblings = children(course, parentId);
    return <div className="cv-outline-branch" role="group">
      {siblings.map((node, index) => {
        const expanded = !collapsed.includes(node.id);
        const isPage = node.kind === 'page';
        const isActive = selected === node.id;
        const canExpand = !isPage;
        const isMenu = menu === node.id;
        return <div className="cv-outline-node" key={node.id}>
          {placement.slot({ parentId, beforeId: node.id }, 'Place before ' + node.title)}
          <div className={'cv-outline-line' + (isActive ? ' is-active' : '')} style={{ paddingLeft: `${Math.min(depth, 3) * 17 + 7}px` }}>
            {canExpand ? <button type="button" className="cv-outline-toggle" aria-label={(expanded ? 'Collapse ' : 'Expand ') + node.title}
              aria-expanded={expanded} onClick={() => setCollapsed(items => expanded ? [...items, node.id] : items.filter(item => item !== node.id))}>
              {expanded ? <ChevronDown size={15}/> : <ChevronRight size={15}/>}
            </button> : <span className="cv-outline-toggle cv-outline-toggle-empty"/>}
            {editable ? <button type="button" className="cv-outline-grip"
              aria-label={'Drag ' + (node.title || 'Untitled ' + node.kind)}
              title="Drag to move, or click to choose a destination" {...placement.source(node)}>
              <GripVertical size={16}/>
            </button> : isPage ? <FileText className="cv-outline-icon cv-outline-file" size={17}/>
              : expanded ? <FolderOpen className="cv-outline-icon" size={19}/> : <Folder className="cv-outline-icon" size={19}/>}
            <button type="button" className="cv-outline-name" aria-current={isActive ? 'page' : undefined} title={node.title}
              onClick={() => { select(node.id); setMenu(null); }}>
              {node.kind === 'page' ? `${index + 1}. ${node.title || 'Untitled page'}` : <><strong>{node.kind[0].toUpperCase() + node.kind.slice(1)} {index + 1}</strong><span>{node.title || 'Untitled'}</span></>}
              {issues.has(node.id) && <span className="cv-outline-issue" aria-label="Has review issues">!</span>}
            </button>
            {editable && <div className="cv-outline-row-actions">
              <button type="button" className="cv-outline-more" title={'Actions for ' + node.title} aria-label={'Actions for ' + node.title} aria-expanded={isMenu}
                onClick={() => setMenu(isMenu ? null : node.id)}><MoreVertical size={16}/></button>
              {isMenu && <div className="cv-outline-menu">
                <button type="button" onClick={() => duplicate(node)}><Copy size={14}/> Duplicate</button>
                <button type="button" className="cv-outline-danger" onClick={() => remove(node)}><Trash2 size={14}/> Delete</button>
                <button type="button" {...placement.source(node)}><GripVertical size={14}/> Move</button>
              </div>}
            </div>}
          </div>
          {canExpand && expanded && branch(node.id, depth + 1)}
          {canExpand && !expanded && placement.slot({ parentId: node.id }, 'Place inside ' + node.title)}
        </div>;
      })}
      {placement.slot({ parentId }, 'Place at end')}
      {editable && !placement.item && <button type="button" className={'cv-outline-add' + (depth === 0 ? ' cv-outline-add-module' : '')}
        style={depth === 0 ? undefined : { marginLeft: `${Math.min(depth, 3) * 17 + 26}px` }}
        onClick={() => add(parentId, depth)}><Plus size={17}/> Add {hierarchy[depth] === 'page' ? 'Page' : hierarchy[depth][0].toUpperCase() + hierarchy[depth].slice(1)}</button>}
    </div>;
  }
  return <div className={'cv-outline' + (minimized ? ' cv-outline-minimized' : '')}>
    <div className="cv-outline-heading"><h2>Course Outline</h2><div className="cv-outline-heading-actions">
      {editable && <button type="button" aria-label="Add module" title="Add module" onClick={() => add(course.id, 0)}><Plus size={19}/></button>}
      <button type="button" aria-label={minimized ? 'Expand course outline' : 'Collapse course outline'} title={minimized ? 'Expand outline' : 'Collapse outline'}
        onClick={() => setMinimized(v => !v)}>{minimized ? <ChevronDown size={18}/> : <X size={18}/>}</button>
    </div></div>
    {!minimized && <div className="cv-outline-body">
      <button type="button" className={'cv-outline-overview' + (selected === course.id ? ' is-active' : '')}
        onClick={() => select(course.id)}><BookOpen size={17}/> Course Overview</button>
      {placement.item && <div className="studio-placement-status" role="status">Moving {placement.item.title}<button onClick={placement.cancel}>Cancel</button></div>}
      {branch(course.id, 0)}
    </div>}
  </div>;
}
