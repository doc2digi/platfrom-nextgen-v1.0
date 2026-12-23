import { useState, type PropsWithChildren } from 'react';
import { ProductFooter } from '../components/navigation/ProductFooter';
import { PublicHeader } from '../components/navigation/PublicHeader';
import { BrandAssetsModal } from '../../../../packages/legacy-shared/src/components/brand/BrandAssetsModal';

export function PublicMarketingLayout({ children }: PropsWithChildren) {
  const [showBrandAssets, setShowBrandAssets] = useState(false);
  return <div className="landing-screen shell shell-public">
    <PublicHeader />
    {children}
    <ProductFooter onOpenBrandAssets={() => setShowBrandAssets(true)} />
    <BrandAssetsModal isOpen={showBrandAssets} onClose={() => setShowBrandAssets(false)} />
  </div>;
}
