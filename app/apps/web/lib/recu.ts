import { jsPDF } from 'jspdf';
import { ENTREPRISE, PRODUIT } from './marque';
import { forfait } from './forfaits';
import { forfaitDeLOffre } from './premium';
import type { Paiement } from './supabase-serveur';

/**
 * Reçu de paiement, sur le modèle des reçus des grands assistants : un e-mail court avec le montant et la date,
 * et le reçu en PDF joint (aussi téléchargeable dans Réglages → Facturation → Factures).
 */

export function numeroRecu(p: Pick<Paiement, 'reference' | 'cree'>): string {
  const annee = new Date(p.cree || Date.now()).getUTCFullYear();
  const court = p.reference
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(-8)
    .toUpperCase();
  return `SIX-${annee}-${court}`;
}

export function libelleOffre(offre: string): string {
  if (offre.startsWith('credits-'))
    return `${PRODUIT} — crédits d’utilisation (${offre.slice(8)} $)`;
  const f = forfait(forfaitDeLOffre(offre));
  if (offre === '7j') return `${PRODUIT} Plus — pass 7 jours`;
  if (offre === '30j') return `${PRODUIT} Plus — pass 30 jours`;
  return `${PRODUIT} ${f.nom} — ${offre.endsWith('-an') ? 'annuel' : 'mensuel'}`;
}

export function montantTexte(montant: number, devise: string): string {
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: devise }).format(montant);
  } catch {
    return `${montant} ${devise}`;
  }
}

const dateLongue = (iso: string) =>
  new Date(iso || Date.now()).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

const canal = (p: Paiement) => (p.canal === 'apple' ? 'App Store (Apple)' : 'Carte bancaire');

