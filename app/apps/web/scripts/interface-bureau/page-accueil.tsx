'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Entrée de l'app dans l'interface embarquée de Six pour Windows (remplace app/page.tsx le temps de l'export) :
 * même règle que la page du serveur, appliquée dans la fenêtre. Une adresse avec des paramètres va dans Responsive,
 * sinon le Chat.
 */
export default function Page() {
  const router = useRouter();
  useEffect(() => {
    const qs = window.location.search;
    router.replace(qs.length > 1 ? `/responsive${qs}` : '/chat');
  }, [router]);
  return null;
}
