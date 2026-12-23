import { cohortTeamFields, matchesActiveCohort } from '../src/cohortTeams';
import { randomUUID } from 'node:crypto';
import { portfolioFields } from '../src/portfolioPolicy';
import { updateFields } from '../src/cohortUpdates';
import { matchesReview, snapshotAttempt } from '../src/submissionAttempts';
import { calendarDate, sprintWeek, weeklyGoals } from '../src/sprints';
import {cert,getApps,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import config from '../../../firebase-applet-config.json';
import {trainingRole,profileFields,choice,id,integer,link,open,program,stages,text} from '../src/policy';
const collections={users:'trainingUsers',programs:'trainingPrograms',applications:'trainingApplications',cohorts:'trainingCohorts',enrollments:'trainingEnrollments',tasks:'trainingTasks',submissions:'trainingSubmissions',audit:'trainingAudit',portfolioDrafts:'trainingPortfolioDrafts',publicPortfolios:'trainingPublicPortfolios'};
class HttpError extends Error{constructor(public status:number,message:string){super(message)}}
const fail=(status:number,message:string):never=>{throw new HttpError(status,message)};
export default async function handler(req:Request){
 const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 try{
 const credential=JSON.parse(process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON||'{}');
 if(credential.project_id!==config.projectId)fail(503,'Invalid configuration');
 const app=getApps().find(a=>a.name==='training')??initializeApp({credential:cert(credential),projectId:config.projectId},'training');
 if(app.options.credential&&app.options.projectId!==config.projectId)fail(503,'Invalid configuration');
 const databaseId=process.env.TRAINING_FIRESTORE_DATABASE_ID||'training';
 if(databaseId!=='training')fail(503,'Training database configuration invalid');
 const db=getFirestore(app,databaseId);
 const col=(k:keyof typeof collections)=>db.collection(collections[k]);
 const rows=async(q:FirebaseFirestore.Query):Promise<(FirebaseFirestore.DocumentData & {id:string})[]>=> (await q.limit(500).get()).docs.map(d=>({...d.data(),id:d.id}));
 if(req.method==='GET'&&new URL(req.url).searchParams.has('portfolio')){
   const slug=new URL(req.url).searchParams.get('portfolio');
   if(!slug||!/^[-a-f0-9]{36}$/.test(slug))return reply({message:'Portfolio unavailable'},404);
   const snapshot=await col('publicPortfolios').doc(slug).get();
   if(!snapshot.exists)return reply({message:'Portfolio unavailable'},404);
   return reply({portfolio:snapshot.data()});
 }
 if(req.method==='GET')return reply({programs:(await rows(col('programs').where('status','==','published'))).filter(p=>open(p))});
 if(req.method!=='POST')return reply({message:'Method not allowed'},405);
 const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];if(!token)return reply({message:'Sign in required'},401);
 const u=await getAuth(app).verifyIdToken(token,true).catch(()=>null);if(!u||!u.email_verified)return reply({message:'Verified Industry Lab account required'},401);
 const userRef=col('users').doc(u.uid);
 const profile=await db.runTransaction(async tx=>{const snap=await tx.get(userRef);if(snap.exists)return snap.data()!;const data={uid:u.uid,email:u.email||'',name:u.name||'',audience:'student',background:'',portfolio:'',role:'participant',accessStatus:'active',createdAt:Date.now()};tx.create(userRef,data);return data;});
 if(profile.accessStatus!=='active')fail(403,'Training account suspended');
 const isAdmin=trainingRole(u.uid,profile.role,process.env.TRAINING_ADMIN_UIDS||'')==='admin';
 const raw=await req.text();if(raw.length>40000)fail(413,'Request too large');const b=JSON.parse(raw);const action=b.action;
 const audit=(action:string,target:string)=>col('audit').add({action,target,actor:u.uid,at:Date.now()});
 if(action==='me')return reply({admin:isAdmin,uid:u.uid,email:u.email,profile:{...profile,email:u.email}});
 if(action==='saveProfile'){await userRef.update({...profileFields(b),email:u.email||'',updatedAt:Date.now()});return reply({ok:true});}

 if(action==='portfolio'){
   const record=(await col('portfolioDrafts').doc(u.uid).get()).data();
   return reply({draft:record?.draft??null,slug:record?.slug??null,publishedAt:record?.publishedAt??null});
 }
 if(['savePortfolio','publishPortfolio','unpublishPortfolio'].includes(action)){
   const ref=col('portfolioDrafts').doc(u.uid);
   const publish=action==='publishPortfolio';
   const unpublish=action==='unpublishPortfolio';
   if(publish&&b.confirmPublic!==true)fail(400,'Confirm that these materials can be shared publicly');
   const draft=unpublish?null:portfolioFields(b,publish);
   const result=await db.runTransaction(async tx=>{
     const record=(await tx.get(ref)).data();
     if(unpublish&&!record)return {slug:null,publishedAt:null};
     const slug=record?.slug??randomUUID();
     const publishedAt=publish?Date.now():unpublish?null:record?.publishedAt??null;
     if(publish)tx.set(col('publicPortfolios').doc(slug),{...draft,publishedAt});
     if(unpublish)tx.delete(col('publicPortfolios').doc(slug));
     tx.set(ref,{slug,publishedAt,...(draft?{draft}:{}),updatedAt:Date.now()},{merge:true});
     return {slug,publishedAt};
   });
   return reply(result);
 }
 if(action==='apply'){
 const pid=id(b.programId), ref=col('applications').doc(`${pid}_${u.uid}`);
 const data={programId:pid,uid:u.uid,email:u.email||'',name:text(b.name,150),background:text(b.background,500),motivation:text(b.motivation,3000),portfolio:link(b.portfolio||''),status:'submitted',createdAt:Date.now()};
 await db.runTransaction(async tx=>{const [p,a]=await Promise.all([tx.get(col('programs').doc(pid)),tx.get(ref)]);if(!open(p.data()))fail(409,'Applications are closed');if(a.exists)fail(409,'Already applied');tx.create(ref,data);});return reply({ok:true});}
 if(action==='workspace'){
 const applications=await rows(col('applications').where('uid','==',u.uid));const enrollments=await rows(col('enrollments').where('uid','==',u.uid));const work=[];
 for(const e of enrollments){
   if(e.status!=='active')continue;
   const cohort=col('cohorts').doc(e.cohortId);
   const c=await cohort.get();
   if(!c.exists)continue;
   const [tasks,submissions,updates,assignedTeam]=await Promise.all([
     rows(col('tasks').where('cohortId','==',c.id)),
     rows(col('submissions').where('enrollmentId','==',e.id)),
     rows(cohort.collection('updates').where('archived','==',false)),
     e.teamId?cohort.collection('teams').doc(e.teamId).get():null,
   ]);
   const cohortData=c.data()!;
   work.push({enrollment:e,cohort:{...cohortData,id:c.id,...(cohortData.teamManagementEnabled?{repo:''}:{})},tasks,submissions,updates,team:assignedTeam?.exists?{...assignedTeam.data(),id:assignedTeam.id}:null});
 }
 const programRefs=[...new Set(applications.map(application=>String(application.programId||'')))].filter(value=>/^[\w-]+$/.test(value)).map(value=>col('programs').doc(value));
 const programDocs=programRefs.length?await db.getAll(...programRefs):[];
 const titles=new Map(programDocs.map(program=>[program.id,program.get('title')]));
 return reply({applications:applications.map(application=>({...application,programTitle:titles.get(String(application.programId))||null})),work,profile:{...profile,email:u.email}});}
 if(action==='submissionHistory'){
   const ref=col('submissions').doc(id(b.id));
   const submission=await ref.get();
   if(!submission.exists)fail(404,'Submission not found');
   if(!isAdmin){
     if(submission.get('uid')!==u.uid)fail(403,'Submission unavailable');
     const enrollment=await col('enrollments').doc(submission.get('enrollmentId')).get();
     if(enrollment.get('uid')!==u.uid||enrollment.get('status')!=='active')fail(403,'Submission unavailable');
   }
   const before=b.before==null?null:integer(b.before,1,Number.MAX_SAFE_INTEGER);
   const query=ref.collection('attempts').orderBy('attempt','desc');
   const page=await (before===null?query:query.startAfter(before)).limit(21).get();
   const attempts=page.docs.slice(0,20).map(doc=>snapshotAttempt(doc.data()));
   return reply({attempts,nextBefore:page.size>20?attempts.at(-1)?.attempt:null});
 }
 if(action==='submit'){
   const eid=id(b.enrollmentId),tid=id(b.taskId);
   const ref=col('submissions').doc(`${eid}_${tid}`);
   const evidence=link(b.evidence),notes=text(b.notes,3000);
   if(!evidence)fail(400,'Evidence link required');
   await db.runTransaction(async tx=>{
     const [enrollment,task,previous]=await Promise.all([
       tx.get(col('enrollments').doc(eid)),tx.get(col('tasks').doc(tid)),tx.get(ref),
     ]);
     if(enrollment.get('uid')!==u.uid||enrollment.get('status')!=='active'||!task.exists||task.get('cohortId')!==enrollment.get('cohortId'))fail(403,'Task unavailable');
     if(previous.get('status')==='approved')fail(409,'Approved submission is locked');
     const prior=previous.exists?snapshotAttempt(previous.data()!):null;
     if(prior)tx.create(ref.collection('attempts').doc(String(prior.attempt)),prior);
     tx.set(ref,{uid:u.uid,enrollmentId:eid,taskId:tid,attempt:(prior?.attempt??0)+1,evidence,notes,status:'submitted',feedback:'',score:null,updatedAt:Date.now()});
   });
   return reply({ok:true});
 }
 if(!isAdmin)fail(403,'Administrator access required');
 if(action==='setUserAccess'){const uid=id(b.uid);if(uid===u.uid)fail(400,'Cannot change your own access');const ref=col('users').doc(uid);const status=choice(b.status,['active','suspended']);await db.runTransaction(async tx=>{const target=await tx.get(ref);if(!target.exists)fail(404,'Training user not found');if(trainingRole(uid,target.get('role'),process.env.TRAINING_ADMIN_UIDS||'')==='admin')fail(403,'Administrator access is managed offline');tx.update(ref,{accessStatus:status,updatedAt:Date.now()});tx.create(col('audit').doc(),{action,target:uid,actor:u.uid,at:Date.now()});});return reply({ok:true});}
 if(action==='adminList'){const result=await Promise.all((['users','programs','applications','cohorts','enrollments','tasks','submissions'] as const).map(async k=>[k,await rows(col(k))]));return reply(Object.fromEntries(result));}
 if(action==='saveProgram'){const data=program(b);const ref=b.id?col('programs').doc(id(b.id)):col('programs').doc();await db.runTransaction(async tx=>{const old=await tx.get(ref);if(old.exists){const enrolled=await tx.get(col('enrollments').where('programId','==',ref.id));if(enrolled.size>data.seats)fail(409,'Seats below current enrollment');if(enrolled.size&&(old.get('fee')!==data.fee||old.get('kind')!==data.kind))fail(409,'Cannot change fee or type after enrollment');}tx.set(ref,{...data,updatedAt:Date.now()},{merge:true});});await audit(action,ref.id);return reply({id:ref.id});}
 if(action==='reviewApplication'){const ref=col('applications').doc(id(b.id));await db.runTransaction(async tx=>{const a=await tx.get(ref);if(!a.exists||a.get('status')==='enrolled')fail(409,'Application cannot be changed');tx.update(ref,{status:choice(b.status,['shortlisted','accepted','rejected']),updatedAt:Date.now()});});await audit(action,ref.id);return reply({ok:true});}
 if(action==='cohortUpdates'||action==='saveCohortUpdate'){
   const cohort=col('cohorts').doc(id(b.cohortId));
   if(!(await cohort.get()).exists)fail(404,'Cohort not found');
   const updates=cohort.collection('updates');
   if(action==='cohortUpdates'){
     const latest=await updates.orderBy('publishedAt','desc').limit(100).get();
     return reply({updates:latest.docs.map(doc=>({...doc.data(),id:doc.id}))});
   }
   const fields=updateFields(b);
   const ref=b.id?updates.doc(id(b.id)):updates.doc();
   await db.runTransaction(async tx=>{
     if(b.id){
       if(!(await tx.get(ref)).exists)fail(404,'Update not found');
       tx.update(ref,{...fields,updatedAt:Date.now()});
     }else{
       tx.create(ref,{...fields,publishedAt:Date.now()});
     }
     tx.create(col('audit').doc(),{action,target:ref.id,cohortId:cohort.id,actor:u.uid,at:Date.now()});
   });
   return reply({id:ref.id});
 }
 if(['cohortTeams','saveCohortTeam','assignCohortTeam'].includes(action)){
   const cohortId=id(b.cohortId);
   const cohort=col('cohorts').doc(cohortId);
   const teams=cohort.collection('teams');
   if(action==='cohortTeams'){
     if(!(await cohort.get()).exists)fail(404,'Cohort not found');
     const [teamList,enrolled]=await Promise.all([
       rows(teams.orderBy('name')),
       rows(col('enrollments').where('cohortId','==',cohortId)),
     ]);
     const active=enrolled.filter(record=>matchesActiveCohort({cohortId:record.cohortId,status:record.status},cohortId));
     const applications=active.length?await db.getAll(...active.map(record=>col('applications').doc(record.id))):[];
     const names=new Map(applications.map(doc=>[doc.id,doc.data()]));
     return reply({teams:teamList,members:active.map(record=>({
       id:record.id,name:names.get(record.id)?.name??'',email:names.get(record.id)?.email??'',
       role:record.role??'',teamId:record.teamId??null,legacyTeam:record.team??'',
     }))});
   }
   if(action==='saveCohortTeam'){
     const fields=cohortTeamFields(b);
     const ref=b.id?teams.doc(id(b.id)):teams.doc();
     await db.runTransaction(async tx=>{
       const [parent,existing]=await Promise.all([tx.get(cohort),tx.get(ref)]);
       if(!parent.exists)fail(404,'Cohort not found');
       if(b.id&&!existing.exists)fail(404,'Team not found');
       if(b.id)tx.update(ref,fields);
       else tx.create(ref,{...fields,createdAt:Date.now()});
       tx.update(cohort,{teamManagementEnabled:true});
       tx.create(col('audit').doc(),{action,target:ref.id,cohortId,actor:u.uid,at:Date.now()});
     });
     return reply({id:ref.id});
   }
   const enrollment=col('enrollments').doc(id(b.enrollmentId));
   const teamId=b.teamId===null?null:id(b.teamId);
   const expected=b.expectedTeamId===null?null:id(b.expectedTeamId);
   await db.runTransaction(async tx=>{
     const [parent,member,team]=await Promise.all([
       tx.get(cohort),tx.get(enrollment),teamId?tx.get(teams.doc(teamId)):null,
     ]);
     if(!parent.exists||!matchesActiveCohort(member.data(),cohortId))fail(404,'Active cohort member not found');
     if(teamId&&!team?.exists)fail(404,'Team not found in this cohort');
     if((member.get('teamId')??null)!==expected)fail(409,'This assignment changed. Refresh the team roster and try again.');
     tx.update(enrollment,{teamId,team:'',teamUpdatedAt:Date.now()});
     tx.create(col('audit').doc(),{action,target:enrollment.id,cohortId,teamId,actor:u.uid,at:Date.now()});
   });
   return reply({ok:true});
 }
 if(action==='saveCohort'){
   const fields={title:text(b.title,150),product:text(b.product,150),brief:text(b.brief,6000),repo:link(b.repo||''),resources:link(b.resources||''),mentor:text(b.mentor,150),schedule:text(b.schedule,1000), ...(b.sprintStart!==undefined?{sprintStart:calendarDate(b.sprintStart)}:{}), ...(b.sprintGoals!==undefined?{sprintGoals:weeklyGoals(b.sprintGoals)}:{})};
   const ref=b.id?col('cohorts').doc(id(b.id)):col('cohorts').doc();
   if(b.id) {
     if(!(await ref.get()).exists)fail(404,'Cohort not found');
     await ref.update({...fields,updatedAt:Date.now()});
   } else {
     const programId=id(b.programId);
     if(!(await col('programs').doc(programId).get()).exists)fail(400,'Program not found');
     await ref.create({...fields,programId,createdAt:Date.now()});
   }
   await audit(action,ref.id);return reply({id:ref.id});
 }
 if(action==='enroll'){const aid=id(b.applicationId),cid=id(b.cohortId),team=text(b.team??'',100,false),role=text(b.role,100);const ar=col('applications').doc(aid),cr=col('cohorts').doc(cid),er=col('enrollments').doc(aid);await db.runTransaction(async tx=>{const [a,c,e]=await Promise.all([tx.get(ar),tx.get(cr),tx.get(er)]);if(a.get('status')!=='accepted'||!c.exists||a.get('programId')!==c.get('programId')||e.exists)fail(409,'Invalid enrollment');const pr=col('programs').doc(a.get('programId'));const p=await tx.get(pr);if(!p.exists)fail(409,'Program missing');const count=await tx.get(col('enrollments').where('programId','==',p.id));if(count.size>=p.get('seats'))fail(409,'Program capacity reached');if(p.get('fee')>0&&b.paymentConfirmed!==true)fail(400,'Confirm payment or scholarship offline');tx.create(er,{uid:a.get('uid'),programId:p.id,cohortId:cid,team,role,status:'active',createdAt:Date.now()});tx.update(ar,{status:'enrolled'});tx.update(pr,{enrollmentVersion:Date.now()});});await audit(action,aid);return reply({ok:true});}
 if(action==='createTask'){
   const fields={title:text(b.title,150),description:text(b.description,5000),stage:choice(b.stage,stages),resource:link(b.resource||''), ...(b.sprintWeek!==undefined?{sprintWeek:sprintWeek(b.sprintWeek)}:{}), ...(b.dueDate!==undefined?{dueDate:calendarDate(b.dueDate)}:{})};
   const ref=b.id?col('tasks').doc(id(b.id)):col('tasks').doc();
   if(b.id) {
     if(!(await ref.get()).exists)fail(404,'Task not found');
     await ref.update({...fields,updatedAt:Date.now()});
   } else {
     const cohortId=id(b.cohortId);
     if(!(await col('cohorts').doc(cohortId).get()).exists)fail(400,'Cohort not found');
     await ref.create({...fields,cohortId,createdAt:Date.now()});
   }
   await audit(action,ref.id);return reply({id:ref.id});
 }
 if(action==='reviewSubmission'){
   const ref=col('submissions').doc(id(b.id));
   const review={status:choice(b.status,['approved','revision']),feedback:text(b.feedback,3000),score:integer(b.score,0,100)};
   await db.runTransaction(async tx=>{
     const submission=await tx.get(ref);
     if(!submission.exists)fail(404,'Submission not found');
     if(!matchesReview(submission.data()!,b.expectedAttempt,b.expectedReviewedAt)){
       fail(409,'This submission changed. Refresh the review queue before saving.');
     }
     tx.update(ref,{...review,reviewedAt:Math.max(Date.now(),(submission.get('reviewedAt')??0)+1)});
   });
   await audit(action,ref.id);
   return reply({ok:true});
 }
 return reply({message:'Unknown action'},400);
 }catch(e){if(e instanceof HttpError)return reply({message:e.message},e.status);if(e instanceof SyntaxError||e instanceof TypeError||e instanceof Error&&/^(Invalid|HTTPS|Internships)/.test(e.message))return reply({message:'Invalid request or field values'},400);console.error('Training API failure',e instanceof Error?e.name:'unknown');return reply({message:'Service temporarily unavailable'},503);}
}
