import {fireEvent,render,screen} from '@testing-library/react';
import {expect,test,vi} from 'vitest';
import { buildAccountAccess, type AccountRole } from '../../../../../../packages/domain/src/auth/accountAccess';
import {PlatformNavigation} from '../PlatformNavigation';
import {getPlatformNavigationGroups,getWorkspaceNavigationItems} from '../navigationItems';

test.each<AccountRole>(['platform_admin','platform_support'])('%s groups every allowed link once without adding permissions',role=>{
  const account=buildAccountAccess({role});
  const groups=getPlatformNavigationGroups(account);
  const original=getWorkspaceNavigationItems(account).map(item=>item.route);
  const grouped=groups.flatMap(group=>group.items.map(item=>item.route));
  expect(new Set(grouped).size).toBe(grouped.length);
  expect([...grouped,'/admin/platform'].sort()).toEqual(original.sort());
  if(role==='platform_support')expect(groups.map(group=>group.id)).not.toContain('billing');
});

test('active group opens, sibling groups collapse, and navigation calls the existing destination',()=>{
  const navigate=vi.fn();
  render(<PlatformNavigation accountAccess={buildAccountAccess({role:'platform_admin'})} route="/app/projects" onNavigate={navigate}/>);
  expect(screen.getByRole('button',{name:'Content & lessons'})).toHaveAttribute('aria-expanded','true');
  expect(screen.getByRole('button',{name:'My lessons'})).toHaveAttribute('aria-current','page');
  expect(screen.queryByRole('button',{name:'Payment credentials'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Billing & payments'}));
  expect(screen.getByRole('button',{name:'Content & lessons'})).toHaveAttribute('aria-expanded','false');
  fireEvent.click(screen.getByRole('button',{name:'Payment credentials'}));
  expect(navigate).toHaveBeenCalledWith('/admin/platform/payments/settings');
});

test('route changes reopen the correct group and overview is not active on child pages',()=>{
  const account=buildAccountAccess({role:'platform_admin'});
  const {rerender}=render(<PlatformNavigation accountAccess={account} route="/admin/platform" onNavigate={()=>{}}/>);
  expect(screen.getByRole('button',{name:'Overview'})).toHaveAttribute('aria-current','page');
  rerender(<PlatformNavigation accountAccess={account} route="/admin/platform/users/example" onNavigate={()=>{}}/>);
  expect(screen.getByRole('button',{name:'People & organizations'})).toHaveAttribute('aria-expanded','true');
  expect(screen.getByRole('button',{name:'Users & invitations'})).toHaveAttribute('aria-current','page');
  expect(screen.getByRole('button',{name:'Overview'})).not.toHaveAttribute('aria-current');
});

test('compact group icons expand the sidebar and reveal their submenu',()=>{
  const account=buildAccountAccess({role:'platform_admin'}),expand=vi.fn();
  const {rerender}=render(<PlatformNavigation accountAccess={account} route="/admin/platform" compact onExpand={expand} onNavigate={()=>{}}/>);
  fireEvent.click(screen.getByRole('button',{name:'Content & lessons'}));
  expect(expand).toHaveBeenCalledOnce();
  rerender(<PlatformNavigation accountAccess={account} route="/admin/platform" onExpand={expand} onNavigate={()=>{}}/>);
  expect(screen.getByRole('button',{name:'Content & lessons'})).toHaveAttribute('aria-expanded','true');
});

test('support navigation omits restricted groups and destinations',()=>{
  render(<PlatformNavigation accountAccess={buildAccountAccess({role:'platform_support'})} route="/admin/platform/audit" onNavigate={()=>{}}/>);
  expect(screen.queryByRole('button',{name:'Billing & payments'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Learning labs'})).not.toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Audit Log'})).toHaveAttribute('aria-current','page');
});

test.each<AccountRole>(['platform_admin','platform_support','organization_admin','organization_creator','individual_creator'])('%s has no retired authoring destinations',role=>{
 const items=getWorkspaceNavigationItems(buildAccountAccess({role,orgId:role.startsWith('organization_')?'org':undefined}));
 expect(items.some(item=>/content-manager|content-v2|curriculum-settings/.test(item.route)||item.route==='/admin/platform/content')).toBe(false);
 expect(items.some(item=>item.route==='/app/projects')).toBe(role!=='platform_support');
});
