import React from 'react';
export function BrandLink({ product }: { product?: string }) {
  return (
    <a href="/">
      <strong>CogverseAI{product ? ' ' + product : ''}</strong>
    </a>
  );
}
