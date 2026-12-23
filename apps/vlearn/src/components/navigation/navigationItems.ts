import type { LucideIcon } from 'lucide-react';
import { Activity, BarChart3, BookCopy, BookOpen, Building2, ClipboardCheck, ClipboardList, CreditCard, FileText, LayoutDashboard, ScrollText, Settings, ShieldCheck, Sparkles, Users } from 'lucide-react';
import type { AccountAccess } from '../../../../../packages/domain/src/auth/accountAccess';
import { isCreatorRole, isLearnerRole, isSupportRole } from '../../../../../packages/domain/src/auth/accountAccess';

export type WorkspaceNavigationItem = { label: string; route: string; icon: LucideIcon; matchPrefix?: string; activeRoutes?:string[] };
export type WorkspaceNavigationGroup = {id:string;label:string;icon:LucideIcon;items:WorkspaceNavigationItem[]};

export function isWorkspaceNavigationItemActive(item:WorkspaceNavigationItem,route:string):boolean {
  return route===item.route||!!item.activeRoutes?.some(alias=>route===alias||route.startsWith(`${alias}/`))||(!['/admin/platform','/app/account','/app/org/admin'].includes(item.route)&&route.startsWith(`${item.matchPrefix||item.route}/`));
}

/** Group the existing permission-filtered links, using the current destination for each feature. */
export function getPlatformNavigationGroups(accountAccess:AccountAccess):WorkspaceNavigationGroup[] {
  if(accountAccess.scope!=='platform')return [];
  const items=getWorkspaceNavigationItems(accountAccess);
  const specs:Array<{id:string;label:string;icon:LucideIcon;routes:string[]}>= [
    {id:'content',label:'Content & lessons',icon:BookOpen,routes:['/app/projects','/admin/platform/lessons','/admin/platform/demos','/admin/platform/templates']},
    {id:'people',label:'People & organizations',icon:Users,routes:['/admin/platform/users','/admin/platform/organizations']},
    {id:'billing',label:'Billing & payments',icon:CreditCard,routes:['/admin/platform/billing','/admin/platform/payments/settings','/admin/platform/payments/test']},
    {id:'reports',label:'Reports & assessments',icon:BarChart3,routes:['/admin/platform/activity','/admin/platform/analytics','/admin/platform/assessments']},
    {id:'support',label:'Support & audit',icon:ShieldCheck,routes:['/app/support','/admin/platform/audit']},
  ];
  return specs.map(spec=>({...spec,items:spec.routes.flatMap(route=>items.filter(item=>item.route===route))})).filter(group=>group.items.length>0);
}

