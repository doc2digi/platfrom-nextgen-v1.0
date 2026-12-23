import type { PublishedVideoManifest } from '../../../domain/src/publishing';

function htmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function jsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

export interface BuildScorm12LaunchHtmlOptions {
  manifest: PublishedVideoManifest;
  embedUrl: string;
  embedOrigin: string;
  channelId?: string;
}

/**
 * Generates the launch SCO. LMS communication happens in this page; the
 * hosted CogverseAI runtime stays inside a cross-origin iframe and talks to
 * this wrapper only through postMessage.
 */
export function buildScorm12LaunchHtml(
  options: BuildScorm12LaunchHtmlOptions,
): string {
  const channelId =
    options.channelId ??
    `scorm-${options.manifest.project.id}-${options.manifest.publishedAt}`;

  const config = {
    channelId,
    embedOrigin: options.embedOrigin,
    embedUrl: options.embedUrl,
    manifest: options.manifest,
  };

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <title>${htmlEscape(options.manifest.project.title)}</title>
  <style>
    html,body{width:100%;height:100%;margin:0;background:#000;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
    #app{width:100%;height:100%;display:flex;flex-direction:column;background:#000}
    #status{display:none;position:absolute;z-index:10;left:12px;right:12px;top:12px;padding:10px 12px;border-radius:10px;background:#7f1d1d;color:#fff;font-size:13px}
    iframe{width:100%;height:100%;border:0;display:block;background:#000}
  </style>
</head>
<body>
  <div id="app">
    <div id="status" role="alert"></div>
    <iframe id="player" title="${htmlEscape(options.manifest.project.title)}" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>
  </div>
  <script>
  (function(){
    'use strict';
    var CONFIG=${jsonForScript(config)};
    var iframe=document.getElementById('player');
    var statusEl=document.getElementById('status');
    var api=null,initialized=false,finished=false,lastState=null,currentEvidence=null,reported={};
    var sessionStarted=Date.now(),lastCommit=0,commitTimer=null;

    function showError(message){statusEl.textContent=message;statusEl.style.display='block';}
    function bool(v){return v==='true'||v==='1';}
    function parentOf(w){try{return w.parent&&w.parent!==w?w.parent:null}catch(e){return null}}
    function openerOf(w){try{return w.opener||null}catch(e){return null}}
    function apiOf(w){try{return w.API||null}catch(e){return null}}
    function chain(w){var n=0;while(w&&n<500){var a=apiOf(w);if(a)return a;w=parentOf(w);n++}return null}
    function findApi(){return chain(window)||chain(openerOf(window));}
    function get(k){if(!api||!initialized||finished)return '';try{return api.LMSGetValue(k)||''}catch(e){return ''}}
    function set(k,v){if(!api||!initialized||finished)return false;try{return bool(api.LMSSetValue(k,String(v)))}catch(e){return false}}
    function commit(){if(!api||!initialized||finished)return false;try{var ok=bool(api.LMSCommit(''));if(ok)lastCommit=Date.now();else showError('Your LMS could not save progress. Keep this window open and try again.');return ok}catch(e){showError('Your LMS could not save progress. Keep this window open and try again.');return false}}
    function maybeCommit(){if(Date.now()-lastCommit>15000)commit()}
    function round(v){v=Number(v);return isFinite(v)?Math.max(0,Math.round(v*10)/10):0}
    function parseJSON(v){try{return JSON.parse(v)}catch(e){return null}}
    function restore(){
      var bookmark=Number(get('cmi.core.lesson_location'))||0;
      var raw=get('cmi.suspend_data');
      var s=parseJSON(raw)||{};
      var attempts={},source=s.attempts||{};
      Object.keys(source).forEach(function(id){var a=source[id]||{};attempts[id]={interactionId:id,attempts:Number(a.attempts)||0,completed:!!a.completed};if(typeof a.correct==='boolean')attempts[id].correct=a.correct;if(typeof a.score==='number')attempts[id].score=a.score});
      (s.reportedInteractionIds||[]).forEach(function(id){reported[id]=true});
      return {currentTime:Math.max(0,typeof s.currentTime==='number'&&isFinite(s.currentTime)?s.currentTime:bookmark),furthestWatchedTime:Math.max(Number(s.furthestWatchedTime)||0,bookmark),activePlaybackSeconds:Number(s.activePlaybackSeconds)||0,interactionAttempts:attempts};
    }
    function encodeSuspend(evidence){
      var attempts={};Object.keys(evidence.interactionAttempts||{}).forEach(function(id){var a=evidence.interactionAttempts[id];attempts[id]={attempts:Number(a.attempts)||0,completed:!!a.completed};if(typeof a.correct==='boolean')attempts[id].correct=a.correct;if(typeof a.score==='number')attempts[id].score=a.score});
      var s={version:1,currentTime:round(evidence.currentTime),furthestWatchedTime:round(evidence.furthestWatchedTime),activePlaybackSeconds:round(evidence.activePlaybackSeconds),attempts:attempts,reportedInteractionIds:Object.keys(reported)};
      var full=JSON.stringify(s);if(full.length<=4096)return full;
      var compact={};Object.keys(attempts).forEach(function(id){if(attempts[id].completed)compact[id]=attempts[id]});s.attempts=compact;full=JSON.stringify(s);if(full.length<=4096)return full;
      return JSON.stringify({version:1,currentTime:s.currentTime,furthestWatchedTime:s.furthestWatchedTime,attempts:{},reportedInteractionIds:[]}).slice(0,4096);
    }
    function persist(e){set('cmi.core.lesson_location',round(e.currentTime));set('cmi.suspend_data',encodeSuspend(e));}
    function scormTime(seconds){var n=Number(seconds),cs=isFinite(n)?Math.max(0,Math.round(n*100)):0;var h=Math.floor(cs/360000),m=Math.floor((cs%360000)/6000),s=(cs%6000)/100;return String(h).padStart(4,'0')+':'+String(m).padStart(2,'0')+':'+s.toFixed(2).padStart(5,'0')}
    function lessonStatus(ev){if(!ev.completed)return 'incomplete';if(!CONFIG.manifest.completion.requirePassingScore||ev.successStatus==='unknown')return 'completed';return ev.successStatus==='passed'?'passed':'failed'}
    function reportEvaluation(e,ev){currentEvidence=e;lastState={evidence:e,evaluation:ev};persist(e);set('cmi.core.score.min','0');set('cmi.core.score.max','100');set('cmi.core.score.raw',Math.max(0,Math.min(100,Number(ev.score&&ev.score.percent)||0)));set('cmi.core.lesson_status',lessonStatus(ev));set('cmi.core.exit',ev.completed?'':'suspend');maybeCommit()}
    function interactionDef(id){var list=CONFIG.manifest.interactions||[];for(var i=0;i<list.length;i++)if(list[i].id===id)return list[i];return null}
    function studentResponse(d,response){var type=d.type;if(response&&typeof response==='object'&&!Array.isArray(response)){response=type==='multiple-choice'?(response.selectedOptionIds||response.selectedOptionId||''):type==='true-false'?(typeof response.booleanAnswer==='boolean'?response.booleanAnswer:''):type==='fill-blank'?(response.textAnswer||''):response}if(type==='multiple-choice'&&d.payload&&d.payload.options&&d.payload.options.length<=26){var ids=Array.isArray(response)?response:[response];return ids.map(function(id){for(var i=0;i<d.payload.options.length;i++)if(d.payload.options[i].id===String(id))return String.fromCharCode(97+i);return ''}).filter(Boolean).join(',')}return response==null?'':Array.isArray(response)?response.map(String).join(',').slice(0,255):typeof response==='object'?JSON.stringify(response).slice(0,255):String(response).slice(0,255)}
    function reportInteraction(a){if(!a||!a.completed)return;var key=a.interactionId+':'+(Number(a.attempts)||1);if(reported[key])return;var d=interactionDef(a.interactionId);if(!d)return;var t=d.type==='multiple-choice'?'choice':d.type==='fill-blank'?'fill-in':d.type==='true-false'?'true-false':null;if(!t){reported[key]=true;return}var index=Number(get('cmi.interactions._count'))||0,p='cmi.interactions.'+index;if(t==='choice'&&d.payload&&d.payload.options&&d.payload.options.length>26)t='performance';var response=studentResponse(d,a.response);var result=typeof a.correct==='boolean'?(a.correct?'correct':'wrong'):(typeof a.score==='number'?(a.score>=.999?'correct':'wrong'):'neutral');var now=new Date(),time=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0')+':'+String(now.getSeconds()).padStart(2,'0');if(set(p+'.id',d.id)&&set(p+'.type',t)&&set(p+'.student_response',response)&&set(p+'.result',result)&&set(p+'.time',time)){reported[key]=true;if(currentEvidence){currentEvidence.interactionAttempts=currentEvidence.interactionAttempts||{};currentEvidence.interactionAttempts[a.interactionId]=a;persist(currentEvidence)}maybeCommit()}}
    function postRestore(e){iframe.contentWindow&&iframe.contentWindow.postMessage({source:'cogverse-interactive-video',protocolVersion:'1.0.0',channelId:CONFIG.channelId,type:'cogverse.host.restore',payload:{evidence:e}},CONFIG.embedOrigin)}
    function configureIframe(){try{var u=new URL(CONFIG.embedUrl);u.searchParams.set('channelId',CONFIG.channelId);u.searchParams.set('parentOrigin',window.location.origin);iframe.src=u.toString()}catch(e){showError('The hosted player URL is invalid.')}}
    function init(){configureIframe();api=findApi();if(!api){showError('SCORM LMS API was not found. Launch this package from a SCORM 1.2 compatible LMS.');return}try{initialized=bool(api.LMSInitialize(''))}catch(e){initialized=false}if(!initialized){showError('The LMS rejected SCORM initialization.');return}sessionStarted=Date.now();lastCommit=Date.now();var status=get('cmi.core.lesson_status');if(!status||status==='not attempted')set('cmi.core.lesson_status','incomplete');commit();commitTimer=setInterval(function(){set('cmi.core.session_time',scormTime((Date.now()-sessionStarted)/1000));commit()},15000)}
    function finish(){if(!api||!initialized||finished)return;if(commitTimer)clearInterval(commitTimer);if(lastState)reportEvaluation(lastState.evidence,lastState.evaluation);else set('cmi.core.exit','suspend');set('cmi.core.session_time',scormTime((Date.now()-sessionStarted)/1000));commit();try{api.LMSFinish('')}catch(e){}finished=true;initialized=false}

    window.addEventListener('message',function(event){if(event.source!==iframe.contentWindow||event.origin!==CONFIG.embedOrigin)return;var m=event.data;if(!m||m.source!=='cogverse-interactive-video'||m.protocolVersion!=='1.0.0'||m.channelId!==CONFIG.channelId)return;if(m.type==='cogverse.embed.ready'){currentEvidence=restore();postRestore(currentEvidence);return}if(m.type==='cogverse.embed.progress'){var p=m.payload||{},e=currentEvidence||restore();e.currentTime=Number(p.currentTime)||0;e.furthestWatchedTime=Math.max(Number(e.furthestWatchedTime)||0,Number(p.furthestWatchedTime)||0);if(typeof p.activePlaybackSeconds==='number')e.activePlaybackSeconds=p.activePlaybackSeconds;currentEvidence=e;persist(e);maybeCommit();return}if(m.type==='cogverse.embed.interaction'){reportInteraction(m.payload&&m.payload.attempt);return}if(m.type==='cogverse.embed.state'||m.type==='cogverse.embed.completed'){var x=m.payload||{};if(x.evidence&&x.evaluation)reportEvaluation(x.evidence,x.evaluation);return}if(m.type==='cogverse.embed.error'){showError((m.payload&&m.payload.message)||'Interactive video runtime error.')}});
    document.addEventListener('visibilitychange',function(){if(document.visibilityState==='hidden'&&initialized&&!finished){set('cmi.core.session_time',scormTime((Date.now()-sessionStarted)/1000));commit()}});
    window.addEventListener('pagehide',function(event){if(event.persisted)commit();else finish()});
    window.addEventListener('beforeunload',finish);
    init();
  })();
  </script>
</body>
</html>`;
}
