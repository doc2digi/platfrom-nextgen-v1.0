export const products = {
  vlearn: 'https://vlearn.cogverseai.com',
  academy: 'https://academy.cogverseai.com',
} as const;
export type Product = keyof typeof products;
export const authOrigin = 'https://auth.cogverseai.com';
export function isProduct(value: unknown): value is Product {
  return value === 'vlearn' || value === 'academy';
}
