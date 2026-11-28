'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { ecouterChats, lireChats } from '@/lib/seven-chats';
import { versionsDe } from '@/lib/artefacts';
import { STYLES_SITE } from '@/lib/styles-site';
import { THEMES } from '@/lib/presentation';
export default function Page() {
  const [chats, setChats] = useState<ReturnType<typeof lireChats>>([]);
  useEffect(() => {
    const lire = () => setChats(lireChats());
    lire();
    return ecouterChats(lire);
  }, []);
  const fichiers = chats.flatMap((c) =>
    Array.from(
      new Set([
        ...versionsDe(
          c.messages.filter((m) => m.role === 'assistant').map((m) => m.content),
        ).keys(),
        ...c.messages.flatMap((m) => m.fichiers ?? []),
      ]),
      (nom) => ({
        nom,
        id: c.id,
        titre: c.titre,
        base: c.mode === 'sixtouch' ? '/cosinus' : '/chat',
      }),
    ),
  );
  return (
    <div className="app">
      <main className="screen">
        <AppBar page="artefacts" titre="Artéfacts" />
        <section className="catalogue-six">
          <h1>Artéfacts</h1>
          <h2>Modèles de sites web</h2>
          <div className="catalogue-grille">
            {STYLES_SITE.map((style) => (
              <Link href={{ pathname: '/chat', query: { modeleSite: style.id } }} key={style.id}>
                <span>
                  <strong>{style.nom}</strong>
                  <small>
                    {style.pour}
                    {style.source ? ` · ${style.source.auteur} (Figma)` : ''}
                  </small>
                </span>
              </Link>
            ))}
          </div>
          <details>
            <summary>Thèmes PowerPoint</summary>
            <div className="catalogue-grille">
              {THEMES.map((theme) => (
                <Link href={{ pathname: '/chat', query: { themePptx: theme.id } }} key={theme.id}>
                  {theme.nom}
                </Link>
              ))}
            </div>
          </details>
          <h2>Fichiers de vos discussions</h2>
          {fichiers.length ? (
            <div className="catalogue-grille">
              {fichiers.map((f) => (
                <Link href={f.base + '?c=' + encodeURIComponent(f.id)} key={f.id + ':' + f.nom}>
                  <span>
                    <strong>{f.nom}</strong>
                    <small>{f.titre}</small>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p>Aucun artéfact dans vos discussions.</p>
          )}
        </section>
      </main>
    </div>
  );
}
