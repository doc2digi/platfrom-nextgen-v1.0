import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CodingPreferencesGate, CodingPreferencesProfile } from '../CodingPreferences';
import { readCodingPreferences, defaultCodingPreferences, type CodingPreferences } from '../../../../../packages/domain/src/coding/preferences';

const state = vi.hoisted(() => ({ profile: undefined as { codingPreferences: CodingPreferences } | undefined }));
vi.mock('../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { uid: 'learner', getIdToken: async () => 'token' }, userProfile: state.profile,
    accountAccess: { role: 'individual_learner' }, refreshAccountProfile: async () => null,
  }),
}));
beforeEach(() => { state.profile = undefined; });
afterEach(() => vi.unstubAllGlobals());


test('optional setup saves experience, language and learning approach without age or class', async () => {
 const fetch=vi.fn(async (_path,options:RequestInit)=>{state.profile={codingPreferences:JSON.parse(String(options.body))};return Response.json({preferences:state.profile.codingPreferences});});
 vi.stubGlobal('fetch',fetch);
 const user=userEvent.setup();
 const page=render(<CodingPreferencesGate>{value=><p>Preferences: {value.mode}</p>}</CodingPreferencesGate>);
 expect(screen.queryByRole('combobox',{name:/^(class|board|age)$/i})).not.toBeInTheDocument();
 await user.selectOptions(screen.getByLabelText('Python experience'),'Advanced');
 await user.selectOptions(screen.getByLabelText('Learning approach'),'explore');
 await user.selectOptions(screen.getByLabelText('Language'),'bn');
 await user.click(screen.getByRole('button',{name:'Save and continue'}));
 expect(await screen.findByText('Preferences: explore')).toBeVisible();
 expect(JSON.parse(fetch.mock.calls[0][1].body as string)).toEqual({...defaultCodingPreferences,level:'Advanced',mode:'explore',language:'bn'});
 page.unmount();render(<CodingPreferencesProfile/>);
 expect(screen.getByLabelText('Language')).toHaveValue('bn');
 expect(screen.getByLabelText('Learning approach')).toHaveValue('explore');
});
test('older profiles offer the new setup and can skip directly into exploration',async()=>{
 expect(readCodingPreferences({...defaultCodingPreferences,version:2})).toBeUndefined();
 state.profile={codingPreferences:{...defaultCodingPreferences,version:2} as unknown as CodingPreferences};
 const user=userEvent.setup();
 render(<CodingPreferencesGate>{value=><p>Open catalogue: {value.mode}</p>}</CodingPreferencesGate>);
 expect(screen.queryByText(/Open catalogue/)).not.toBeInTheDocument();
 await user.click(screen.getByRole('button',{name:'Skip setup and explore'}));
 expect(screen.getByText('Open catalogue: explore')).toBeVisible();
});
