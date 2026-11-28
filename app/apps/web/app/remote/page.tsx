import { redirect } from 'next/navigation';

/** Les discussions Remote sont maintenant dans les Récents de Cosinus (logo Remote) : l'ancienne page y renvoie. */
export default function Page() {
  redirect('/cosinus');
}
