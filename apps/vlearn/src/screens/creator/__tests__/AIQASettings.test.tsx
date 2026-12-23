import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { AIQASettingsPanel } from '../components/editor/AIQASettingsPanel';
import { OnDemandAIQAModal } from '../components/editor/OnDemandAIQAModal';
import type { AIQASettings } from '../../../../../../packages/domain/src/project/aiQA';
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider',()=>({useAuth:()=>({user:{getIdToken:async()=> 'token'}})}));
vi.mock('../components/editor/VoicePlayerBar',()=>({VoicePlayerBar:()=> <button>Read answer aloud</button>}));
afterEach(()=>vi.unstubAllGlobals());

function Settings() {
  const [value,setValue]=useState<Partial<AIQASettings>>({});
  return <AIQASettingsPanel value={value} onChange={patch=>setValue(current=>({...current,...patch}))} />;
}

test('creator settings update identity, teaching preferences, and suggested-question preview',()=>{
  render(<Settings />);
  fireEvent.change(screen.getByRole('textbox',{name:'Tutor name'}),{target:{value:'Concept coach'}});
  expect(within(screen.getByLabelText('Tutor appearance preview')).getByRole('heading',{name:'Concept coach'})).toBeVisible();
  fireEvent.change(screen.getByRole('combobox',{name:'Teaching style'}),{target:{value:'guided'}});
  expect(screen.getByRole('combobox',{name:'Teaching style'})).toHaveValue('guided');
  const starters=screen.getByRole('textbox',{name:/Suggested questions/});
  fireEvent.change(starters,{target:{value:'Explain the mechanism\nGive a lesson example'}});
  fireEvent.blur(starters);
  expect(within(screen.getByLabelText('Tutor appearance preview')).getByText('Explain the mechanism')).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox',{name:'Show suggested questions'}));
  expect(within(screen.getByLabelText('Tutor appearance preview')).queryByText('Explain the mechanism')).not.toBeInTheDocument();
});

test('learner tutor uses published identity and starters and honors disabled read-aloud',async()=>{
  const fetcher=vi.fn().mockResolvedValue({ok:true,json:async()=>({answer:'A grounded explanation.'})});
  vi.stubGlobal('fetch',fetcher);
  render(<OnDemandAIQAModal isOpen projectId="lesson" onClose={()=>{}} onResumeVideo={()=>{}} currentTime={30} videoTitle="Lesson" videoDescription="" settings={{assistantName:'Concept coach',welcomeMessage:'Explore this concept together.',suggestedQuestions:['Explain the mechanism'],allowReadAloud:false}} />);
  expect(screen.getByText('Concept coach')).toBeVisible();
  expect(screen.getByText('Explore this concept together.')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Explain the mechanism'}));
  expect(await screen.findByText('A grounded explanation.')).toBeVisible();
  expect(screen.queryByRole('button',{name:'Read answer aloud'})).not.toBeInTheDocument();
  const body=JSON.parse(fetcher.mock.calls[0][1].body);
  expect(body).toMatchObject({question:'Explain the mechanism',projectId:'lesson',currentTime:30});
  expect(body).not.toHaveProperty('settings');
});