function baseWorkspaceNavigationItems(accountAccess: AccountAccess): WorkspaceNavigationItem[] {
  const platform = accountAccess.scope === 'platform';
  const organization = accountAccess.scope === 'organization';
  const learner = isLearnerRole(accountAccess.role);
  const support = isSupportRole(accountAccess.role);
  const item = (label: string, route: string, icon: LucideIcon): WorkspaceNavigationItem => ({ label, route, icon, matchPrefix: route });

  if (platform) {
    const items = accountAccess.role === 'platform_support'
      ? [['Overview', '/admin/platform', LayoutDashboard], ['Users & invitations', '/admin/platform/users', Users], ['Organizations', '/admin/platform/organizations', Building2], ['Published Lessons', '/admin/platform/lessons', BookOpen], ['Learner Activity', '/admin/platform/activity', Activity], ['Audit Log', '/admin/platform/audit', ScrollText]]
      : [['Overview', '/admin/platform', LayoutDashboard], ['My lessons', '/app/projects', BookOpen], ['Users & invitations', '/admin/platform/users', Users], ['Organizations', '/admin/platform/organizations', Building2], ['Billing & Entitlements', '/admin/platform/billing', CreditCard], ['Payment credentials', '/admin/platform/payments/settings', Settings], ['Test payment', '/admin/platform/payments/test', CreditCard], ['Published Lessons', '/admin/platform/lessons', BookOpen], ['Demo Lessons', '/admin/platform/demos', Sparkles], ['Example lessons', '/admin/platform/templates', BookCopy], ['Learner Activity', '/admin/platform/activity', Activity], ['Analytics', '/admin/platform/analytics', BarChart3], ['Assessments', '/admin/platform/assessments', ClipboardCheck], ['Audit Log', '/admin/platform/audit', ScrollText]];
    items.push(['Support inbox', '/app/support', ShieldCheck]);
    return items.map(([label, route, icon]) => item(label as string, route as string, icon as LucideIcon));
  }
  if (organization) {
    if (learner) return [item('My video lessons', '/app/org/learn', BookOpen), item('Video lesson library', '/app/org/lesson-library', BookCopy), item('My learning activity', '/app/org/learning-activity', Activity), item('Video Lesson Mastery', '/app/mastery', Activity)];
    if (support) return [item('Support home', '/app/org/support', ShieldCheck), item('Analytics', '/app/analytics', BarChart3)];
    if (isCreatorRole(accountAccess.role)) return [item('Overview', '/app/org/home', LayoutDashboard), item('Lessons', '/app/projects', BookOpen), item('Published Lessons', '/app/org/published-lessons', BookOpen), item('My learning', '/app/org/learn', BookCopy), item('My learning activity', '/app/org/learning-activity', Activity), item('Video Lesson Mastery', '/app/mastery', Activity), item('Help & Support', '/app/org/support', ShieldCheck), item('Learners', '/app/org/admin/learners', Users), item('Assessments', '/app/org/assessments', ClipboardCheck), item('Analytics', '/app/analytics', BarChart3)];
    return [['Overview', '/app/org/admin', LayoutDashboard], ['Users & Invitations', '/app/org/admin/users', Users], ['Lessons', '/app/projects', BookOpen], ['Published Lessons', '/app/org/published-lessons', BookOpen], ['Learners', '/app/org/admin/learners', ClipboardList], ['Subscription & Credits', '/app/account/billing', CreditCard], ['Assessments', '/app/org/assessments', ClipboardCheck], ['Analytics', '/app/analytics', BarChart3], ['Help & Support', '/app/org/support', ShieldCheck], ['Settings', '/app/account', Settings]].map(([label, route, icon]) => item(label as string, route as string, icon as LucideIcon));
  }
  if (learner) return [item('My video lessons', '/app/learn', BookOpen), item('Video lesson library', '/app/lesson-library', BookCopy), item('My learning activity', '/app/learning-activity', Activity), item('Video Lesson Mastery', '/app/mastery', Activity)];
  return [['Overview', '/app/home', LayoutDashboard], ['Lesson projects', '/app/projects', FileText], ...(isCreatorRole(accountAccess.role) ? [['Published Lessons', '/app/published-lessons', BookOpen]] : []), ...(isCreatorRole(accountAccess.role) ? [['My learning', '/app/learn', BookCopy], ['My learning activity', '/app/learning-activity', Activity], ['Video Lesson Mastery', '/app/mastery', Activity]] : []), ...(isCreatorRole(accountAccess.role) && accountAccess.permissions.canInviteLearners ? [['Learners', '/app/org/admin/learners', Users]] : []), ...(isCreatorRole(accountAccess.role) ? [['Assessments', '/app/assessments', ClipboardCheck]] : []), ...(isCreatorRole(accountAccess.role) ? [['Set up a team', '/app/org/onboard', Building2]] : []), ['Analytics', '/app/analytics', BarChart3], ['Subscription & Credits', '/app/account/billing', CreditCard], ['Help & Support', '/app/support', ShieldCheck], ['Profile & settings', '/app/account', Settings]].map(([label, route, icon]) => item(label as string, route as string, icon as LucideIcon));
}

export function getWorkspaceNavigationItems(accountAccess:AccountAccess):WorkspaceNavigationItem[]{
  const items = baseWorkspaceNavigationItems(accountAccess);
  const creator = isCreatorRole(accountAccess.role);
  if (!creator) return items;

  const hiddenCreatorRoutes = [
    '/app/account', '/app/account/billing', '/app/support', '/app/org/support',
  ];
  return items.filter(item => !hiddenCreatorRoutes.includes(item.route));
}

export function getWorkspaceNavigationSection(item: WorkspaceNavigationItem): string | undefined {
  if (/\/(learn|lesson-library|learning-activity)$/.test(item.route) || item.route === '/app/mastery') return 'Library & activity';
  return undefined;
}

export function getGroupedWorkspaceNavigationItems(accountAccess: AccountAccess): WorkspaceNavigationItem[] {
  const items = getWorkspaceNavigationItems(accountAccess);
  if (accountAccess.scope === 'platform') return items;
  const library = items.filter(item => getWorkspaceNavigationSection(item) === 'Library & activity');
  const remaining = items.filter(item => !getWorkspaceNavigationSection(item));
  const primary = remaining.splice(0, Math.min(3, remaining.length));
  return [...primary, ...library, ...remaining];
}
