'use strict';
/** Pont de la barre du haut : envoyer une commande à l'app, recevoir son état et les onglets du navigateur. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sixBarre', {
  commande: (c) => ipcRenderer.invoke('six:barre', c),
  surEtat: (rappel) => {
    ipcRenderer.on('six:barre-etat', (_e, etat) => rappel(etat));
    void ipcRenderer.invoke('six:barre', { action: 'etat' });
  },
  /** Onglets du navigateur (posés au-dessus du volet de droite). */
  surOnglets: (rappel) => ipcRenderer.on('six:barre-onglets', (_e, etat) => rappel(etat)),
});
