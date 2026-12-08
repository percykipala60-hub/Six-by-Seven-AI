import { Suspense } from 'react';
import { TravailSelonAdresse } from '@/components/Travail';
export const metadata = { title: 'Tâches planifiées — Six', robots: 'noindex, nofollow' };
export default function Page() {
  return (
    <div className="app">
      <Suspense fallback={null}>
        <TravailSelonAdresse onglet="taches" />
      </Suspense>
    </div>
  );
}
