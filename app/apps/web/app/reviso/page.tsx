import { Suspense } from 'react';
import { Reviso } from '@/components/Reviso';
export const metadata = { title: 'Reviso — Six', robots: 'noindex, nofollow' };
export default function Page() {
  return (
    <div className="app">
      <Suspense fallback={null}>
        <Reviso />
      </Suspense>
    </div>
  );
}
