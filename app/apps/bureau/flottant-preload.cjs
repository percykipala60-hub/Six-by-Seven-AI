'use strict';
/** Pont de la barre de saisie par-dessus le site : transmettre à l'app, recevoir son état. Rien d'autre. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sixFlottant', {
  action: (m) => ipcRenderer.invoke('six:flottant', m),
  taille: (hauteur) => ipcRenderer.invoke('six:flottant', { type: 'taille', hauteur }),
  surEtat: (rappel) => {
    ipcRenderer.on('six:flottant-etat', (_e, etat) => rappel(etat));
    void ipcRenderer.invoke('six:flottant', { type: 'pret' });
  },
});
