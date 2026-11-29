'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { Icon } from '@/components/Icon';
import { ecouterChats, lireChats } from '@/lib/seven-chats';
import { versionsDe } from '@/lib/artefacts';
import { STYLES_SITE } from '@/lib/styles-site';
import { THEMES } from '@/lib/presentation';
import { CREATIONS_ARTEFACTS } from '@/lib/creation-artefacts';
import styles from './catalogue.module.css';
import { ApercuModele } from './ApercuModele';
export default function Page() {
  const [chats, setChats] = useState<ReturnType<typeof lireChats>>([]);
  const [filtre, setFiltre] = useState<'tout' | 'modeles' | 'fichiers'>('tout');
  const [recherche, setRecherche] = useState('');
  const q = recherche.trim().toLocaleLowerCase('fr');
  const correspond = (texte: string) => texte.toLocaleLowerCase('fr').includes(q);
  useEffect(() => {
    const lire = () => setChats(lireChats());
    lire();
    return ecouterChats(lire);
  }, []);
  const fichiers = chats
    .flatMap((c) =>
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
    )
    .filter((f) => correspond(`${f.nom} ${f.titre}`));
  return (
    <div className={`app ${styles.app}`}>
      <main className="screen">
        <AppBar page="artefacts" titre="Artéfacts" />
        <section className={`catalogue-six ${styles.page}`}>
          <h1>Artéfacts</h1>
          <div className={styles.outils}>
            <div className={styles.filtres} role="group" aria-label="Afficher les artéfacts">
              {(
                [
                  ['tout', 'Tous'],
                  ['modeles', 'Modèles'],
                  ['fichiers', 'Mes fichiers'],
                ] as const
              ).map(([id, nom]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filtre === id}
                  onClick={() => setFiltre(id)}
                >
                  {nom}
                </button>
              ))}
            </div>
            <label className={styles.recherche}>
              <Icon name="search" size={17} />
              <input
                type="search"
                aria-label="Rechercher des artéfacts"
                placeholder="Rechercher"
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
              />
            </label>
          </div>
          <h2>Créer un artéfact</h2>
          <div className={styles.creations}>
            {CREATIONS_ARTEFACTS.map(({ id, nom, icone }) => (
              <Link
                key={id}
                data-type={id}
                href={{
                  pathname: id === 'remotion' ? '/cosinus' : '/chat',
                  query: { creerArtefact: id },
                }}
              >
                <span className={styles.icone} aria-hidden="true">
                  <Icon name={icone} size={23} />
                </span>
                <strong>{nom}</strong>
              </Link>
            ))}
          </div>
          {filtre !== 'fichiers' && (
            <>
              <h2>Modèles de sites web</h2>
              <div className={`catalogue-grille ${styles.modeles}`}>
                {STYLES_SITE.filter((s) =>
                  correspond(`${s.nom} ${s.pour} ${s.source?.auteur ?? ''}`),
                ).map((style) => (
                  <Link
                    href={{ pathname: '/chat', query: { modeleSite: style.id } }}
                    key={style.id}
                  >
                    <ApercuModele style={style} />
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
                <div className={`catalogue-grille ${styles.modeles}`}>
                  {THEMES.filter((t) => correspond(t.nom)).map((theme) => (
                    <Link
                      href={{ pathname: '/chat', query: { themePptx: theme.id } }}
                      key={theme.id}
                    >
                      <div
                        className={styles.apercuDiapo}
                        style={{
                          background: theme.fondFort ?? theme.fond,
                          color: theme.encreFort,
                          borderInlineStartColor: theme.accent,
                        }}
                        aria-hidden="true"
                      >
                        <b>{theme.nom}</b>
                        <i style={{ background: theme.accent2 }} />
                      </div>
                      <strong>{theme.nom}</strong>
                    </Link>
                  ))}
                </div>
              </details>
            </>
          )}
          {filtre !== 'modeles' && (
            <>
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
                <p>
                  {q
                    ? 'Aucun fichier ne correspond à cette recherche.'
                    : 'Aucun artéfact dans vos discussions.'}
                </p>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}
