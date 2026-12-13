import { describe, expect, it } from 'vitest';
import { ChatBodySchema } from '@/lib/api-schemas';
import { REGLAGES_DEFAUT } from '@/lib/reglages-modele';
import {
  modeleCao,
  effortCao,
  OUTILS_HORS_PLAN,
  consignesReglages,
  jetonsSelonEffort,
  modeleLocalGamme,
  premiumSelonGamme,
  reflexionLocale,
  effortEnLigne,
  jetonsReflexionEnLigne,
  accepteEffort,
} from '@/lib/reglages-modele-serveur';

const r = (m: Partial<typeof REGLAGES_DEFAUT>) => ({ ...REGLAGES_DEFAUT, ...m });

describe('Mercure, Vénus, Pluton, effort et façon de faire', () => {
  it('Vénus + Moyen : rien ne change par rapport à avant', () => {
    expect(jetonsSelonEffort(1000, REGLAGES_DEFAUT)).toBe(1000);
    expect(consignesReglages(REGLAGES_DEFAUT)).toBe('');
    expect(reflexionLocale(REGLAGES_DEFAUT)).toBe(false);
    expect(premiumSelonGamme(true, REGLAGES_DEFAUT)).toBe(true);
    expect(modeleLocalGamme(() => 'gros', REGLAGES_DEFAUT)).toBe('');
  });

  it('l’effort règle la longueur et la réflexion ; Mercure est court et léger, Pluton réfléchit', () => {
    expect(jetonsSelonEffort(1000, r({ effort: 'bas' }))).toBe(500);
    expect(jetonsSelonEffort(1000, r({ effort: 'max' }))).toBe(2000);
    expect(jetonsSelonEffort(1000, r({ gamme: 'mercure' }))).toBe(750);
    expect(premiumSelonGamme(true, r({ gamme: 'mercure' }))).toBe(false);
    expect(reflexionLocale(r({ gamme: 'pluton' }))).toBe(true);
    expect(reflexionLocale(r({ effort: 'extra' }))).toBe(true);
    const env = (n: string) => ({ IA_LOCALE_MODELE_PLUTON: 'six-9b' })[n];
    expect(modeleLocalGamme(env, r({ gamme: 'pluton' }))).toBe('six-9b');
    expect(modeleLocalGamme(env, r({ gamme: 'mercure' }))).toBe(''); // pas de modèle à lui : le spécialiste
  });

  it('Plan ne modifie rien ; Manuel demande avant d’écrire', () => {
    expect(consignesReglages(r({ conduite: 'plan' }))).toContain('Mode Plan');
    expect(OUTILS_HORS_PLAN).toEqual(
      expect.arrayContaining(['ecrire_resultat', 'executer_commande', 'ordinateur']),
    );
    expect(OUTILS_HORS_PLAN).not.toContain('lire_fichier');
    expect(consignesReglages(r({ conduite: 'manuel' }))).toContain('demande l’accord');
  });

  it('le chat accepte les réglages connus et refuse le reste', () => {
    const base = { messages: [{ role: 'user', content: 'bonjour' }] };
    const ok = { ...base, gamme: 'pluton', effort: 'max', conduite: 'plan' };
    expect(ChatBodySchema.safeParse(ok).success).toBe(true);
    expect(ChatBodySchema.safeParse({ ...base, gamme: 'jupiter' }).success).toBe(false);
    expect(ChatBodySchema.safeParse({ ...base, conduite: 'tout-permis' }).success).toBe(false);
  });

  it('en ligne : Pluton réfléchit plus que Vénus, sans toucher aux anciens modèles', () => {
    expect(effortEnLigne(REGLAGES_DEFAUT)).toBe('medium');
    expect(effortEnLigne(r({ gamme: 'pluton' }))).toBe('high');
    expect(effortEnLigne(r({ gamme: 'pluton', effort: 'max' }))).toBe('xhigh');
    expect(jetonsReflexionEnLigne(REGLAGES_DEFAUT)).toBe(0);
    expect(jetonsReflexionEnLigne(r({ gamme: 'pluton' }))).toBeGreaterThan(0);
    expect(accepteEffort('claude-sonnet-5-5')).toBe(true);
    expect(accepteEffort('claude-haiku-4-5-20251001')).toBe(false);
  });
});

describe('Pluton : un vrai modèle plus puissant', () => {
  it('reconnu, et l’avertissement « environ 9 fois plus que Vénus » reste vrai', async () => {
    const { estPluton } = await import('@/lib/reglages-modele-serveur');
    const { coutDemande } = await import('@/lib/forfaits');
    expect(estPluton(r({ gamme: 'pluton' }))).toBe(true);
    expect(estPluton(r({ gamme: 'venus' }))).toBe(false);
    // Pluton : classe Opus, environ 3 000 jetons de réflexion en plus de la réponse.
    const rapport =
      coutDemande('claude-opus-5-5', 2000, 3500) / coutDemande('claude-sonnet-5-5', 2000, 500);
    expect(rapport).toBeGreaterThan(8);
    expect(rapport).toBeLessThan(10);
  });
});

describe('pièce SolidWorks', () => {
  const env = () => undefined;
  it('au moins Sonnet, Opus en Pluton', () => {
    expect(modeleCao(env, { ...REGLAGES_DEFAUT, gamme: 'mercure' })).toMatch(/sonnet/);
    expect(modeleCao(env, { ...REGLAGES_DEFAUT, gamme: 'venus' })).toMatch(/sonnet/);
    expect(modeleCao(env, { ...REGLAGES_DEFAUT, gamme: 'pluton' })).toMatch(/opus/);
    expect(modeleCao(env, { ...REGLAGES_DEFAUT, gamme: 'pluton', premium: false })).toMatch(
      /sonnet/,
    );
  });
  it('jamais un effort « low » pour une pièce', () => {
    expect(
      effortCao('claude-sonnet-5-5', { ...REGLAGES_DEFAUT, gamme: 'mercure', effort: 'bas' }),
    ).toBe('medium');
    expect(
      effortCao('claude-sonnet-5-5', { ...REGLAGES_DEFAUT, gamme: 'venus', effort: 'eleve' }),
    ).toBe('high');
  });
});
