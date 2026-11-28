import { describe, expect, it } from 'vitest';
import { STYLES_SITE, catalogueStyles } from '@/lib/styles-site';
import { consignesSkill, skillLong } from '@/lib/skills-cosinus';
import { classer } from '@/lib/routeur';

describe('styles de sites web', () => {
  it('a dix-neuf styles distincts et complets, dont quatre références Figma attribuées', () => {
    expect(STYLES_SITE).toHaveLength(19);
    expect(
      STYLES_SITE.filter((s) => s.source?.url.startsWith('https://www.figma.com/community/file/')),
    ).toHaveLength(4);
    expect(new Set(STYLES_SITE.map((s) => s.id)).size).toBe(STYLES_SITE.length);
    for (const s of STYLES_SITE) expect(s.recette).toMatch(/#[0-9A-F]{6}/i);
  });

  it('part avec la méthode « Pages web » seulement', () => {
    const web = consignesSkill('auto', 'Fais-moi un site web pour ma boutique de pagnes');
    expect(web).toContain(catalogueStyles());
    for (const s of STYLES_SITE) expect(web).toContain(`• ${s.id} — ${s.nom}`);
    expect(consignesSkill('auto', 'Corrige ce bug python')).not.toContain('Styles de site');
  });

  it('donne plus de place aux sites et aux présentations', () => {
    expect(skillLong('auto', 'Une landing page pour mon application')).toBe(true);
    expect(skillLong('auto', 'Prépare un PowerPoint sur le climat')).toBe(true);
    expect(skillLong('auto', 'Merci beaucoup')).toBe(false);
    expect(skillLong('presentations')).toBe(true);
  });

  it('utilise le modèle sélectionné même si le projet mentionne un rapport', () => {
    const demande =
      'Crée un site web avec le style « Agence et études de cas » (agence-positivus).\n\nProjet : Présente le rapport annuel.';
    expect(classer(demande)).toBe('web');
    expect(consignesSkill('documents', demande)).toContain(
      'Positivus Landing Page Design par Olga',
    );
  });
});
