import type { PropsWithChildren } from 'react';
import { AuthProvider } from './AuthProvider';
import { ProjectProvider } from './ProjectProvider';
import { RouterProvider } from './RouterProvider';
import { ThemeProvider } from './ThemeProvider';
import type { InteractiveVideoProject, UserPersona } from '../../../../domain/src/project/types';

export function AppProviders({
  children,
  initialDemoAuthenticated = false,
  initialDemoPersona = 'educator',
  initialProjects = [],
  initialTemplates = [],
}: PropsWithChildren<{
  initialDemoAuthenticated?: boolean;
  initialDemoPersona?: UserPersona;
  initialProjects?: InteractiveVideoProject[];
  initialTemplates?: InteractiveVideoProject[];
}>) {
  return (
    <ThemeProvider>
      <RouterProvider>
        <AuthProvider
          initialDemoAuthenticated={initialDemoAuthenticated}
          initialDemoPersona={initialDemoPersona}
        >
          <ProjectProvider initialProjects={initialProjects} initialTemplates={initialTemplates}>
            {children}
          </ProjectProvider>
        </AuthProvider>
      </RouterProvider>
    </ThemeProvider>
  );
}
