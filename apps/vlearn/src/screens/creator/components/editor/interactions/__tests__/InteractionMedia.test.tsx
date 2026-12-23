import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { InteractionRenderer } from '../InteractionRenderer';
import { InteractionMediaView } from '../InteractionMediaView';
import type { AnyInteraction } from '../../../../../../../../../packages/domain/src/project/types';

const media={kind:'image' as const,url:'https://example.com/graph.png',description:'A graph showing a rising line.'};
const base={id:'q',title:'Read the graph',timestamp:10,pauseVideo:true,x:50,y:50};

test('an image prompt and image choices preserve normal multiple-choice grading',()=>{
  const complete=vi.fn();
  const interaction:AnyInteraction={...base,type:'multiple-choice',media,question:'Which graph increases?',options:[{id:'a',text:'Graph A',isCorrect:true,media:{...media,description:'Graph A rises.'}},{id:'b',text:'Graph B',isCorrect:false}]};
  render(<InteractionRenderer interaction={interaction} mode="learner" onComplete={complete} />);
  expect(screen.getByRole('img',{name:media.description})).toBeVisible();
  fireEvent.click(screen.getByRole('radio',{name:/Graph A/}));
  fireEvent.click(screen.getByRole('button',{name:'Submit answer'}));
  fireEvent.click(screen.getByRole('button',{name:'Continue'}));
  expect(complete).toHaveBeenCalledWith(true,expect.objectContaining({selectedOptionIds:['a']}));
});

test('image mistake markers allow multiple selections without revealing feedback before submission',()=>{
  const complete=vi.fn();
  render(<InteractionRenderer mode="learner" interaction={{...base,type:'spot-the-mistake',media,instruction:'Find both hazards',hotspots:[{id:'a',x:20,y:30,correct:true,label:'Left cable',feedback:'The cable is exposed.'},{id:'b',x:70,y:50,correct:true,label:'Right switch',feedback:'The switch is damaged.'}]}} onComplete={complete} />);
  expect(screen.queryByText('The cable is exposed.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Region 1: Left cable'}));
  fireEvent.click(screen.getByRole('button',{name:'Region 2: Right switch'}));
  fireEvent.click(screen.getByRole('button',{name:'Check selection'}));
  expect(screen.getByText('The cable is exposed.')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Continue'}));
  expect(complete).toHaveBeenCalledWith(true,expect.objectContaining({selectedHotspotIds:['a','b']}));
});

test('unavailable images retain an accessible text alternative',()=>{
  render(<InteractionMediaView media={media} />);
  fireEvent.error(screen.getByRole('img'));
  expect(screen.getByRole('status')).toHaveTextContent(media.description);
});

test('audio stays opt-in, offers a transcript, and stops when the interaction closes',()=>{
  const pause=vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
  try {
    const view=render(<InteractionMediaView media={{kind:'audio',url:'https://example.com/word.mp3',description:'The speaker says hello.',caption:'Listen to the greeting'}} />);
    const player=screen.getByLabelText('Listen to the greeting');
    expect(player).toHaveAttribute('controls');
    expect(player).not.toHaveAttribute('autoplay');
    fireEvent.click(screen.getByText('Text description / transcript'));
    expect(screen.getByText('The speaker says hello.')).toBeVisible();
    view.unmount();
    expect(pause).toHaveBeenCalled();
  } finally {pause.mockRestore();}
});
