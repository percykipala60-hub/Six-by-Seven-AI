'use strict';
/** Pont de la pastille « Six utilise votre ordinateur » : recevoir l'étape, demander l'arrêt. Rien d'autre. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sixCompact', {
  arreter: () => ipcRenderer.invoke('six:compact-arreter'),
  surEtat: (rappel) => ipcRenderer.on('six:compact-etat', (_e, d) => rappel(d)),
});
