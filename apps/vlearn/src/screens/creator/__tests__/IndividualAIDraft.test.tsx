import { fireEvent,render,screen,waitFor,within } from '@testing-library/react';
import { afterEach,beforeEach,expect,test,vi } from 'vitest';
import { webcrypto } from 'node:crypto';
const mocks=vi.hoisted(()=>({refresh:vi.fn().mockResolvedValue(0)}));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider',()=>({useAuth:()=>({user:{uid:'creator',getIdToken:async()=> 'token'},refreshCredits:mocks.refresh})}));
import { InteractionEditorModal } from '../components/editor/InteractionEditorModal';
const props={projectId:'saved-project',isOpen:true,onClose:vi.fn(),onSave:vi.fn(),currentVideoTime:10,videoTitle:'Lesson',videoDuration:120,transcript:[{id:'caption',startTime:0,endTime:60,text:'The lesson teaches this grounded concept.'}]};
const draft={id:'draft',timestamp:10,type:'multiple-choice',title:'Draft',question:'Generated grounded question',options:[{id:'a',text:'One',isCorrect:true},{id:'b',text:'Two',isCorrect:false},{id:'c',text:'Three',isCorrect:false}]};
const structuredActivity={id:'saved-activity',timestamp:10,type:'matching' as const,title:'Original title',pauseVideo:true,x:50,y:50,prompt:'Match the concepts',items:[{id:'a',text:'Input',targetId:'x'},{id:'b',text:'Output',targetId:'y'}],targets:[{id:'x',text:'Enters the system'},{id:'y',text:'Leaves the system'}]};
let fetcher:ReturnType<typeof vi.fn>;
beforeEach(()=>{localStorage.clear();mocks.refresh.mockClear();fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);vi.stubGlobal('crypto',webcrypto);});
afterEach(()=>vi.unstubAllGlobals());

test('editing structured content preserves changes to checkpoint metadata and keys',()=>{
  const save=vi.fn();
  render(<InteractionEditorModal {...props} initialInteraction={structuredActivity} onSave={save} />);
  fireEvent.change(screen.getByDisplayValue('Original title'),{target:{value:'Edited title'}});
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({id:'saved-activity',title:'Edited title',items:structuredActivity.items,targets:structuredActivity.targets}));
});

test('new structured authoring starts empty and blocks incomplete keys',()=>{
  const save=vi.fn();
  render(<InteractionEditorModal {...props} onSave={save} />);
  fireEvent.click(screen.getByRole('button',{name:'Matching'}));
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('Write an activity prompt');
  fireEvent.change(screen.getByLabelText('Activity prompt'),{target:{value:'Match each term'}});
  fireEvent.change(screen.getByLabelText('Target 1'),{target:{value:'Enters'}});
  fireEvent.change(screen.getByLabelText('Target 2'),{target:{value:'Leaves'}});
  fireEvent.change(screen.getByLabelText('Item 1'),{target:{value:'Input'}});
  fireEvent.change(screen.getByLabelText('Item 2'),{target:{value:'Output'}});
  const first=screen.getByLabelText('Correct target for item 1') as HTMLSelectElement;
  const second=screen.getByLabelText('Correct target for item 2') as HTMLSelectElement;
  fireEvent.change(first,{target:{value:first.options[1].value}});
  fireEvent.change(second,{target:{value:second.options[2].value}});
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({type:'matching',pauseVideo:true,prompt:'Match each term',items:expect.arrayContaining([expect.objectContaining({text:'Input'}),expect.objectContaining({text:'Output'})])}));
});

test('structured AI Write populates keys without overwriting the saved interaction id',async()=>{
  fetcher.mockResolvedValue({ok:true,json:async()=>({interaction:{...structuredActivity,id:'generated-draft',prompt:'AI matching prompt'}})});
  const save=vi.fn();
  render(<InteractionEditorModal {...props} initialInteraction={structuredActivity} onSave={save} />);
  fireEvent.click(screen.getByRole('button',{name:'AI Write (1 credit)'}));
  expect(await screen.findByDisplayValue('AI matching prompt')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({id:'saved-activity',type:'matching',prompt:'AI matching prompt'}));
});

