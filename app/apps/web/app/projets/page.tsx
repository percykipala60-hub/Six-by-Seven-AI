import { Suspense } from 'react';
import { TravailSelonAdresse } from '@/components/Travail';
export const metadata = { title: 'Projets — Six', robots: 'noindex, nofollow' };
export default function Page() {
  return (
    <div className="app">
      <Suspense fallback={null}>
        <TravailSelonAdresse onglet="projets" />
      </Suspense>
    </div>
  );
}
