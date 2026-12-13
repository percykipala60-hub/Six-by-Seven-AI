import assert from 'node:assert/strict';
import { BASE, ouvrir } from './lib.mjs';

for (const mobile of [false, true]) {
  const { browser, page } = await ouvrir({ mobile });
  try {
    await page.route('**/api/chat', (route) =>
      route.fulfill({ json: { reponse: 'Cosinus répond sans environnement.' } }),
    );
    await page.goto(`${BASE}/cosinus`);
    const barre = page.locator('header.appbar');
    for (const nom of ['Responsive', 'Chat', 'Cosinus']) {
      await barre.getByTitle(nom, { exact: true }).waitFor({ state: 'visible' });
    }
    await barre.getByTitle('Plus').click();
    await barre.getByRole('link', { name: 'Tâches planifiées' }).waitFor({ state: 'visible' });
    await barre.getByTitle('Plus').click();

    const champ = page.getByRole('textbox', { name: 'Demander à Six' });
    await champ.fill('Bonjour Cosinus');
    await champ.press('Enter');
    await page.getByText('Cosinus répond sans environnement.', { exact: true }).waitFor();

    if (!mobile) {
      const ouvrirPanneau = page.getByRole('button', { name: 'Ouvrir le panneau', exact: true });
      if (await ouvrirPanneau.isVisible()) await ouvrirPanneau.click();
      await barre.getByTitle('Cosinus').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#six-menu a[href="/cosinus"]').count(), 0);
    }
    console.log(`Cosinus sans environnement et barre du haut : ${mobile ? 'mobile' : 'bureau'} OK`);
  } finally {
    await browser.close();
  }
}
