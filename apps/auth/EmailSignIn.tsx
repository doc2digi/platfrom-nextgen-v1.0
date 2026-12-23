import { useEffect, useRef, useState } from 'react';
type Widget = {render:(node:HTMLElement, options:Record<string,unknown>)=>string; remove:(id:string)=>void;reset:(id:string)=>void};
let loader:Promise<Widget>|undefined;
function loadWidget(){
  if(!loader) loader=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;
    script.onload=()=>{const widget=(window as unknown as {turnstile?:Widget}).turnstile; if(widget) resolve(widget);else reject(new Error('Security check unavailable.'));};script.onerror=()=>reject(new Error('Security check unavailable.'));document.head.append(script);
  });return loader;
}
export function EmailSignIn({busy,request,onSuccess}:{busy:boolean;request:(body:Record<string,unknown>)=>Promise<any>;onSuccess:()=>Promise<void>}){
 const [email,setEmail]=useState(''),[code,setCode]=useState(''),[challenge,setChallenge]=useState(''),[captcha,setCaptcha]=useState(''),[working,setWorking]=useState(false),[error,setError]=useState('');
 const node=useRef<HTMLDivElement>(null);const widget=useRef<{api:Widget;id:string}|null>(null);
 const siteKey=import.meta.env.VITE_TURNSTILE_SITE_KEY;
 useEffect(()=>{if(!siteKey||challenge)return;let active=true;loadWidget().then(api=>{if(active&&node.current)widget.current={api,id:api.render(node.current,{sitekey:siteKey,action:'sign_in',callback:setCaptcha,'expired-callback':()=>setCaptcha(''),'error-callback':()=>setCaptcha('')})};}).catch(()=>{if(active)setError('Security check unavailable. Reload the page or continue with Google.');});return()=>{active=false;if(widget.current){widget.current.api.remove(widget.current.id);widget.current=null;}setCaptcha('');};},[siteKey,challenge]);
 if(!siteKey)return null;
 async function submit(e:React.FormEvent){e.preventDefault();if(busy||working)return;setWorking(true);setError('');try{if(challenge){await request({action:'email-verify',challengeId:challenge,code});await onSuccess();}else{const result=await request({action:'email-request',email,captcha});setChallenge(result.challengeId);}}catch(e){setError(e instanceof Error?e.message:'Unable to sign in. Try again.');if(widget.current)widget.current.api.reset(widget.current.id);setCaptcha('');}finally{setWorking(false);}}
 return <form className="central-email" onSubmit={submit}><p className="email-divider">or continue with email</p>{challenge?<><p role="status">We sent a six-digit code to {email}.</p><label htmlFor="central-code">Verification code</label><input id="central-code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={e=>setCode(e.target.value)}/></>:<><label htmlFor="central-email">Email address</label><input id="central-email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/><div ref={node}/></>}<button disabled={busy||working||(!challenge&&!captcha)}>{working?'Please wait…':challenge?'Verify and sign in':'Email me a sign-in code'}</button>{challenge&&<button type="button" className="email-secondary" disabled={working||busy} onClick={()=>{setChallenge('');setCode('');setError('');}}>Use another email or request a new code</button>}{error&&<p role="alert" className="auth-error">{error}</p>}</form>;
}
