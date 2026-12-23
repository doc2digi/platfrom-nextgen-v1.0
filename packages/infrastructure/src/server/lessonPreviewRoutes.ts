import type { Express } from 'express';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { adminFirestore } from './firebaseRuntime';
import { libraryAccess } from './learnerLibraryRoutes';
import { parseYouTubeUrl } from '../../../domain/src/shared/helpers';

export function lessonPreview(record:any) {
  const project=record.projectSnapshot||{};
  const youtube=project.videoType==='youtube'||record.manifest?.media?.type==='youtube'?parseYouTubeUrl(project.videoUrl||record.manifest?.media?.url||''):null;
  const candidate=String(record.manifest?.media?.thumbnailUrl||project.thumbnailUrl||'').trim();
  const thumbnailUrl=/^https?:\/\//i.test(candidate)||/^\/(?!\/)/.test(candidate)?candidate:youtube?`https://i.ytimg.com/vi/${youtube}/hqdefault.jpg`:null;
  return {title:String(record.manifest?.project?.title||project.title||'Video lesson').slice(0,300),description:String(record.manifest?.project?.description||project.description||'').slice(0,1000),thumbnailUrl,durationSeconds:Math.max(0,Math.min(86400,Number(record.manifest?.media?.duration||project.duration)||0))};
}
export function registerLessonPreviewRoutes(app:Express) {
  app.get('/api/deployments/:deploymentId/preview',authenticateServerUser,async(req:AuthenticatedRequest,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    try{
      const id=String(req.params.deploymentId);
      if(!/^[A-Za-z0-9_-]{1,160}$/.test(id))return res.status(400).json({message:'Invalid lesson reference.'});
      if(req.query.sourceOrigin!==undefined&&req.query.sourceOrigin!=='https://vlearn.cogverseai.com')return res.status(400).json({message:'Unsupported lesson origin.'});
      const snapshot=await adminFirestore.collection('publishedVideoDeployments').doc(id).get();
      // The same Firebase project can resolve production links locally. Otherwise
      // proxy only the official VLearn origin; never arbitrary URLs.
      if(!snapshot.exists&&req.query.sourceOrigin!==undefined){
        const authorization=req.headers.authorization;
        if(!authorization?.startsWith('Bearer '))return res.status(401).json({message:'Sign in to load lesson details.'});
        const response=await fetch(`https://vlearn.cogverseai.com/api/deployments/${encodeURIComponent(id)}/preview`,{headers:{Authorization:authorization,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
        if(!response.ok)return res.status([401,403,404,410].includes(response.status)?response.status:503).json({message:'Lesson details are unavailable.'});
        const data=await response.json();
        // Whitelist again: never forward runtime content or an upstream payload.
        return res.json(lessonPreview({manifest:{project:{title:data.title},media:{duration:data.durationSeconds}},projectSnapshot:{description:data.description,thumbnailUrl:data.thumbnailUrl}}));
      }
      if(!snapshot.exists)return res.status(404).json({message:'Lesson details are unavailable.'});
      const record=snapshot.data()!;
      if(record.status!=='published')return res.status(410).json({message:'This lesson is no longer published.'});
      if(req.user!.role!=='platform_admin'&&req.user!.uid!==record.ownerUid&&!await libraryAccess(req.user!.uid,req.user!.email,id))return res.status(403).json({message:'Lesson details are unavailable for your account.'});
      return res.json(lessonPreview(record));
    }catch{return res.status(503).json({message:'Lesson details are temporarily unavailable.'});}
  });
}
