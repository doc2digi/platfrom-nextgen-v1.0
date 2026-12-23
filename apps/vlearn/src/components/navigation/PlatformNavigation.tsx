import {useEffect,useId,useState} from 'react';
import {ChevronDown} from 'lucide-react';
import type { AccountAccess } from '../../../../../packages/domain/src/auth/accountAccess';
import {getPlatformNavigationGroups,getWorkspaceNavigationItems,isWorkspaceNavigationItemActive,type WorkspaceNavigationItem} from './navigationItems';

export function PlatformNavigation({accountAccess,route,onNavigate,compact=false,onExpand}:{accountAccess:AccountAccess;route:string;onNavigate:(route:string)=>void;compact?:boolean;onExpand?:()=>void}) {
  const groups=getPlatformNavigationGroups(accountAccess);
  const activeGroup=groups.find(group=>group.items.some(item=>isWorkspaceNavigationItemActive(item,route)))?.id||null;
  const [openGroup,setOpenGroup]=useState<string|null>(activeGroup);
  const prefix=useId();
  useEffect(()=>setOpenGroup(activeGroup),[route,activeGroup]);
  const grouped=new Set(groups.flatMap(group=>group.items.map(item=>item.route)));
  const standalone=getWorkspaceNavigationItems(accountAccess).filter(item=>!grouped.has(item.route));
  const link=(item:WorkspaceNavigationItem,nested=false)=>{
    const Icon=item.icon,active=isWorkspaceNavigationItemActive(item,route);
    return <button key={item.route} type="button" title={compact?item.label:undefined} aria-label={compact?item.label:undefined} aria-current={active?'page':undefined} onClick={()=>onNavigate(item.route)}
      className={`flex min-h-11 w-full items-center rounded-lg text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-orange-500 ${compact?'justify-center px-2':nested?'gap-2.5 px-3':'gap-3 px-3'} ${active?'bg-emerald-50 font-semibold text-emerald-900':'text-neutral-700 hover:bg-neutral-100'}`}>
      <Icon size={nested?17:21} strokeWidth={1.75} className="shrink-0"/>{!compact&&<span className="min-w-0">{item.label}</span>}
    </button>;
  };
  return <div className="space-y-1">
    {standalone.map(item=>link(item))}
    <div className="my-2 border-t border-neutral-200"/>
    {groups.map(group=>{
      const expanded=!compact&&openGroup===group.id;
      const active=group.id===activeGroup;
      const Icon=group.icon;
      const id=`${prefix}-${group.id}`;
      return <div key={group.id}>
        <button type="button" aria-expanded={expanded} aria-controls={id} aria-label={compact?group.label:undefined} title={compact?group.label:undefined}
          onClick={()=>{if(compact){onExpand?.();setOpenGroup(group.id);}else setOpenGroup(expanded?null:group.id);}}
          className={`flex min-h-11 w-full items-center rounded-lg text-left text-sm focus-visible:outline-2 focus-visible:outline-orange-500 ${compact?'justify-center px-2':'gap-3 px-3'} ${active?'font-semibold text-emerald-900':'font-medium text-neutral-800'} hover:bg-neutral-100`}>
          <Icon size={21} strokeWidth={1.75} className="shrink-0"/>
          {!compact&&<><span className="min-w-0 flex-1">{group.label}</span><ChevronDown aria-hidden="true" size={15} className={`shrink-0 transition-transform ${expanded?'rotate-180':''}`}/></>}
        </button>
        <div id={id} hidden={!expanded} className="mb-2 ml-5 border-l border-neutral-200 pl-2">
          {group.items.map(item=>link(item,true))}
        </div>
      </div>;
    })}
  </div>;
}
