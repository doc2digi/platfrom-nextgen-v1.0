import {beforeEach,expect,test,vi} from 'vitest';
const state=vi.hoisted(()=>({records:new Map<string,any>(),rate:vi.fn(),authenticate:vi.fn()}));
vi.mock('../firebaseRuntime',()=>{
  const snapshot=(path:string)=>({id:path.split('/').at(-1),exists:state.records.has(path),data:()=>state.records.get(path)});
  const collection=(path:string,filters:Array<[string,any]>=[]):any=>({
    doc:(id:string)=>({get:async()=>snapshot(`${path}/${id}`),set:async(data:any)=>{state.records.set(`${path}/${id}`,data);}}),
    where:(field:string,_op:string,value:any)=>collection(path,[...filters,[field,value]]),
    limit:()=>collection(path,filters),
    get:async()=>({docs:[...state.records].filter(([key,value])=>key.startsWith(`${path}/`)&&filters.every(([field,expected])=>value[field]===expected)).map(([key])=>snapshot(key))}),
  });
  return {adminFirestore:{collection}};
});
vi.mock('../aiSharedStore',()=>({consumeSharedRateLimit:state.rate}));
vi.mock('../auth',()=>({requireAuthenticatedUid:state.authenticate,requireAuthenticatedUser:vi.fn(),isAuthTokenError:()=>false,authErrorStatus:()=>401}));
vi.mock('../aiAppCheck',()=>({verifyAIAppCheck:vi.fn()}));
vi.mock('../publishedDeployment',()=>({publicDeployment:(record:any)=>({id:record.id})}));
vi.mock('../creatorPublishedLessonRoutes',()=>({registerCreatorPublishedLessonRoutes:vi.fn()}));
vi.mock('../entitlements',()=>({countLearnerStart:vi.fn(),entitlementError:()=>false,publishWithEntitlement:vi.fn(),workspaceForCreator:vi.fn()}));
import {registerDeploymentRoutes} from '../deploymentRoutes';
import {registerVideoProxyRoutes} from '../videoProxyRoutes';

const routes=new Map<string,any>();
const app:any={get:(path:string,fn:any)=>routes.set(path,fn),post:(path:string,fn:any)=>routes.set(path,fn)};
registerDeploymentRoutes(app);registerVideoProxyRoutes(app);
function response(){return {status:vi.fn().mockReturnThis(),json:vi.fn().mockReturnThis(),setHeader:vi.fn()};}
beforeEach(()=>{
  state.records.clear();vi.clearAllMocks();
  state.rate.mockRejectedValue(new Error('Playback must not consult request quotas'));
  state.authenticate.mockResolvedValue('same-viewer');
  state.records.set('publishedVideoDeployments/lesson',{id:'lesson',ownerUid:'platform',status:'published',manifest:{interactions:[]}});
  state.records.set('users/platform',{accountRole:'platform_admin'});
  state.records.set('platformDemoLessons/demo',{deploymentId:'lesson',status:'published'});
});

test('the same browser can open demos beyond former start and active-session limits',async()=>{
  for(let i=0;i<40;i++){
    const res=response();
    await routes.get('/api/demo-deployments/:deploymentId/session')({params:{deploymentId:'lesson'},headers:{cookie:`vlearn_demo_client=${'a'.repeat(32)}`},socket:{remoteAddress:'same-network'},body:{}},res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json.mock.calls[0][0].sessionId).toMatch(/^demo_/);
  }
  expect([...state.records.keys()].filter(key=>key.startsWith('platformDemoSessions/'))).toHaveLength(40);
  expect(state.rate).not.toHaveBeenCalled();
});

test('proxy requests keep validating targets above the former per-viewer request cap',async()=>{
  state.records.set('platformSettings/videoProxy',{allowedHosts:['media.example.com']});
  for(let i=0;i<40;i++){
    const res=response();
    await routes.get('/api/video-proxy')({query:{url:'https://unapproved.example.com/video.mp4'},headers:{}},res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({error:'VIDEO_PROXY_HOST_FORBIDDEN'});
  }
  expect(state.authenticate).toHaveBeenCalledTimes(40);
});
