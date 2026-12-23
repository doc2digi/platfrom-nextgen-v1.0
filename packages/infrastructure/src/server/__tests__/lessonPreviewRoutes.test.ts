import { afterEach,beforeEach,expect,test,vi } from 'vitest';
const state=vi.hoisted(()=>({record:null as any,role:'individual_learner',uid:'learner',access:vi.fn(),fetch:vi.fn()}));
vi.mock('../firebaseRuntime',()=>({adminFirestore:{collection:()=>({doc:()=>({get:async()=>({exists:!!state.record,data:()=>state.record})})})}}));
vi.mock('../rbacMiddleware',()=>({authenticateServerUser:(req:any,_res:any,next:any)=>{req.user={uid:state.uid,role:state.role,email:'learner@example.com'};return next();}}));
vi.mock('../learnerLibraryRoutes',()=>({libraryAccess:state.access}));
import {registerLessonPreviewRoutes} from '../lessonPreviewRoutes';
const handlers:any[]=[];registerLessonPreviewRoutes({get:(_path:string,...fns:any[])=>handlers.push(...fns)} as any);
async function send(query:any={}){
  const req:any={params:{deploymentId:'dep_123'},query,headers:{authorization:'Bearer test-token'}};
  const res:any={code:200,setHeader:vi.fn(),status(n:number){this.code=n;return this;},json(data:any){this.body=data;return this;}};
  const next=async(i:number):Promise<any>=>i<handlers.length?handlers[i](req,res,()=>next(i+1)):undefined;
  await next(0);return res;
}
beforeEach(()=>{vi.clearAllMocks();state.role='individual_learner';state.uid='learner';state.access.mockResolvedValue(null);state.record={status:'published',ownerUid:'owner',manifest:{project:{title:'Equivalent fractions'},media:{duration:125}},projectSnapshot:{description:'Explore equal parts.',thumbnailUrl:'https://example.com/thumb.jpg',interactions:[{answer:'secret'}]},certificationAnswerKey:'secret'};vi.stubGlobal('fetch',state.fetch);});
afterEach(()=>vi.unstubAllGlobals());
test('private lessons require the existing library access policy',async()=>{expect((await send()).code).toBe(403);expect(state.access).toHaveBeenCalledWith('learner','learner@example.com','dep_123');});
test('authorized learners receive only whitelisted metadata without runtime or answers',async()=>{state.access.mockResolvedValue({deployment:state.record});const res=await send();expect(res.body).toEqual({title:'Equivalent fractions',description:'Explore equal parts.',thumbnailUrl:'https://example.com/thumb.jpg',durationSeconds:125});expect(res.setHeader).toHaveBeenCalledWith('Cache-Control','private, no-store');});
test.each(['platform_admin','owner'])('administrators and owners can preview published lessons (%s)',async value=>{if(value==='owner')state.uid='owner';else state.role=value;expect((await send()).code).toBe(200);expect(state.access).not.toHaveBeenCalled();});
test('archived or missing publications do not expose metadata',async()=>{state.record.status='archived';expect((await send()).code).toBe(410);state.record=null;expect((await send()).code).toBe(404);});
test('production links in the same project resolve locally',async()=>{state.role='platform_admin';expect((await send({sourceOrigin:'https://vlearn.cogverseai.com'})).code).toBe(200);expect(state.fetch).not.toHaveBeenCalled();});
test('only official-origin metadata may be proxied and upstream fields are filtered',async()=>{state.record=null;expect((await send({sourceOrigin:'https://evil.test'})).code).toBe(400);expect(state.fetch).not.toHaveBeenCalled();state.fetch.mockResolvedValue({ok:true,json:async()=>({title:'Remote lesson',description:'Remote description',durationSeconds:42,thumbnailUrl:'/images/thumb.png',answerKey:'private'})});const res=await send({sourceOrigin:'https://vlearn.cogverseai.com'});expect(state.fetch).toHaveBeenCalledWith('https://vlearn.cogverseai.com/api/deployments/dep_123/preview',expect.objectContaining({redirect:'error',headers:{Authorization:'Bearer test-token',Accept:'application/json'}}));expect(res.body).toEqual({title:'Remote lesson',description:'Remote description',durationSeconds:42,thumbnailUrl:'/images/thumb.png'});});
test('YouTube-backed VLearn lessons derive a thumbnail when none was published',async()=>{state.role='platform_admin';delete state.record.projectSnapshot.thumbnailUrl;state.record.projectSnapshot.videoType='youtube';state.record.projectSnapshot.videoUrl='https://www.youtube.com/watch?v=dQw4w9WgXcQ';expect((await send()).body.thumbnailUrl).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');});

test('uses the published manifest thumbnail and description when available',async()=>{
 state.role='platform_admin';state.record.manifest.media.thumbnailUrl='https://example.com/published.jpg';state.record.manifest.project.description='Published description';
 const res=await send();expect(res.body.thumbnailUrl).toBe('https://example.com/published.jpg');expect(res.body.description).toBe('Published description');
});
