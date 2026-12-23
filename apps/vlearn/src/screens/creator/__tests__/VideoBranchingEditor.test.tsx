import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import type { AnyInteraction } from '../../../../../../packages/domain/src/project/types';
import type { VideoBranchingConfig } from '../../../../../../packages/domain/src/project/videoBranching';
import { VideoBranchingEditor } from '../components/editor/VideoBranchingEditor';

const source:AnyInteraction={id:'source',type:'true-false',title:'Understanding check',timestamp:30,pauseVideo:true,x:50,y:50,question:'A claim',isTrue:true};
const retry:AnyInteraction={...source,id:'retry',timestamp:60,title:'Fresh application'};
function Editor() {
  const [value,onChange]=useState<VideoBranchingConfig>({enabled:false,routes:[]});
  return <VideoBranchingEditor interaction={source} interactions={[source,retry]} bookmarks={[{id:'chapter',timestamp:5,label:'Core explanation'}]} duration={120} value={value} onChange={onChange} />;
}

test('authors can connect an answer to a chapter, fresh retry, and return, then simulate the path', () => {
  render(<Editor />);
  fireEvent.click(screen.getByRole('checkbox',{name:'Enable video branching'}));
  fireEvent.click(screen.getByRole('button',{name:'Add answer path'}));
  fireEvent.change(screen.getByRole('combobox',{name:'Review starts (seconds) chapter for route 1'}),{target:{value:'5'}});
  fireEvent.change(screen.getByRole('combobox',{name:'Retry question for route 1'}),{target:{value:'retry'}});
  expect(within(screen.getByLabelText('Branch preview')).getByRole('status')).toHaveTextContent('Fresh application');
  expect(within(screen.getByLabelText('Path validation')).getByText(/Paths validated/)).toBeVisible();
  fireEvent.change(screen.getByRole('combobox',{name:'Condition for route 1'}),{target:{value:'option:false'}});
  fireEvent.change(screen.getByRole('combobox',{name:'Simulate answer'}),{target:{value:'option:false'}});
  expect(within(screen.getByLabelText('Branch preview')).getByRole('status')).toHaveTextContent('Retry: Fresh application');
  fireEvent.change(screen.getByRole('combobox',{name:'Simulate answer'}),{target:{value:'option:true'}});
  expect(within(screen.getByLabelText('Branch preview')).getByRole('status')).toHaveTextContent('Continue lesson');
});

test('validation explains invalid ranges and updates when the author fixes them', () => {
  render(<Editor />);
  fireEvent.click(screen.getByRole('checkbox',{name:'Enable video branching'}));
  fireEvent.click(screen.getByRole('button',{name:'Add answer path'}));
  fireEvent.change(screen.getByRole('spinbutton',{name:'Review ends (seconds) for route 1'}),{target:{value:'1'}});
  expect(screen.getByText('Review end must be after review start and inside the video.')).toBeVisible();
  fireEvent.change(screen.getByRole('spinbutton',{name:'Review ends (seconds) for route 1'}),{target:{value:'20'}});
  expect(screen.queryByText('Review end must be after review start and inside the video.')).not.toBeInTheDocument();
});
