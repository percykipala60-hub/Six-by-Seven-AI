import type { CSSProperties } from 'react';
import type { StyleSite } from '@/lib/styles-site';
import styles from './catalogue.module.css';

const EXEMPLES: Record<string, [titre: string, accent: string, fond: string, composition: string]> =
  {
    epure: ['L’essentiel.', '#525252', '#f5f5f4', 'produit'],
    citron: ['Simple à utiliser.', '#b9d632', '#f2f2f0', 'produit'],
    glacier: ['Une vision claire.', '#9fe7e0', '#16384a', 'sombre'],
    galerie: ['Nouvelle collection', '#615850', '#eceae8', 'boutique'],
    evasion: ['Cap sur ailleurs', '#a3b3cf', '#2b3a55', 'sombre'],
    'atelier-nuit': ['Espaces à vivre', '#cbb89d', '#222222', 'sombre'],
    residence: ['Votre prochain lieu', '#c59d5f', '#fbf7f2', 'produit'],
    botanique: ['Du naturel au quotidien', '#508354', '#f7f6f0', 'boutique'],
    velours: ['Une beauté à soi', '#a85c72', '#f6e7ea', 'boutique'],
    cabinet: ['Un cap pour la suite', '#9ab9df', '#1e2d4d', 'sombre'],
    'agence-creme': ['Studio indépendant', '#50735a', '#f3f0ea', 'produit'],
    'restaurant-bistrot': ['À la table du bistrot', '#722d3a', '#fff7ec', 'carte'],
    'restaurant-cafe': ['Café du matin', '#946038', '#fff5e3', 'carte'],
    'boutique-catalogue': ['La boutique', '#17685e', '#f8fafc', 'boutique'],
    'boutique-createurs': ['Objets d’atelier', '#a04032', '#faf4ec', 'boutique'],
    'agence-positivus': ['Votre marque en mouvement', '#b9ff66', '#f6f7f2', 'produit'],
    'saas-whitepace': ['Travaillez ensemble', '#4f9cf9', '#043873', 'sombre'],
    'boutique-hamza': ['La collection du mois', '#a35234', '#faf8f4', 'boutique'],
    'voyage-convertica': ['L’appel du large', '#b33d25', '#fff9f1', 'produit'],
  };

export function ApercuModele({ style }: { style: StyleSite }) {
  const [titre, accent, fond, composition] = EXEMPLES[style.id] ?? [
    style.nom,
    '#597cab',
    '#f4f6fa',
    'produit',
  ];
  return (
    <div
      className={styles.apercuSite}
      data-composition={composition}
      style={{ '--apercu-fond': fond, '--apercu-accent': accent } as CSSProperties}
      aria-hidden="true"
    >
      <div className={styles.apercuNav}>
        <i />
        <i />
        <i />
      </div>
      <div className={styles.apercuHero}>
        <div>
          <b>{titre}</b>
          <i />
        </div>
        <div className={styles.apercuVisuel} />
      </div>
      <div className={styles.apercuSections}>
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
