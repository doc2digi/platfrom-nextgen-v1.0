import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { AppProviders } from '../../app/providers/AppProviders';
import type { InteractiveVideoProject } from '../../../../domain/src/project/types';

export function renderWithProviders(ui: ReactElement, options?: { projects?: InteractiveVideoProject[]; templates?: InteractiveVideoProject[] }) {
  return render(
    <AppProviders
      initialDemoAuthenticated
      initialDemoPersona="educator"
      initialProjects={options?.projects}
      initialTemplates={options?.templates}
    >
      {ui}
    </AppProviders>,
  );
}
