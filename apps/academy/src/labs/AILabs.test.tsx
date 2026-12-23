import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AILabs from './AILabs';
import {createDevAssetClient} from '../interactive-studio/devClient';
import {flagshipAssets} from '../../../../packages/domain/src/interactive/flagship';

describe('AI Labs published catalogue', () => {
  it('shows the published-assets empty state without a legacy player', async () => {
    render(<AILabs client={createDevAssetClient()}/>);
    expect(screen.getByRole('heading', { name: 'AI Labs' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'No learning labs are published yet' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
  it('lists published assets, while unpublished drafts stay out of the catalogue',async()=>{
    const client=createDevAssetClient();
    const a=await client.create(flagshipAssets[0].definition,'private note');
    await client.create(flagshipAssets[1].definition,'unpublished');
    await client.publish(a.id,a.draftRevision,'platform');
    render(<AILabs client={client}/>);
    expect(await screen.findByRole('heading',{name:'How an LLM Reads a Sentence'})).toBeInTheDocument();
    expect(screen.queryByRole('heading',{name:'Tokenizer Playground'})).not.toBeInTheDocument();
  });
});