/** Le reçu en PDF (une page A4). */
export function recuPdf(p: Paiement, email: string): Uint8Array {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  // Les polices standard du PDF n'ont pas les espaces fines des montants en français.
  const ecrire = doc.text.bind(doc) as (t: string, ...reste: unknown[]) => jsPDF;
  doc.text = ((t: string, ...reste: unknown[]) =>
    ecrire(t.replace(/[\u202f\u00a0]/g, ' '), ...reste)) as typeof doc.text;
  const L = 56;
  const R = 539;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.text(PRODUIT, L, 80);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(110);
  doc.text(ENTREPRISE, L, 96);
  doc.setTextColor(20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Reçu', R, 80, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const lignes: [string, string][] = [
    ['Numéro du reçu', numeroRecu(p)],
    ['Date de paiement', dateLongue(p.cree)],
    ['Moyen de paiement', canal(p)],
  ];
  let y = 140;
  for (const [k, v] of lignes) {
    doc.setTextColor(110);
    doc.text(k, L, y);
    doc.setTextColor(20);
    doc.text(v, L + 150, y);
    y += 18;
  }
  y += 14;
  doc.setTextColor(110);
  doc.text('Facturé à', L, y);
  doc.setTextColor(20);
  doc.text(email || '—', L + 150, y);
  y += 40;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(`${montantTexte(p.montant, p.devise)} payés le ${dateLongue(p.cree)}`, L, y);
  y += 36;

  // Tableau : description, quantité, montant.
  doc.setDrawColor(220);
  doc.line(L, y, R, y);
  y += 18;
  doc.setFontSize(9);
  doc.setTextColor(110);
  doc.text('DESCRIPTION', L, y);
  doc.text('QTÉ', 400, y, { align: 'right' });
  doc.text('MONTANT', R, y, { align: 'right' });
  y += 10;
  doc.line(L, y, R, y);
  y += 22;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(20);
  doc.text(libelleOffre(p.offre), L, y);
  doc.text('1', 400, y, { align: 'right' });
  doc.text(montantTexte(p.montant, p.devise), R, y, { align: 'right' });
  y += 14;
  doc.setFontSize(9);
  doc.setTextColor(110);
  const fin = new Date(new Date(p.cree || Date.now()).getTime() + p.jours * 86_400_000);
  doc.text(
    p.jours > 0
      ? `Du ${dateLongue(p.cree)} au ${dateLongue(fin.toISOString())}`
      : 'Ajoutés à votre solde, utilisables une fois la limite de votre forfait atteinte',
    L,
    y,
  );
  y += 20;
  doc.setDrawColor(220);
  doc.line(L, y, R, y);
  y += 22;
  doc.setFontSize(11);
  doc.setTextColor(20);
  for (const [k, v, gras] of [
    ['Sous-total', montantTexte(p.montant, p.devise), false],
    ['Total', montantTexte(p.montant, p.devise), false],
    ['Montant payé', montantTexte(p.montant, p.devise), true],
  ] as [string, string, boolean][]) {
    doc.setFont('helvetica', gras ? 'bold' : 'normal');
    doc.text(k, 360, y);
    doc.text(v, R, y, { align: 'right' });
    y += 20;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(
    p.canal === 'apple'
      ? 'Paiement encaissé par Apple. Pour un remboursement, passez par reportaproblem.apple.com.'
      : 'Pour toute question sur ce paiement, répondez à l’e-mail de ce reçu.',
    L,
    760,
  );
  doc.text(`${PRODUIT} · ${ENTREPRISE}`, L, 776);
  return new Uint8Array(doc.output('arraybuffer'));
}

const echapper = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** L'e-mail du reçu : court, le montant en grand, le PDF en pièce jointe. */
export function emailRecu(p: Paiement, prenom: string): { objet: string; html: string } {
  const montant = montantTexte(p.montant, p.devise);
  const objet = `Votre reçu ${PRODUIT} n° ${numeroRecu(p)}`;
  const ligne = (k: string, v: string) =>
    `<tr><td style="padding:6px 0;color:#6b6b6b">${k}</td><td style="padding:6px 0;text-align:right;color:#141414">${echapper(v)}</td></tr>`;
  const html = `<!doctype html><html><body style="margin:0;background:#f5f4f0;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:14px;padding:32px">
<tr><td style="font-size:22px;font-weight:700;color:#141414">${PRODUIT}</td></tr>
<tr><td style="padding-top:24px;font-size:14px;color:#6b6b6b">Reçu de ${echapper(ENTREPRISE)}</td></tr>
<tr><td style="padding-top:6px;font-size:32px;font-weight:700;color:#141414">${echapper(montant)}</td></tr>
<tr><td style="padding-top:4px;font-size:14px;color:#6b6b6b">Payé le ${echapper(dateLongue(p.cree))}</td></tr>
<tr><td style="padding-top:20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-top:1px solid #eee">
${ligne('Numéro du reçu', numeroRecu(p))}${ligne('Forfait', libelleOffre(p.offre))}${ligne('Moyen de paiement', canal(p))}
</table></td></tr>
<tr><td style="padding-top:20px;font-size:14px;color:#141414;line-height:1.5">Bonjour${prenom ? ` ${echapper(prenom)}` : ''}, merci pour votre confiance. Le reçu en PDF est joint à cet e-mail ; vous le retrouvez aussi dans Réglages → Facturation → Factures.</td></tr>
</table>
<p style="font-size:12px;color:#8a8a8a;margin-top:16px">${PRODUIT} · ${echapper(ENTREPRISE)}</p>
</td></tr></table></body></html>`;
  return { objet, html };
}

/** Envoie le reçu par Resend, PDF joint. Ne lève jamais : un e-mail manqué ne bloque pas l'achat. */
export async function envoyerRecu(p: Paiement, email: string, prenom: string): Promise<boolean> {
  const cle = (process.env.RESEND_API_KEY ?? '').trim();
  if (!cle || !email) return false;
  try {
    const { objet, html } = emailRecu(p, prenom);
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.EMAIL_EXPEDITEUR || `${PRODUIT} <noreply@sixbysevenai.com>`,
        to: [email],
        subject: objet,
        html,
        attachments: [
          {
            filename: `Recu-${numeroRecu(p)}.pdf`,
            content: Buffer.from(recuPdf(p, email)).toString('base64'),
          },
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) console.warn(`[reçu] Resend a refusé l'envoi (${r.status})`);
    return r.ok;
  } catch {
    console.warn('[reçu] envoi impossible');
    return false;
  }
}
