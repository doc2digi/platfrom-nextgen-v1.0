export type Actor={uid:string;role:string;orgId?:string};
export function canReview(a:Actor,scope:string,orgId:string|null){return scope==='platform'?a.role==='platform_admin':scope==='organization'&&a.role==='organization_admin'&&!!a.orgId&&a.orgId===orgId}
export function canUse(a:Actor,scope:string,orgId:string|null){return scope==='platform'||scope==='organization'&&!!a.orgId&&a.orgId===orgId}
