/**
 * Table usage_forfait en mémoire, pour les tests qui simulent Supabase (même règle que la fonction SQL
 * usage_forfait_ajouter : session remise à zéro après 5 h, semaine remise à zéro quand elle change).
 */
type Ligne = {
  session_debut: number | null;
  session_somme: number;
  semaine_index: number;
  semaine_somme: number;
};
const lignes = new Map<string, Ligne>();

export const fauxUsageForfait = {
  lireUsageForfait: async (cle: string) => lignes.get(cle) ?? null,
  ajouterUsageForfait: async (a: {
    cle: string;
    maintenant: number;
    cout: number;
    sessionMs: number;
    semaine: number;
  }) => {
    const u = lignes.get(a.cle);
    const nouvelle = !u?.session_debut || a.maintenant - u.session_debut >= a.sessionMs;
    lignes.set(a.cle, {
      session_debut: nouvelle ? a.maintenant : (u?.session_debut ?? a.maintenant),
      session_somme: nouvelle ? a.cout : (u?.session_somme ?? 0) + a.cout,
      semaine_index: a.semaine,
      semaine_somme: u && u.semaine_index === a.semaine ? u.semaine_somme + a.cout : a.cout,
    });
  },
};

export function viderFauxUsage(): void {
  lignes.clear();
}