test('individual AI Write resumes the same request after a lost response and remount',async()=>{
  fetcher.mockRejectedValueOnce(new Error('Connection lost')).mockResolvedValueOnce({ok:true,json:async()=>({interaction:draft,contextRange:{startTime:0,endTime:60}})});
  const first=render(<InteractionEditorModal {...props}/>);
  fireEvent.click(screen.getByRole('button',{name:'AI Write (1 credit)'}));
  expect(await screen.findByText('Connection lost')).toBeVisible();
  const key=fetcher.mock.calls[0][1].headers['Idempotency-Key'];
  first.unmount();render(<InteractionEditorModal {...props}/>);
  fireEvent.click(screen.getByRole('button',{name:'AI Write (1 credit)'}));
  expect(await screen.findByDisplayValue('Generated grounded question')).toBeVisible();
  expect(fetcher.mock.calls[1][1].headers['Idempotency-Key']).toBe(key);
  await waitFor(()=>expect(mocks.refresh).toHaveBeenCalledOnce());
  expect(Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(key=>key?.startsWith('vlearn:ai-write:'))).toEqual([]);
});

test('normalized prediction prompts, outcomes and expected options survive AI review and saving',async()=>{
  const prediction:any={id:'prediction',type:'prediction-pause',timestamp:10,title:'Prediction',prompt:'Original prediction',options:[{id:'a',text:'Original outcome',isExpectedOutcome:true},{id:'b',text:'Alternative'}],revealMode:'at-reveal-timestamp',revealTimestamp:30,revealMessage:'Original reveal'};
  const generated={...prediction,prompt:'What happens next?',revealMessage:'The process finishes.',allowConfidence:true};
  fetcher.mockResolvedValue({ok:true,json:async()=>({interaction:generated})});
  const save=vi.fn();render(<InteractionEditorModal {...props} initialInteraction={prediction} onSave={save}/>);
  expect(screen.getByDisplayValue('Original prediction')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'AI Write (1 credit)'}));
  expect(await screen.findByDisplayValue('What happens next?')).toBeVisible();
  await waitFor(()=>expect(screen.getByRole('button',{name:'Save Checkpoint'})).toBeEnabled());
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({prompt:'What happens next?',revealMessage:'The process finishes.',allowConfidence:true,options:expect.arrayContaining([expect.objectContaining({id:'a',isExpectedOutcome:true})])}));
});
test('normalized fill-blank answers survive AI review and saving',async()=>{
  const blank:any={id:'blank',type:'fill-blank',timestamp:10,title:'Blank',question:'Fill the blank',templateText:'Learn [HTML].',correctAnswers:['HTML'],caseSensitive:false};
  fetcher.mockResolvedValue({ok:true,json:async()=>({interaction:{...blank,templateText:'Understand the [_____].',correctAnswers:['concept', 'idea'],caseSensitive:true}})});
  const save=vi.fn();render(<InteractionEditorModal {...props} initialInteraction={blank} onSave={save}/>);
  fireEvent.click(screen.getByRole('button',{name:'AI Write (1 credit)'}));
  expect(await screen.findByDisplayValue('Understand the [_____].')).toBeVisible();
  await waitFor(()=>expect(screen.getByRole('button',{name:'Save Checkpoint'})).toBeEnabled());
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({templateText:'Understand the [_____].',correctAnswers:['concept', 'idea'],caseSensitive:true}));
});


test.each(['multiple-choice','true-false','popup-text','hotspot','confidence-answer','concept-check','prediction-pause','sticky-note','spot-the-mistake','code'])( '%s does not display fill-blank answers', type => {
  render(<InteractionEditorModal {...props} initialInteraction={{...draft,type} as any} />);
  expect(screen.queryByText('Correct answer(s)')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Correct answers')).not.toBeInTheDocument();
});

test('fill-blank edits preserve all accepted alternatives and hide legacy answers in the passage', () => {
  const save=vi.fn();
  render(<InteractionEditorModal {...props} onSave={save} initialInteraction={{id:'blank',type:'fill-blank',timestamp:10,templateText:'Learn [HTML].',correctAnswers:['HTML','HyperText Markup Language']} as any} />);
  expect(screen.getByLabelText('Correct answers')).toHaveValue('HTML, HyperText Markup Language');
  expect(screen.getByDisplayValue('Learn [_____].')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({templateText:'Learn [_____].',correctAnswers:['HTML','HyperText Markup Language']}));
});

test('fill-blank cannot save a placeholder without an actual accepted answer', () => {
  const save=vi.fn();
  render(<InteractionEditorModal {...props} onSave={save} initialInteraction={{id:'blank',type:'fill-blank',timestamp:10,templateText:'Learn [_____].',correctAnswers:[]} as any} />);
  fireEvent.change(screen.getByLabelText('Correct answers'),{target:{value:''}});
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByText('Enter at least one correct answer for the blank.')).toBeVisible();
});

