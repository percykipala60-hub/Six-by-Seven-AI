'use strict';
/** Pont du menu « + » de la barre : recevoir ce qu'il propose et le thème, renvoyer le choix. Rien d'autre. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sixOutils', {
  choisir: (id) => ipcRenderer.invoke('six:outils', id),
  surEtat: (rappel) => ipcRenderer.on('six:outils-etat', (_e, etat) => rappel(etat)),
});
