import { CohortTeamManager } from './CohortTeamManager';
import { PortfolioEditor, PublicPortfolio } from './EngineeringPortfolio';
import { CohortUpdateManager } from './CohortUpdatePanels';
import { SubmissionHistory } from './SubmissionHistory';
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {getAuth,onAuthStateChanged,isSignInWithEmailLink,signOut,type User} from 'firebase/auth';
import {firebaseApp} from '@cogverse/firebase';
import {TrainingAuth} from './TrainingAuth';
import {stages} from './policy';
import { ProgramCatalog, ProgramTextField, type Program } from './ProgramCatalog';
import { ProjectBoard, statusLabel } from './EngineeringWorkspace';
import './style.css';
const auth=getAuth(firebaseApp), endpoint='/api/training';
async function api(action?:string,data:any={}){const r=await fetch(endpoint,action?{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${await auth.currentUser?.getIdToken()}`},body:JSON.stringify({...data,action})}:undefined);const v = await r.json().catch(() => null);
  if (!v || typeof v !== 'object') throw new Error('The training API did not return valid data. Please try again.');
  if (!r.ok) throw new Error(v.message || 'Training request failed');
  return v;}
const loadAttempts=(id:string,before:number|null)=>api('submissionHistory',{id,before});
const money=(n:number)=>n?'₹'+n.toLocaleString('en-IN'):'Fee-free';
const products=[['01','Academy','Adaptive learning and AI tutoring','https://academy.cogverseai.com'],['02','VLearn','Interactive video and assessment intelligence','https://vlearn.cogverseai.com'],['03','Python Lab','Code execution, feedback and debugging','https://academy.cogverseai.com'],['04','Authoring Studio','AI-assisted learning content and activities','https://academy.cogverseai.com']];
const blank={title:'',audience:'student',kind:'training',fee:4999,seats:20,weeks:8,deadline:'',description:'',outcomes:'',weeklyRoadmap:'',sampleChallenge:'',status:'draft'};
function Field({name,label,type='text',options,value,required=true}:{name:string,label:string,type?:string,options?:[string,string][],value?:any,required?:boolean}){return <label>{label}{options?<select name={name} defaultValue={value} required={required}>{options.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>:type==='textarea'?<textarea name={name} defaultValue={value} required={required}/>:<input name={name} type={type} defaultValue={value} required={required}/>}</label>}
const opts=(arr:any[],label='title')=>arr.map(x=>[x.id,x[label]] as [string,string]);
function Form({children,action,extra={},done,label='Save'}:any){const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);return <form onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');setSaved(false);try{const data:any=Object.fromEntries(new FormData(e.currentTarget));for(const k of ['fee','seats','weeks','score'])if(k in data)data[k]=Number(data[k]);if('paymentConfirmed'in data)data.paymentConfirmed=data.paymentConfirmed==='yes';if(action==='saveCohortUpdate')data.archived=data.archived==='true';await api(action,{...extra,...data});await done();setSaved(true);}catch(e){setError(String((e as Error).message));}finally{setBusy(false)}}}>{children}{saved&&<p className="save-status" role="status">Saved.</p>}{error&&<p role="alert" className="error">{error}</p>}<button disabled={busy}>{busy?'Saving…':label}</button></form>}
function App(){const [showLogin,setShowLogin]=useState(()=>isSignInWithEmailLink(auth,location.href)),[user,setUser]=useState<User|null>(null),[ready,setReady]=useState(false),[me,setMe]=useState<any>(null),[error,setError]=useState(''),[programs,setPrograms]=useState<Program[]>([]),[programStatus,setProgramStatus]=useState<'loading'|'ready'|'error'>('loading'),[selected,setSelected]=useState<Program|null>(null),[page,setPage]=useState(location.pathname.startsWith('/admin')?'admin':location.pathname.startsWith('/workspace')?'workspace':'home');
 const refresh=async()=>{setProgramStatus('loading');try{const result=await api();setPrograms(result.programs);setProgramStatus('ready');}catch{setProgramStatus('error');}};
 useEffect(()=>{refresh();const unsub=onAuthStateChanged(auth,u=>{setUser(u);if(u&&!isSignInWithEmailLink(auth,location.href))setShowLogin(false);setReady(true);setMe(null);setError('');if(u)api('me').then(v=>{if(auth.currentUser?.uid===u.uid)setMe(v)}).catch(e=>{if(auth.currentUser?.uid===u.uid)setError(e.message)});});return unsub},[]);
 const go=(p:string)=>{setShowLogin(false);setPage(p);window.scrollTo(0,0);history.pushState(null,'',p==='home'?'/':'/'+p);setSelected(null)};useEffect(()=>{const f=()=>setPage(location.pathname.startsWith('/admin')?'admin':location.pathname.startsWith('/workspace')?'workspace':'home');window.addEventListener('popstate',f);return()=>window.removeEventListener('popstate',f)},[]);
 useEffect(()=>{
   if(!user||showLogin||programStatus!=='ready'||page!=='home')return;
   const url=new URL(location.href);
   const id=url.searchParams.get('apply');
   if(!id)return;
   const program=programs.find(item=>item.id===id);
   if(program)setSelected(program);
   else setError('This program is no longer accepting applications.');
   url.searchParams.delete('apply');
   history.replaceState(null,'',url.pathname+url.search+'#programs');
 },[user,showLogin,programStatus,programs,page]);
 const login=()=>setShowLogin(true);
 return <><header className="site-header"><a className="brand" href="/">Cogverse<span>AI</span><small>INDUSTRY LAB</small></a><nav aria-label="Industry Lab"><a aria-current={page==='home'&&!showLogin?'page':undefined} className="plain programs-nav" href="/#programs" onClick={event=>{if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();setShowLogin(false);setPage('home');history.pushState(null,'','/#programs');requestAnimationFrame(()=>document.getElementById('programs')?.scrollIntoView());}}>Programs</a><a className="plain programs-nav" href="/workspace" aria-current={page==='workspace'?'page':undefined} onClick={event=>{if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();go('workspace');}}>Workspace</a>{(me?.admin||page==='admin')&&<a className="plain programs-nav" href="/admin" aria-current={page==='admin'?'page':undefined}>Admin</a>}{user?<button className="outline" onClick={()=>signOut(auth).then(()=>setMe(null))}>Sign out</button>:<button onClick={login}>Sign in</button>}</nav></header><main>{error&&<p role="alert" className="error">{error} <button className="plain" onClick={()=>setError('')}>Dismiss</button></p>}{showLogin?<TrainingAuth auth={auth} context={page} programId={selected?.id} onClose={()=>setShowLogin(false)}/>:page==='home'?<><section className="hero"><div>
 <p className="eyebrow">COGVERSEAI INDUSTRY LAB</p>
 <h1>Build an AI product.<br/><em>Work like an engineering team.</em></h1>
 <p>Take on a mentor-guided challenge inspired by CogverseAI products. Turn a user problem into a working prototype, get feedback on your decisions, and document your contribution.</p>
 <div className="action-row"><a className="cta" href="#programs">Explore open programs ?</a><a href="#product-challenges">See product challenges</a></div>
 </div><aside aria-label="Engineering lifecycle"><p className="eyebrow">FROM IDEA TO DEMO</p>{stages.map((stage,index)=><div className="stage" key={stage}><b>{String(index+1).padStart(2,'0')}</b>{stage}</div>)}</aside></section>
 <section id="product-challenges"><p className="eyebrow">PRODUCT CHALLENGES</p><h2>What you could work on</h2>
 <p className="program-intro">Explore the products that inspire cohort projects. Your specific brief and deliverables come from your cohort.</p>
 <div className="grid">{products.map(([,title,description,link])=><article className="product-card" key={title}><h3>{title}</h3><p>{description}</p><a href={link}>Explore {title} ?</a></article>)}</div>
 <p className="muted">Projects run in supervised sandbox environments. Production contributions and employment are not guaranteed.</p></section><ProgramCatalog programs={programs} status={programStatus} retry={refresh} selected={selected} select={setSelected} formatFee={money} application={selected && (!user?<button onClick={login}>Sign in to apply</button>:<Form key={selected.id} action="apply" extra={{programId:selected.id}} done={()=>go('workspace')} label="Submit application"><Field name="name" label="Full name"/><Field name="background" label="College / employer and experience"/><Field name="motivation" label="Why do you want to join?" type="textarea"/><Field name="portfolio" label="GitHub / portfolio (optional)" type="url" required={false}/><p>Application does not guarantee selection. No payment is collected here.</p></Form>)} /></>:!ready?<p>Checking session…</p>:!user?<article><h2>{page==='admin'?'Administrator sign in':'Your engineering workspace'}</h2><p>Sign in directly to CogverseAI Industry Lab.</p><button onClick={login}>Sign in to Industry Lab</button></article>:page==='admin'?me?.admin?<Admin/>:<p>{me?'Administrator access denied.':'Checking permissions…'}</p>:me?<Workspace key={user.uid} programs={programs}/>:<p>Checking Training account…</p>}</main><footer>CogverseAI Tech Private Limited · <a href="https://cogverseai.com">Corporate website</a> · <a href="https://cogverseai.com/privacy-policy/">Privacy</a> ? <a href="/admin">Administrator access</a></footer></>}
function Admin(){const [data,setData]=useState<any>(null),[tab,setTab]=useState('programs'),[edit,setEdit]=useState<any>(blank),[error,setError]=useState(''),[query,setQuery]=useState(''),[status,setStatus]=useState('all'),[cohortEdit,setCohortEdit]=useState<any>(null),[taskEdit,setTaskEdit]=useState<any>(null);
 const load=async()=>{setError('');try{setData(await api('adminList'));}catch(error){setError((error as Error).message);}};
 const sections=['programs','applications','cohorts','teams','announcements','tasks','submissions','users'] as const;
 const labels={programs:'Programs',applications:'Applications',cohorts:'Cohorts',teams:'Teams',announcements:'Announcements',tasks:'Sprint tasks',submissions:'Mentor reviews',users:'Users'};
 const editorRef=useRef<HTMLElement>(null);
 const openProgram=(program:any)=>{setEdit(program);requestAnimationFrame(()=>editorRef.current?.focus());};useEffect(()=>{load()},[]);if(!data)return <div className="surface" role={error?'alert':'status'}>{error?<><p>{error}</p><button onClick={load}>Retry administration</button></>:'Loading administration?'}</div>;
 const tabRecords=data[tab]??[];
 const records=tabRecords.filter((item:any)=>{
   const trainingProgram=data.programs.find((program:any)=>program.id===item.programId);
   const task=tab==='submissions'?data.tasks.find((task:any)=>task.id===item.taskId):undefined;
   return (status==='all'||(tab==='users'?item.accessStatus:item.status)===status)
     && [item.title,item.name,item.email,item.product,item.stage,item.status,trainingProgram?.title,task?.title].some(value=>String(value??'').toLowerCase().includes(query.trim().toLowerCase()));
 });
 const enrollmentCohorts = new Map(data.enrollments.map((item:any)=>[item.id,item.cohortId]));
 const cohortQueues = new Map<string,{pending:number;revision:number}>();
 for(const submission of data.submissions) {
   const cohortId = enrollmentCohorts.get(submission.enrollmentId);
   if(typeof cohortId!=='string') continue;
   const queue = cohortQueues.get(cohortId) ?? {pending:0,revision:0};
   if(submission.status==='submitted') queue.pending++;
   if(submission.status==='revision') queue.revision++;
   cohortQueues.set(cohortId,queue);
 }
 const statuses=[...new Set<string>(tabRecords.map((item:any)=>tab==='users'?item.accessStatus:item.status).filter(Boolean))];
 return <section className="lab-shell"><div className="page-heading"><p className="eyebrow">ADMINISTRATION</p><h1>Industry Lab operations</h1><p>Publish programs, screen applicants, and manage cohort work.</p></div>
 <div className="admin-metrics"><button onClick={()=>{setTab('applications');setQuery('');setStatus('submitted');}}><strong>{data.applications.filter((item:any)=>item.status==='submitted').length}</strong> New applications</button>
 <button onClick={()=>{setTab('submissions');setQuery('');setStatus('submitted');}}><strong>{data.submissions.filter((item:any)=>item.status==='submitted').length}</strong> Reviews to finish</button>
 <button onClick={()=>{setTab('cohorts');setQuery('');setStatus('all');}}><strong>{data.cohorts.length}</strong> Cohorts</button></div>
 <div className="lab-layout"><nav className="lab-nav" aria-label="Administration sections">{sections.map(section=><button key={section} aria-current={section===tab?'page':undefined} onClick={()=>{setTab(section);setQuery('');setStatus('all');}}>{labels[section]} <span>{data[section]?.length}</span></button>)}</nav>
 <div className="lab-content"><h2>{labels[tab as keyof typeof labels]}</h2>
 {tab!=='announcements'&&tab!=='teams'&&<div className="surface admin-filters"><label>Search records<input type="search" value={query} onChange={event=>setQuery(event.target.value)} /></label>
 {(statuses.length>0||status!=='all')&&<label>Status<select value={status} onChange={event=>setStatus(event.target.value)}><option value="all">All statuses</option>{[...new Set([...statuses,...(status==='all'?[]:[status])])].map(value=><option key={value} value={value}>{statusLabel(value)}</option>)}</select></label>}
 <p role="status">{records.length} {records.length===1?'record':'records'}</p></div>}
 {error&&<p role="alert" className="error">{error} <button className="plain" onClick={load}>Retry</button></p>}
 {tab!=='announcements'&&tab!=='teams'&&!records.length&&<p className="muted">{query||status!=='all'?'No records match these filters.':'No records in this section yet.'}</p>}{tab==='teams'?<CohortTeamManager cohorts={data.cohorts} request={api} Form={Form} Field={Field}/>:tab==='announcements'?<CohortUpdateManager cohorts={data.cohorts} request={api} Form={Form} Field={Field}/>:tab==='users'?records.map((u:any)=><article key={u.id}><h3>{u.name||u.email}</h3><p>{u.email} · {u.audience} · {u.accessStatus} · {u.role}</p><Form action="setUserAccess" extra={{uid:u.id}} done={load}><Field name="status" label="Training access" options={ [['active','Active'],['suspended','Suspended']]} value={u.accessStatus}/></Form></article>):tab==='programs'?<><article ref={editorRef} tabIndex={-1}><h3>{edit.id?'Edit program':'Create program'}</h3><button className="outline" onClick={()=>setEdit({...blank,key:Date.now()})}>New program</button><Form key={edit.id||edit.key||'new'} action="saveProgram" extra={{id:edit.id}} done={async()=>{setEdit({...blank,key:Date.now()});await load()}}><Field name="title" label="Title" value={edit.title}/><ProgramTextField name="description" label="Description" value={edit.description}/><ProgramTextField name="outcomes" label="Learning outcomes" value={edit.outcomes}/><ProgramTextField name="weeklyRoadmap" label="Engineering Journey / Weekly Roadmap" value={edit.weeklyRoadmap} required={false} maxLength={12000} hint="Outline each week with its focus, activities, and what participants will build or deliver." placeholder={'### Week 1: Discover the problem\n- Interview users and define the project scope.\n\n### Week 2: Design the solution\n- Sketch the architecture and review trade-offs.'}/><ProgramTextField name="sampleChallenge" label="Sample challenge" value={edit.sampleChallenge} required={false} maxLength={6000} hint="Show applicants a realistic problem, realistic constraints, and what a finished submission could look like. Published programs display this example publicly." placeholder={'### The problem\nA learner needs help finding where a video explains a topic.\n\n### Your task\nDesign a prototype that answers with timestamped references.\n\n### Sample deliverable\nA short demo, a design note, and three test cases.'}/><Field name="audience" label="Audience" options={ [['student','College students'],['professional','Professionals']]} value={edit.audience}/><Field name="kind" label="Type (internship fee must be zero)" options={ [['training','Paid training'],['internship','Fee-free internship']]} value={edit.kind}/>{['fee','seats','weeks'].map(n=><Field key={n} name={n} label={n} type="number" value={edit[n]}/>)}<Field name="deadline" label="Application deadline" type="date" value={edit.deadline}/><Field name="status" label="Publication status" options={['draft','published','closed'].map(s=>[s,s])} value={edit.status}/></Form></article>{records.map((p:any)=><article key={p.id}><h3>{p.title}</h3><p>{p.status} · {money(p.fee)}</p><button onClick={()=>openProgram(p)}>Edit program</button></article>)}</>:tab==='applications'?records.map((a:any)=><article key={a.id}><h3>{a.name} · {a.status}</h3><p>{a.email} · {a.background}</p><p>{a.motivation}</p>{a.portfolio&&<a href={a.portfolio}>Portfolio</a>}{a.status!=='enrolled'&&<Form action="reviewApplication" extra={{id:a.id}} done={load} label="Save decision"><Field name="status" label="Decision" value={["shortlisted","accepted","rejected"].includes(a.status)?a.status:""} options={[["","Choose a decision"],...["shortlisted","accepted","rejected"].map(s=>[s,statusLabel(s)] as [string,string])]}/></Form>}{a.status==='accepted'&&!data.cohorts.some((c:any)=>c.programId===a.programId)&&<p>Create a cohort for this program before enrolling this applicant.</p>}{a.status==='accepted'&&data.cohorts.some((c:any)=>c.programId===a.programId)&&<Form action="enroll" extra={{applicationId:a.id}} done={load} label="Enroll"><Field name="cohortId" label="Cohort" value="" options={[['','Choose a cohort'],...opts(data.cohorts.filter((c:any)=>c.programId===a.programId))]}/><p className="muted">Assign the participant to a project team after enrollment.</p><Field name="role" label="Engineering role"/><Field name="paymentConfirmed" label="Offline fee / scholarship confirmation" options={ [['no','Not confirmed / fee-free'],['yes','Confirmed'] ]}/></Form>}</article>):tab==='cohorts'?<><article id="cohort-editor" tabIndex={-1}><h3>{cohortEdit?'Edit cohort':'Create cohort and product challenge'}</h3>{cohortEdit&&<button className="outline" onClick={()=>setCohortEdit(null)}>Cancel editing</button>}<Form key={cohortEdit?.id||'new-cohort'} action="saveCohort" extra={{id:cohortEdit?.id,programId:cohortEdit?.programId}} done={async()=>{if(cohortEdit)setCohortEdit(null);await load()}}>{cohortEdit?<p>{data.programs.find((program:any)=>program.id===cohortEdit.programId)?.title}</p>:<Field name="programId" label="Program" value="" options={ [['','Choose a program'],...opts(data.programs)]}/> }{['title','product','mentor','schedule','brief','repo','resources'].map(n=><Field key={n} name={n} label={n==='repo'?'Repository URL':n==='resources'?'Learning resources URL':n.charAt(0).toUpperCase()+n.slice(1)} value={cohortEdit?.[n]} type={n==='brief'?'textarea':['repo','resources'].includes(n)?'url':'text'} required={!['repo','resources'].includes(n)}/>)}<Field name="sprintStart" label="First sprint start date (optional)" type="date" value={cohortEdit?.sprintStart} required={false}/><Field name="sprintGoals" label="Weekly goals, one line per week (optional)" type="textarea" value={cohortEdit?.sprintGoals} required={false}/><p className="muted">The first line is Week 1. Leave a blank line to skip a week. Sprint dates use India time.</p></Form></article>{records.map((c:any)=><article key={c.id}><h3>{c.title}</h3><p>{c.product} · {c.mentor}</p><p>{c.brief}</p><p>{data.enrollments.filter((e:any)=>e.cohortId===c.id).length} enrolled ? {cohortQueues.get(c.id)?.pending ?? 0} awaiting review ? {cohortQueues.get(c.id)?.revision ?? 0} awaiting changes</p><button className="outline" onClick={()=>{setCohortEdit(c);document.getElementById('cohort-editor')?.focus();}}>Edit cohort</button></article>)}</>:tab==='tasks'?<><article id="task-editor" tabIndex={-1}><h3>{taskEdit?'Edit sprint task':'Create sprint task'}</h3>{taskEdit&&<button className="outline" onClick={()=>setTaskEdit(null)}>Cancel editing</button>}<Form key={taskEdit?.id||'new-task'} action="createTask" extra={{id:taskEdit?.id,cohortId:taskEdit?.cohortId}} done={async()=>{if(taskEdit)setTaskEdit(null);await load()}}>{taskEdit?<p>{data.cohorts.find((cohort:any)=>cohort.id===taskEdit.cohortId)?.title}</p>:<Field name="cohortId" label="Cohort" value="" options={ [['','Choose a cohort'],...opts(data.cohorts)]}/>}<Field name="stage" label="Lifecycle stage" value={taskEdit?.stage} options={stages.map(s=>[s,s])}/><Field name="title" label="Task title" value={taskEdit?.title}/><Field name="description" label="Acceptance criteria" type="textarea" value={taskEdit?.description}/><Field name="resource" label="Learning resource" type="url" required={false} value={taskEdit?.resource}/><Field name="sprintWeek" label="Sprint week (1 to 52, optional)" type="number" value={taskEdit?.sprintWeek ?? ''} required={false}/><Field name="dueDate" label="Task due date (optional)" type="date" value={taskEdit?.dueDate} required={false}/></Form></article>{records.map((t:any)=><article key={t.id}><h3>{t.title}</h3><p>{[t.stage,t.sprintWeek && 'Week '+t.sprintWeek,t.dueDate && 'Due '+t.dueDate].filter(Boolean).join(' / ')}</p><button className="outline" onClick={()=>{setTaskEdit(t);document.getElementById('task-editor')?.focus();}}>Edit task</button></article>)}</>:records.map((s:any)=><article key={s.id}><h3>{s.status} · {data.tasks.find((t:any)=>t.id===s.taskId)?.title}</h3><a href={s.evidence}>Review evidence</a><p>{s.notes}</p><SubmissionHistory key={s.attempt??1} submission={s} load={loadAttempts}/><button className="outline" type="button" onClick={load}>Refresh review</button><Form key={JSON.stringify([s.attempt??1,s.reviewedAt??null])} action="reviewSubmission" extra={{id:s.id,expectedAttempt:s.attempt??1,expectedReviewedAt:s.reviewedAt??null}} done={load} label="Save mentor review"><Field name="status" label="Decision" value={s.status==="submitted"?"":s.status} options={[["","Choose a decision"],["approved","Approve evidence"],["revision","Request changes"]]}/><Field name="score" label="Score / 100" type="number" value={s.score??0}/><Field name="feedback" label="Mentor feedback" type="textarea" value={s.feedback}/></Form></article>)}</div></div></section>}
function Workspace({ programs }: { programs: Program[] }) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState('projects');
  const load = async () => {
    setError('');
    try { setData(await api('workspace')); }
    catch (reason) { setError((reason as Error).message); }
  };
  useEffect(() => { void load(); }, []);
  if (!data) return <div className="surface" role={error ? 'alert' : 'status'}>
    {error ? <><p>{error}</p><button onClick={load}>Retry workspace</button></> : 'Loading your workspace?'}
  </div>;
  return <section className="lab-shell">
    <div className="page-heading"><p className="eyebrow">ENGINEERING WORKSPACE</p>
      <h1>{data.profile.name ? `Welcome, ${data.profile.name}` : 'Your engineering workspace'}</h1>
      <p>Open your cohort project, track sprint tasks, and act on mentor feedback.</p>
    </div>
    {error && <p role="alert" className="error">{error} <button className="plain" onClick={load}>Retry</button></p>}
    <div className="lab-layout">
      <nav className="lab-nav" aria-label="Workspace sections">
        {[['projects','Projects'],['applications','Applications'],['portfolio','Portfolio'],['profile','Profile']].map(([id,label]) =>
          <button key={id} type="button" aria-current={view===id?'page':undefined} onClick={()=>setView(id)}>{label}</button>)}
      </nav>
      <div className="lab-content">
        {view==='projects' && (data.work.length ? data.work.map((project:any)=><ProjectBoard key={project.enrollment.id} project={project} Form={Form} Field={Field} reload={load} loadAttempts={loadAttempts}/>) :
          <div className="surface"><h2>No active projects yet</h2><p>Your project, cohort resources, and sprint tasks will appear here after enrollment.</p><button onClick={()=>setView('applications')}>View applications</button></div>)}
        {view==='applications' && <div className="surface"><h2>Applications</h2>
          {data.applications.length ? <ul className="record-list">{data.applications.map((item:any)=><li key={item.id}>
            <strong>{item.programTitle || programs.find(program=>program.id===item.programId)?.title || 'Program application'}</strong>
            <span className="status-chip">{statusLabel(item.status)}</span>
          </li>)}</ul> : <><p>You haven?t applied to a program yet.</p><a className="cta" href="/#programs">Explore open programs</a></>}
        </div>}
        {view==='portfolio' && <PortfolioEditor request={api} approvedEvidence={data.work.flatMap((project:any) =>
          project.submissions.flatMap((submission:any) => submission.status==='approved' && submission.evidence
            ? [{title:project.tasks.find((task:any)=>task.id===submission.taskId)?.title || 'Approved submission',url:submission.evidence}]
            : []))}/>}
        {view==='profile' && <div className="surface"><h2>Training profile</h2><p>{data.profile.email}</p>
          <Form action="saveProfile" done={load} label="Save profile">
            <Field name="name" label="Full name" value={data.profile.name}/>
            <Field name="audience" label="Learning track" options={[['student','College student'],['professional','Professional']]} value={data.profile.audience}/>
            <Field name="background" label="College / employer and experience" value={data.profile.background} required={false}/>
            <Field name="portfolio" label="Portfolio URL" type="url" value={data.profile.portfolio} required={false}/>
          </Form>
        </div>}
      </div>
    </div>
  </section>;
}
const portfolioSlug = /^\/portfolio\/([-a-f0-9]{36})\/?$/.exec(location.pathname)?.[1];
createRoot(document.getElementById('root')!).render(portfolioSlug ? <PublicPortfolio slug={portfolioSlug} /> : <App />);