test('true-false edits update the statement used by the learner', () => {
  const save=vi.fn();
  render(<InteractionEditorModal {...props} onSave={save} initialInteraction={{id:'tf',type:'true-false',timestamp:10,question:'Old question',statement:'Visible statement',isTrue:false} as any} />);
  fireEvent.change(screen.getByDisplayValue('Visible statement'),{target:{value:'Updated statement'}});
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({question:'Updated statement',statement:'Updated statement',isTrue:false}));
});

test('AI follow-ups populate practice settings without replacing the main checkpoint', async () => {
  const questions = ['beginner','beginner','intermediate','intermediate','advanced','advanced'].map((difficulty,index) => ({id:`practice-${index}`,concept:'concept',difficulty,question:`Follow-up ${index}`,hint:'Think about the lesson',explanation:'The concept explains this',options:[{id:'a',text:'Correct',isCorrect:true},{id:'b',text:'Other',isCorrect:false}]}));
  fetcher.mockResolvedValue({ok:true,json:async()=>({interaction:{...draft,question:'Replacement main question',conceptTags:['concept'],difficulty:'intermediate',adaptivePractice:{enabled:true,hint:'Starting hint',questions}}})});
  const save=vi.fn();
  render(<InteractionEditorModal {...props} onSave={save} initialInteraction={draft as any} />);
  fireEvent.click(screen.getByRole('checkbox',{name:'Enable adaptive practice (ungraded)'}));
  fireEvent.click(screen.getByRole('button',{name:'AI Write follow-ups (1 credit)'}));
  expect(await screen.findByDisplayValue('Follow-up 5')).toBeVisible();
  expect(screen.getByDisplayValue('Generated grounded question')).toBeVisible();
  expect(screen.queryByDisplayValue('Replacement main question')).not.toBeInTheDocument();
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({adaptivePractice:true,practiceFocus:'Generated grounded question'});
  await waitFor(()=>expect(screen.getByRole('button',{name:'Save Checkpoint'})).toBeEnabled());
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({question:'Generated grounded question',adaptivePractice:expect.objectContaining({enabled:true,questions}),contributesToScore:false,points:0}));
});

test('manual editor saves a visual review-and-return route with a separate retry question', () => {
  const save=vi.fn();
  const retry:any={...draft,id:'fresh',timestamp:70,title:'Fresh retry'};
  render(<InteractionEditorModal {...props} initialInteraction={draft as any} interactions={[draft as any,retry]} onSave={save} />);
  fireEvent.click(screen.getByRole('checkbox',{name:'Enable video branching'}));
  fireEvent.click(screen.getByRole('button',{name:'Add answer path'}));
  fireEvent.change(screen.getByRole('combobox',{name:'Retry question for route 1'}),{target:{value:'fresh'}});
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({id:'draft',videoBranching:expect.objectContaining({enabled:true,routes:[expect.objectContaining({condition:'incorrect',action:'review',retryInteractionId:'fresh',startTime:0,endTime:9,returnTime:10.1})]})}));
});

test('manual authoring saves a question image and visual choices without changing the correct answer',()=>{
  const save=vi.fn();
  render(<InteractionEditorModal {...props} initialInteraction={draft as any} onSave={save} />);
  const media=within(screen.getByRole('group',{name:'Question media'}));
  fireEvent.click(media.getByRole('button',{name:'Add image, audio, or video'}));
  fireEvent.change(media.getByRole('textbox',{name:'Direct media URL'}),{target:{value:'https://example.com/diagram.png'}});
  fireEvent.change(media.getByRole('textbox',{name:'Image description (required)'}),{target:{value:'A diagram of the lesson concept.'}});
  fireEvent.click(screen.getByText('Image for option 1'));
  const option=within(screen.getByRole('group',{name:'Option 1 image'}));
  fireEvent.click(option.getByRole('button',{name:'Add image'}));
  fireEvent.change(option.getByRole('textbox',{name:'Direct media URL'}),{target:{value:'https://example.com/answer.png'}});
  fireEvent.change(option.getByRole('textbox',{name:'Image description (required)'}),{target:{value:'A graph for the first option.'}});
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({media:expect.objectContaining({url:'https://example.com/diagram.png'}),options:expect.arrayContaining([expect.objectContaining({id:'a',isCorrect:true,media:expect.objectContaining({url:'https://example.com/answer.png'})})])}));
});

