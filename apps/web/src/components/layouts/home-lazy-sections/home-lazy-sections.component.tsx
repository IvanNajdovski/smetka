'use client';

import dynamic from 'next/dynamic';

import { LazySection } from '@/components/layouts/lazy-section/lazy-section.component';
import { PRODUCTS_PROMOTIONS_HASH } from '@/components/layouts/products-section/products-section.constants';

// the products tabs and the brand spotlight load their code only when
// reached (ssr: false: they fetch in the browser anyway, so the server drew
// only skeletons for them)
const ProductsSection = dynamic(
  () => import('@/components/layouts/products-section/products-section.component').then((m) => m.ProductsSection),
  { ssr: false, loading: () => <div aria-hidden className="min-h-screen" /> },
);
const BrandSpotlight = dynamic(
  () => import('@/components/layouts/brand-spotlight/brand-spotlight.component').then((m) => m.BrandSpotlight),
  { ssr: false, loading: () => <div aria-hidden className="min-h-screen" /> },
);

export const HomeLazySections = () => (
  <>
    <LazySection anchorId={PRODUCTS_PROMOTIONS_HASH}>
      <ProductsSection />
    </LazySection>
    <LazySection anchorId="top-brands-heading">
      <BrandSpotlight />
    </LazySection>
  </>
);
