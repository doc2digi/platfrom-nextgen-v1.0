import { fireEvent,render,screen } from '@testing-library/react';
import { expect,test,vi } from 'vitest';
import { InteractionRenderer } from '../InteractionRenderer';
import type { StructuredInteraction } from '../../../../../../../../../packages/domain/src/project/structuredInteractions';

const activity:StructuredInteraction={id:'activity',type:'matching',title:'Connect concepts',prompt:'Match each term',timestamp:20,pauseVideo:true,x:50,y:50,items:[{id:'a',text:'Input',targetId:'x'},{id:'b',text:'Output',targetId:'y'}],targets:[{id:'x',text:'Left region',x:25,y:50},{id:'y',text:'Right region',x:75,y:50}]};
test('matching requires all answers and saves assignments after feedback',()=>{
  const complete=vi.fn();
  render(<InteractionRenderer mode="learner" interaction={activity} onComplete={complete} />);
  expect(screen.getByRole('button',{name:'Check answer'})).toBeDisabled();
  fireEvent.change(screen.getByRole('combobox',{name:'Input'}),{target:{value:'x'}});
  fireEvent.change(screen.getByRole('combobox',{name:'Output'}),{target:{value:'y'}});
  fireEvent.click(screen.getByRole('button',{name:'Check answer'}));
  expect(complete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Continue'}));
  expect(complete).toHaveBeenCalledWith(true,expect.objectContaining({assignments:{a:'x',b:'y'}}));
});
test('categorization permits multiple items in the same category and retry preserves answers',()=>{
  const retry = vi.fn();
  const complete = vi.fn();
  render(<InteractionRenderer mode="learner" onRetryAnswer={retry} onComplete={complete} interaction={{...activity,type:'categorization',items:activity.items.map(item=>({...item,targetId:'x'}))}} />);
  fireEvent.change(screen.getByRole('combobox',{name:'Input'}),{target:{value:'y'}});
  fireEvent.change(screen.getByRole('combobox',{name:'Output'}),{target:{value:'x'}});
  fireEvent.click(screen.getByRole('button',{name:'Check answer'}));
  fireEvent.click(screen.getByRole('button',{name:'Try again'}));
  expect(retry).toHaveBeenCalledWith(expect.objectContaining({assignments:{a:'y',b:'x'}}));
  expect(complete).not.toHaveBeenCalled();
  expect(screen.getByRole('combobox',{name:'Input'})).toHaveValue('y');
  fireEvent.change(screen.getByRole('combobox',{name:'Input'}),{target:{value:'x'}});
  fireEvent.click(screen.getByRole('button',{name:'Check answer'}));
  expect(screen.getByText('Correct.')).toBeVisible();
});
test('ordering starts unsolved and can be completed with move buttons',()=>{
  const complete=vi.fn();
  render(<InteractionRenderer mode="learner" interaction={{...activity,type:'ordering'}} onComplete={complete} />);
  expect(screen.getByRole('button',{name:'Move Output up'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Move Input up'}));
  fireEvent.click(screen.getByRole('button',{name:'Check answer'}));
  fireEvent.click(screen.getByRole('button',{name:'Continue'}));
  expect(complete).toHaveBeenCalledWith(true,expect.objectContaining({orderedItemIds:['a','b']}));
});
test('diagram targets have accessible selectors and retain a text fallback on image failure',()=>{
  const complete=vi.fn();
  render(<InteractionRenderer mode="learner" interaction={{...activity,type:'diagram-labeling',media:{kind:'image',url:'https://example.com/image.png',description:'Input is on the left, output is on the right.'}}} onComplete={complete} />);
  fireEvent.error(screen.getByRole('img'));
  expect(screen.getByText(/Image unavailable/)).toBeVisible();
  fireEvent.change(screen.getByRole('combobox',{name:'Target 1: Left region'}),{target:{value:'a'}});
  fireEvent.change(screen.getByRole('combobox',{name:'Target 2: Right region'}),{target:{value:'b'}});
  fireEvent.click(screen.getByRole('button',{name:'Check answer'}));
  fireEvent.click(screen.getByRole('button',{name:'Continue'}));
  expect(complete).toHaveBeenCalledWith(true,expect.objectContaining({assignments:{a:'x',b:'y'}}));
});
