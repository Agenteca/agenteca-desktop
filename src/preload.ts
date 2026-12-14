import { contextBridge, ipcRenderer } from 'electron';
import type { Boot, FromWebview, ToWebview } from './protocol';

/** The only door between the window and the app: plain messages, in both directions. */
contextBridge.exposeInMainWorld('agenteca', {
  boot: (): Promise<Boot> => ipcRenderer.invoke('agenteca:boot') as Promise<Boot>,
  post: (message: FromWebview): void => ipcRenderer.send('agenteca:message', message),
  onMessage: (listener: (message: ToWebview) => void): void => {
    ipcRenderer.on('agenteca:message', (_event, message: ToWebview) => listener(message));
  },
});
