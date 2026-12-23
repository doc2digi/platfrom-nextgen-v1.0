import React from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { useAuth } from '../../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../../packages/legacy-shared/src/app/providers/RouterProvider';

export function HomeHero({ showCreateButton = true }: { showCreateButton?: boolean }) {
  const { displayName, persona, accountAccess } = useAuth();
  const { navigate } = useRouter();

  const firstName = displayName ? displayName.split(' ')[0] : 'Creator';
  const workspaceLabel = accountAccess.scope === 'organization'
    ? 'Organization workspace'
    : accountAccess.scope === 'platform'
      ? 'Platform workspace'
      : 'Personal workspace';
  const roleLabel = accountAccess.effectiveRole.replaceAll('_', ' ');

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return 'Good morning';
    if (hour >= 12 && hour < 17) return 'Good afternoon';
    if (hour >= 17 && hour < 22) return 'Good evening';
    return 'Welcome back';
  };

  const getWelcomeSubtitle = () => {
    switch (persona) {
      case 'corporate':
        return 'Build interactive compliance training, scenario quizzes, and skill checks in minutes.';
      case 'student':
        return 'Review interactive video lectures, practice checkpoints, and reinforce your learning.';
      case 'educator':
      default:
        return 'Transform videos into interactive lessons with AI checkpoints, notes, and learner-ready publishing.';
    }
  };

  return (
    <header className="creator-home__hero">
      <div className="creator-home__hero-content">
        <div className="creator-home__hero-badge">
          <Sparkles size={13} className="creator-home__hero-badge-icon" />
          <span>Studio dashboard</span>
        </div>
        <h1>
          {getGreeting()}, <span className="creator-home__hero-name">{firstName}</span>
        </h1>
        <p className="creator-home__hero-subtitle">{getWelcomeSubtitle()}</p>
        <span className="creator-home__workspace-label">{workspaceLabel} · {roleLabel}</span>
      </div>
      {showCreateButton && <button
        className="creator-home__hero-cta"
        type="button"
        onClick={() => navigate('/app/projects/new/source')}
      >
        <Plus className="creator-home__hero-cta-icon" />
        <span>Create interactive lesson</span>
      </button>}
    </header>
  );
}
