/**
 * Messages envoyés pendant que Six travaille (03/12, demandé : « quand j'envoie mon message pendant que tu travailles,
 * l'ancien message va disparaître… Que Six puisse recevoir le message, qu'il puisse répartir en étapes en fonction de
 * ce qu'il vient de recevoir. Si c'est un nouveau truc, qu'il puisse ajouter une étape »).
 *
 * Au lieu d'attendre la fin (ou d'arrêter la tâche), le message est déposé ici sous l'identifiant de la tâche en
 * cours ; la boucle de l'agent le reprend entre deux étapes, l'ajoute à la discussion et met son plan à jour.
 * En mémoire du serveur : vaut pour l'app sur l'ordinateur (un seul serveur). Si la tâche n'est pas (ou plus) ouverte
 * ici, le dépôt est refusé et l'app garde le message en file, comme avant.
 */
export type ImageArrivee = { type: 'image/jpeg' | 'image/png'; data: string };
/** Un message reçu en plein travail : son texte et, s'il y en a, ses photos. */
export type MessageArrive = { texte: string; images?: ImageArrivee[] };

const ouvertes = new Map<string, { messages: MessageArrive[]; depuis: number }>();
const DUREE_MAX = 2 * 60 * 60 * 1000;

function nettoyer(): void {
  const limite = Date.now() - DUREE_MAX;
  for (const [id, t] of ouvertes) if (t.depuis < limite) ouvertes.delete(id);
}

/** La tâche commence : elle peut recevoir des messages. */
export function ouvrirTache(id: string): void {
  nettoyer();
  ouvertes.set(id, { messages: [], depuis: Date.now() });
}

/** La tâche est finie : ce qui n'a pas été repris est rendu (l'app l'enverra ensuite). */
export function fermerTache(id: string): string[] {
  // Les photos d'un message non repris restent dans l'app (elle les garde jusqu'à l'accusé de réception).
  const reste = (ouvertes.get(id)?.messages ?? []).map((m) => m.texte).filter(Boolean);
  ouvertes.delete(id);
  return reste;
}

/** Dépose un message pour la tâche en cours. Faux si elle n'est pas ouverte (l'app garde alors le message en file). */
export function deposerMessage(id: string, texte: string, images: ImageArrivee[] = []): boolean {
  const t = ouvertes.get(id);
  if (!t || (!texte.trim() && !images.length)) return false;
  t.messages.push({ texte: texte.trim(), ...(images.length ? { images } : {}) });
  return true;
}

/** Les messages arrivés depuis la dernière fois (et les retire). */
export function prendreMessages(id: string): MessageArrive[] {
  const t = ouvertes.get(id);
  if (!t?.messages.length) return [];
  const m = t.messages;
  t.messages = [];
  return m;
}

/** Ce que Six reçoit quand des messages arrivent en plein travail. */
export function consigneArrivee(arrives: (string | MessageArrive)[]): string {
  const messages = arrives.map((m) => {
    const a = typeof m === 'string' ? { texte: m } : m;
    const n = a.images?.length ?? 0;
    const photos = n
      ? ` (avec ${n === 1 ? 'une photo jointe' : `${n} photos jointes`}, ci-dessous)`
      : '';
    return (a.texte || 'Regarde ceci') + photos;
  });
  const liste =
    messages.length === 1
      ? `« ${messages[0]} »`
      : messages.map((m, i) => `${i + 1}. « ${m} »`).join('\n');
  return (
    `Pendant que tu travaillais, la personne a envoyé ${messages.length === 1 ? 'un message' : `${messages.length} messages`} :\n${liste}\n\n` +
    "Ne t'arrête pas et n'oublie pas ce que tu faisais. Décide : si ça complète ou précise la tâche en cours, tiens-en " +
    "compte dans les étapes qui restent ; si ça la corrige ou l'annule, suis le plus récent ; si c'est une nouvelle " +
    'demande, ajoute-la comme nouvelle étape à ton plan (planifier, avec les étapes faites, restantes et la nouvelle). Puis continue.'
  );
}
