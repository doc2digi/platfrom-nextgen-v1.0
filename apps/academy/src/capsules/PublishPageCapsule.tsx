import {useState} from 'react';
import {academyRequest} from '../academyRequest';
import {defaultMeta} from './model';
import './capsules.css';
const api=(body:object)=>academyRequest('/api/studio/capsules',body);
export function PublishPageCapsule({courseId,pageId,dirty}:{courseId:string;pageId:string;dirty:boolean}){const [busy,setBusy]=useState(false),[status,setStatus]=useState('');return <section className="cap-page-share"><h3>Learning Capsule</h3><p>Create an independent draft from this saved page. Publish it in Learning Capsules to get a permanent QR.</p><button disabled={busy||dirty} onClick={async()=>{setBusy(true);setStatus('');try{await api({action:'from-page',courseId,pageId,meta:defaultMeta});setStatus('Capsule draft created.')}catch(e){setStatus((e as Error).message)}finally{setBusy(false)}}}>Create capsule from page</button>{dirty&&<p>Save the course page first.</p>}<p role="status">{status}</p><a href="/app/learning-capsules">Open Learning Capsules</a></section>}
