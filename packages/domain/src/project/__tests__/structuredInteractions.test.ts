import { describe, expect, it } from 'vitest';
import { gradeStructuredInteraction, validateStructuredInteraction, type StructuredInteraction } from '../structuredInteractions';
import { buildPublishedVideoManifest } from '../../publishing/buildPublishedVideoManifest';
import { evaluatePublishedVideoCompletion } from '../../publishing/completionEngine';
import type { InteractiveVideoProject } from '../types';

export const activity: StructuredInteraction = {id:'activity',type:'matching',title:'Connect concepts',prompt:'Match each term',timestamp:20,pauseVideo:true,x:50,y:50,items:[{id:'a',text:'Input',targetId:'x'},{id:'b',text:'Output',targetId:'y'}],targets:[{id:'x',text:'Data entering the system',x:25,y:50},{id:'y',text:'Data leaving the system',x:75,y:50}]};
describe('structured interaction keys',()=>{
  it.each(['matching','categorization','diagram-labeling'] as const)('grades %s from actual assignments',type=>{
    const question={...activity,type,...(type==='diagram-labeling'?{media:{kind:'image' as const,url:'https://example.com/diagram.png',description:'An input on the left and output on the right.'}}:{})};
    expect(gradeStructuredInteraction(question,{assignments:{a:'x',b:'y'}})).toBe(true);
    expect(gradeStructuredInteraction(question,{assignments:{a:'y',b:'x'}})).toBe(false);
    expect(gradeStructuredInteraction(question,{assignments:{a:'x'}})).toBe(false);
    expect(gradeStructuredInteraction(question,{assignments:{a:'x',b:'y',extra:'x'}})).toBe(false);
  });
  it('allows many items in a category but requires distinct matching targets',()=>{
    const question={...activity,items:activity.items.map(item=>({...item,targetId:'x'}))};
    expect(()=>validateStructuredInteraction(question)).toThrow(/distinct target/);
    expect(()=>validateStructuredInteraction({...question,type:'categorization'})).not.toThrow();
  });
  it('rejects missing keys, duplicate IDs, unsafe images and invalid coordinates',()=>{
    expect(()=>validateStructuredInteraction({...activity,items:[activity.items[0],activity.items[0]]})).toThrow(/distinct items/);
    expect(()=>validateStructuredInteraction({...activity,items:[activity.items[0],{...activity.items[1],targetId:'missing'}]})).toThrow(/valid correct target/);
    expect(()=>validateStructuredInteraction({...activity,type:'diagram-labeling'})).toThrow(/Attach a diagram/);
    const diagram={...activity,type:'diagram-labeling' as const,media:{kind:'image' as const,url:'https://example.com/image.png',description:'A diagram'}};
    expect(()=>validateStructuredInteraction({...diagram,targets:diagram.targets.map(row=>({...row,x:101}))})).toThrow(/inside the image/);
    expect(()=>validateStructuredInteraction({...diagram,media:{...diagram.media,url:'javascript:bad'}})).toThrow(/HTTPS/);
  });
  it('requires the exact authored ordering with no duplicates or omitted steps',()=>{
    const question={...activity,type:'ordering' as const};
    expect(gradeStructuredInteraction(question,{orderedItemIds:['a','b']})).toBe(true);
    for(const answer of [['b','a'],['a','a'],['a'],['a','b','c']])expect(gradeStructuredInteraction(question,{orderedItemIds:answer})).toBe(false);
  });
  it('publishes locally graded payloads and ignores forged score flags',()=>{
    const project={id:'project',title:'Lesson',description:'',videoUrl:'https://example.com/video.mp4',videoType:'direct',duration:100,interactions:[activity],bookmarks:[],createdTimestamp:1,updatedTimestamp:1} as InteractiveVideoProject;
    const manifest=buildPublishedVideoManifest(project);
    expect(manifest.interactions[0].rule).toMatchObject({graded:true,gradingMode:'local',points:1});
    const evaluate=(response:unknown,correct:boolean)=>evaluatePublishedVideoCompletion(manifest,{currentTime:100,furthestWatchedTime:100,interactionAttempts:{activity:{interactionId:'activity',attempts:1,completed:true,correct,score:correct?1:0,response}}});
    expect(evaluate({assignments:{a:'y',b:'x'}},true).score.percent).toBe(0);
    expect(evaluate({assignments:{a:'x',b:'y'}},false).score.percent).toBe(100);
    expect(()=>buildPublishedVideoManifest({...project,interactions:[{...activity,items:[]}]})).toThrow(/distinct items/);
  });
});
