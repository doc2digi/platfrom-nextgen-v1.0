import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AcademyCourseCatalogue } from './AcademyCourseCatalogue';

describe('Academy empty course catalogue', () => {
  it('shows an empty state and a path to course authoring', () => {
    render(<AcademyCourseCatalogue/>);
    expect(screen.getByRole('heading', { name: 'Your course library is empty' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open Course Authoring Studio' })).toHaveAttribute('href', '/app/studio');
  });
  it('continues to show courses supplied by the published course library', () => {
    render(<AcademyCourseCatalogue discovery={<p>Published course results</p>}/>);
    expect(screen.getByText('Published course results')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Your course library is empty' })).not.toBeInTheDocument();
  });
});
