import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Visual } from './components';
import type { Element, Scene } from './engine';

it('updates the same SVG group when seeking and renders keyed streaming lines', () => {
  const element: Element = {
    id: 'response',
    type: 'StreamingText',
    labels: ['Solar panels', 'convert sunlight'],
    opacity: 0,
    start: 1,
    effectDuration: 2,
  };
  const scene: Scene = {
    title: 'Generate',
    description: 'Generate a response',
    duration: 3,
    elements: [element],
    actions: [{ target: element.id, at: 1, duration: 1, to: { opacity: 1, x: 20 } }],
  };
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const frame = (time: number) => <svg><Visual e={element} s={scene} t={time}/></svg>;
    const { container, rerender } = render(frame(0));
    const group = container.querySelector('g');
    expect(group).toHaveAttribute('opacity', '0');

    rerender(frame(3));
    expect(container.querySelector('g')).toBe(group);
    expect(group).toHaveAttribute('opacity', '1');
    expect(group).toHaveStyle({ transform: 'translate(20px, 0px) scale(1) rotate(0deg)' });
    expect([...container.querySelectorAll('text')].map(line => line.textContent)).toEqual(element.labels);

    rerender(frame(0));
    expect(group).toHaveAttribute('opacity', '0');
    expect(consoleError).not.toHaveBeenCalled();
  } finally {
    consoleError.mockRestore();
  }
});
