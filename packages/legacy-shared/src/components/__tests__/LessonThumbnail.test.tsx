import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { LessonThumbnail } from '../LessonThumbnail';
import { DEFAULT_LESSON_THUMBNAIL } from '../../../../domain/src/shared/helpers';

test('missing thumbnails show the default cover with the lesson title', () => {
  const view = render(<LessonThumbnail title="Introduction to ocean science" />);
  expect(view.container.querySelector('img')).toHaveAttribute('src', DEFAULT_LESSON_THUMBNAIL);
  expect(screen.getByText('Introduction to ocean science')).toBeVisible();
});

test('custom thumbnails omit the overlay and failed images fall back to a titled default', () => {
  const view = render(<LessonThumbnail src="https://example.com/custom.jpg" title="Safety training" alt="Safety cover" />);
  expect(screen.queryByText('Safety training')).not.toBeInTheDocument();
  fireEvent.error(screen.getByAltText('Safety cover'));
  expect(screen.getByAltText('Safety cover')).toHaveAttribute('src', DEFAULT_LESSON_THUMBNAIL);
  expect(screen.getByText('Safety training')).toBeVisible();
  view.rerender(<LessonThumbnail src="https://example.com/another.jpg" title="Safety training" />);
  expect(screen.queryByText('Safety training')).not.toBeInTheDocument();
});