test('an attached listening clip pauses the lesson even if the original question did not',()=>{
  const save=vi.fn();
  render(<InteractionEditorModal {...props} initialInteraction={{...draft,pauseVideo:false} as any} onSave={save} />);
  const media=within(screen.getByRole('group',{name:'Question media'}));
  fireEvent.click(media.getByRole('button',{name:'Add image, audio, or video'}));
  fireEvent.change(media.getByRole('combobox',{name:'Media type'}),{target:{value:'audio'}});
  fireEvent.change(media.getByRole('textbox',{name:'Direct media URL'}),{target:{value:'https://example.com/listening.mp3'}});
  fireEvent.change(media.getByRole('textbox',{name:'Text equivalent / transcript (required)'}),{target:{value:'A speaker explains the core concept.'}});
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({pauseVideo:true,media:expect.objectContaining({kind:'audio'})}));
});

test('an author can position a mistake region by clicking its image',()=>{
  const save=vi.fn();
  const image={kind:'image',url:'https://example.com/scene.png',description:'A scene with a cable and a switch.'};
  render(<InteractionEditorModal {...props} initialInteraction={{...draft,type:'spot-the-mistake',media:image,instruction:'Find the hazard',hotspots:[{id:'region',x:20,y:20,label:'The cable',correct:true,feedback:'Exposed cable'}]} as any} onSave={save} />);
  const preview=screen.getByRole('button',{name:'Place selected mistake region on image'});
  vi.spyOn(preview,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:200,height:100,right:200,bottom:100,x:0,y:0,toJSON:()=>({})});
  fireEvent.click(preview,{clientX:150,clientY:25});
  fireEvent.click(screen.getByRole('button',{name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({media:image,hotspots:[expect.objectContaining({id:'region',x:75,y:25,label:'The cable'})]}));
});


test('checkpoint grading loads saved points and persists an edited weight', () => {
  const save = vi.fn();
  render(<InteractionEditorModal {...props} onSave={save} initialInteraction={{...structuredActivity, contributesToScore:true, points:3}} />);
  expect(screen.getByRole('checkbox', {name:'Include in lesson score.'})).toBeChecked();
  expect(screen.getByRole('spinbutton', {name:'Points'})).toHaveValue(3);
  fireEvent.change(screen.getByRole('spinbutton', {name:'Points'}), {target:{value:'5'}});
  fireEvent.click(screen.getByRole('button', {name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({contributesToScore:true, points:5}));
});

test('checkpoint grading rejects invalid points and can be disabled', () => {
  const save = vi.fn();
  render(<InteractionEditorModal {...props} onSave={save} initialInteraction={structuredActivity} />);
  expect(screen.getByRole('spinbutton', {name:'Points'})).toHaveValue(1);
  fireEvent.change(screen.getByRole('spinbutton', {name:'Points'}), {target:{value:'0'}});
  fireEvent.click(screen.getByRole('button', {name:'Save Checkpoint'}));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('Enter points greater than zero');
  fireEvent.click(screen.getByRole('checkbox', {name:'Include in lesson score.'}));
  expect(screen.queryByRole('spinbutton', {name:'Points'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({contributesToScore:false, points:0}));
});

test('previously ungraded checkpoints can be enabled with a valid default weight', () => {
  const save = vi.fn();
  render(<InteractionEditorModal {...props} onSave={save} initialInteraction={{...structuredActivity, contributesToScore:false, points:0}} />);
  expect(screen.getByRole('checkbox', {name:'Include in lesson score.'})).not.toBeChecked();
  fireEvent.click(screen.getByRole('checkbox', {name:'Include in lesson score.'}));
  expect(screen.getByRole('spinbutton', {name:'Points'})).toHaveValue(1);
  fireEvent.click(screen.getByRole('button', {name:'Save Checkpoint'}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({contributesToScore:true, points:1}));
});
