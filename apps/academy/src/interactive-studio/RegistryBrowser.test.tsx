import {render,screen,fireEvent,within,waitFor,cleanup} from '@testing-library/react';
import {describe,it,expect,afterEach,vi} from 'vitest';
import InteractiveStudio from './InteractiveStudio';
import {InteractivePlayer} from './InteractivePlayer';
import {createDevAssetClient} from './devClient';
import {flagshipAssets,chapterFromPlan,draftFromChapters} from '../../../../packages/domain/src/interactive/flagship';
import {extendedVisualKinds} from '../../../../packages/contracts/interactiveAsset';
import {visualRegistry} from '../../../../packages/domain/src/interactive/registry';
afterEach(cleanup);
describe('P03.2 registry and new learner journeys',()=>{
 it('searches the registry, previews a model and creates a journey',async()=>{
  render(<InteractiveStudio demo client={createDevAssetClient()}/>);
  fireEvent.click(screen.getByRole('button',{name:'Explore visualization registry'}));
  const dialog=screen.getByRole('dialog',{name:'Visualization registry'});fireEvent.change(within(dialog).getByLabelText('Search visualizations'),{target:{value:'confusion'}});
  fireEvent.click(within(dialog).getByRole('button',{name:/Confusion matrix/}));await within(dialog).findByRole('table');
  fireEvent.click(within(dialog).getByRole('button',{name:'Create journey with this visualization'}));
  await screen.findByRole('button',{name:'Save draft'});expect(screen.getByLabelText('Chapter title')).toHaveValue('Confusion matrix');
 });
 it('shares regression training steps across views and allows resetting independent state',async()=>{
  render(<InteractivePlayer definition={flagshipAssets.find(a=>a.key==='regression')!.definition}/>);
  await screen.findByRole('heading',{name:'Move down the loss landscape'});
  fireEvent.click(screen.getByRole('button',{name:'Next chapter'}));
  const step=await screen.findByRole('button',{name:/Train one step/});fireEvent.click(step);fireEvent.click(step);
  await screen.findByText('Step 2 / 40');fireEvent.click(screen.getByRole('button',{name:'Next chapter'}));await screen.findByText('Step 2 / 40');
  fireEvent.click(screen.getByRole('button',{name:'Reset training'}));await screen.findByText('Step 0 / 40');
 });
 it('shows shared controls once for two visualizations of the same model in one chapter',async()=>{
  const chapter=chapterFromPlan({title:'Train',description:'Compare line and loss',visuals:['regression-fit','regression-loss']},'train');
  const def=draftFromChapters('Regression','Train','AI','College','Understand loss',[chapter]);
  render(<InteractivePlayer definition={def}/>);const train=await screen.findByRole('button',{name:/Train one step/});expect(screen.getAllByRole('button',{name:/Train one step/})).toHaveLength(1);
  fireEvent.click(train);await screen.findByText('Step 1 / 40');expect(screen.getByText('Loss during training')).toBeInTheDocument();
 });
 it('keeps successful generated chapters when another fails and preserves suggested model defaults',async()=>{
  const client=createDevAssetClient();client.plan=async()=>({title:'Fit a line',description:'Learn regression',chapters:[{title:'Fit',description:'Fit line',visuals:['regression-fit']},{title:'Loss',description:'Observe loss',visuals:['regression-loss']}],models:{regression:{dataset:1,rate:.2,iterations:0}}});
  let failed=false;client.generateChapter=vi.fn(async({chapter})=>{if(chapter.title==='Loss'&&!failed){failed=true;throw Error('Temporary error');}return chapterFromPlan(chapter,'generated-chapter');});
  render(<InteractiveStudio demo client={client}/>);fireEvent.click(screen.getByRole('button',{name:'Create a learning journey'}));fireEvent.click(screen.getByRole('button',{name:/How an LLM Reads a Sentence College beginners/}));fireEvent.click(screen.getByRole('button',{name:'Suggest chapters'}));await screen.findByRole('heading',{name:'Fit a line'});
  fireEvent.click(screen.getByRole('button',{name:'Generate selected chapters'}));await screen.findByText('Temporary error');expect(screen.getByRole('button',{name:'Open in editor'})).toBeDisabled();fireEvent.click(screen.getByRole('button',{name:'Retry'}));const open=screen.getByRole('button',{name:'Open in editor'});await waitFor(()=>expect(open).toBeEnabled());fireEvent.click(open);expect(client.generateChapter).toHaveBeenCalledTimes(3);
  fireEvent.click(await screen.findByRole('button',{name:'Save draft'}));await screen.findByText('Draft saved.');const item=(await client.list()).items[0];expect((await client.get(item.id)).definition.models.regression).toEqual({dataset:1,rate:.2,iterations:0});
 });
 it('every extended visual renders its reviewed output in the actual unified runtime',async()=>{
  for(const kind of extendedVisualKinds){
   const v=visualRegistry[kind],def=draftFromChapters(v.label,v.description,'Test','Learner',v.description,[chapterFromPlan({title:v.label,description:v.description,visuals:[kind]},'sample')]);
   const rendered=render(<InteractivePlayer definition={def}/>);
   await waitFor(()=>expect(rendered.container.querySelector('.xv-title')).not.toBeNull());
   expect(rendered.queryByRole('alert')).not.toBeInTheDocument();rendered.unmount();
  }
 },20000);
});
