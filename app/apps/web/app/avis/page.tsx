import { AppBar } from '@/components/AppBar';
import { AvisSix } from '@/components/AvisSix';
export const metadata = { title: 'Envoyer un avis — Six', robots: 'noindex, nofollow' };
export default function Page() {
  return (
    <div className="app">
      <main className="screen">
        <AppBar page="reglages" titre="Envoyer un avis" />
        <AvisSix />
      </main>
    </div>
  );
}
