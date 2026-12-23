import { expect, test } from 'vitest';
import { interactionMediaError, validateInteractionMedia, type InteractionMedia } from '../interactionMedia';
import type { AnyInteraction } from '../types';

const image:InteractionMedia={kind:'image',url:'https://example.com/graph.png',description:'A graph showing a rising line.',caption:'Observe the trend'};
const question:AnyInteraction={id:'q',type:'multiple-choice',title:'Read the graph',timestamp:10,pauseVideo:true,x:50,y:50,question:'Which graph shows an increase?',options:[{id:'a',text:'Graph A',isCorrect:true,media:image},{id:'b',text:'Graph B',isCorrect:false}]};

test('question images and visual answer choices are validated without changing their answer keys',()=>{
  expect(()=>validateInteractionMedia({...question,media:image})).not.toThrow();
  expect(question.options[0].isCorrect).toBe(true);
});

test.each(['javascript:alert(1)','data:image/svg+xml,test','http://example.com/image.png','https://user:password@example.com/image.png'])('rejects unsafe or non-HTTPS media: %s',url=>{
  expect(interactionMediaError({...image,url})).not.toBeNull();
});

test('requires text alternatives and direct playable files for clips',()=>{
  expect(interactionMediaError({...image,description:''})).toMatch(/description or transcript/);
  expect(interactionMediaError({...image,kind:'video',url:'https://www.youtube.com/watch?v=example'})).toMatch(/direct audio or video file/);
  expect(()=>validateInteractionMedia({...question,pauseVideo:false,media:{...image,kind:'audio',url:'https://example.com/sample.mp3'}})).toThrow(/Pause the main lesson/);
  expect(()=>validateInteractionMedia({...question,options:[{...question.options[0],media:{...image,kind:'audio'}}]})).toThrow(/Use an image/);
});

test('image mistake regions require positions, labels, and at least one actual mistake',()=>{
  const activity:AnyInteraction={...question,type:'spot-the-mistake',instruction:'Find the hazard',media:image,hotspots:[{id:'a',x:20,y:40,correct:true,feedback:'Exposed wiring',label:'The left cable'}]};
  expect(()=>validateInteractionMedia(activity)).not.toThrow();
  expect(()=>validateInteractionMedia({...activity,hotspots:[{...activity.hotspots[0],x:110}]})).toThrow(/inside the image/);
  expect(()=>validateInteractionMedia({...activity,hotspots:[{...activity.hotspots[0],label:''}]})).toThrow(/descriptive label/);
});
