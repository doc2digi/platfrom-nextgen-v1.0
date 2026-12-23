import {render,screen,fireEvent,waitFor,within,cleanup} from '@testing-library/react';
import {describe,it,expect,afterEach} from 'vitest';
import InteractiveStudio from './InteractiveStudio';
import {createDevAssetClient} from './devClient';
import {InteractivePlayer} from './InteractivePlayer';
import {flagshipAssets} from '../../../../packages/domain/src/interactive/flagship';
afterEach(cleanup);
describe('P03.1 teacher and learner UX',()=>{
 it('creates a reviewed plan from a topic, generates chapters, edits and publishes',async()=>{
  const client=createDevAssetClient();render(<InteractiveStudio demo client={client} canSharePlatform/>);
  fireEvent.click(screen.getByRole('button',{name:'Create a learning journey'}));
  fireEvent.click(screen.getByRole('button',{name:/How an LLM Reads a Sentence College beginners/}));
  fireEvent.click(screen.getByRole('button',{name:'Suggest chapters'}));
  await screen.findByRole('heading',{name:'How an LLM Reads a Sentence'});
  fireEvent.click(screen.getByRole('button',{name:'Generate selected chapters'}));
  const open=screen.getByRole('button',{name:'Open in editor'});await waitFor(()=>expect(open).toBeEnabled());fireEvent.click(open);
  await screen.findByRole('button',{name:'Save draft'});
  fireEvent.change(screen.getByLabelText('Chapter title'),{target:{value:'From words to a model'}});
  fireEvent.click(screen.getByRole('button',{name:'Add chapter'}));expect(screen.getByLabelText('Chapter title')).toHaveValue('New chapter');
  fireEvent.click(screen.getByRole('button',{name:'Visuals'}));fireEvent.change(screen.getByLabelText('Visual type'),{target:{value:'rectangle-area'}});
  fireEvent.click(screen.getByRole('button',{name:'Add visualization'}));
  fireEvent.click(screen.getByRole('button',{name:'Save draft'}));await screen.findByText('Draft saved.');
  const saved=(await client.list()).items[0];const stored=await client.get(saved.id);
  expect(stored.definition.chapters).toHaveLength(8);expect(stored.definition.chapters[0].title).toBe('From words to a model');expect(stored.definition.models).toHaveProperty('rectangle-area');
  fireEvent.click(screen.getByRole('button',{name:'Publish review'}));fireEvent.click(screen.getByRole('checkbox',{name:/I reviewed every chapter/}));fireEvent.click(screen.getByRole('button',{name:'Publish revision'}));await screen.findByText('Revision 1 created');expect((await client.catalogue()).items).toHaveLength(1);
 });
 it('shares edited tokens across learner visuals and advances with a formative check',async()=>{
  render(<InteractivePlayer definition={flagshipAssets[0].definition}/>);
  await screen.findByRole('heading',{name:'From sentence to prediction'});
  const next=()=>fireEvent.click(screen.getByRole('button',{name:'Next chapter'}));
  next();const text=await screen.findByLabelText('Your sentence');fireEvent.change(text,{target:{value:'AI engineers learn'}});next();await screen.findByText('engine',{exact:true});next();await screen.findByRole('table');next();
  fireEvent.click(screen.getByRole('button',{name:'Generate next token'}));next();fireEvent.click(screen.getByRole('button',{name:'Generate next token'}));next();fireEvent.click(screen.getByRole('button',{name:/A probability distribution over the next token/}));fireEvent.click(screen.getByRole('button',{name:'Finish'}));await screen.findByText(/Journey complete!/);
 });
 it('allows junior learners to label, train and test across chapters',async()=>{
  render(<InteractivePlayer definition={flagshipAssets.find(a=>a.key==='machines')!.definition}/>);
  await screen.findByRole('heading',{name:'Meet your fruit detective'});
  const next=()=>fireEvent.click(screen.getByRole('button',{name:'Next chapter'}));next();
  const apples=await screen.findAllByRole('button',{name:'Apple'}),bananas=screen.getAllByRole('button',{name:'Banana'});for(let i=0;i<3;i++)fireEvent.click(apples[i]);for(let i=3;i<6;i++)fireEvent.click(bananas[i]);next();
  const train=await screen.findByRole('button',{name:'Train machine'});expect(train).toBeEnabled();fireEvent.click(train);next();await screen.findByText('Correct!',{exact:true});fireEvent.change(screen.getByLabelText('Choose a new fruit'),{target:{value:'1'}});await screen.findByText('Correct!',{exact:true});
 });
});
