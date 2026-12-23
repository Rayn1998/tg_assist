import { contextBridge, ipcRenderer } from "electron";
import type { AppStatus, StartBotPayload } from "../main/ipc/handlers.js";
import type {
  BotBehaviorConfig,
  BotMessage,
  BotStatus,
  ReplyProposal,
} from "../main/telegram/bot.js";
import type { AIProvider } from "../main/services/ai.service.js";

const api = {
  getStatus: (): Promise<AppStatus> => ipcRenderer.invoke("app:get-status"),
  ai: {
    listModels: (payload: { provider: AIProvider; apiKey: string }): Promise<string[]> => ipcRenderer.invoke("ai:list-models", payload),
  },
  bot: {
    start: (payload: StartBotPayload): Promise<BotStatus> =>
      ipcRenderer.invoke("bot:start", payload),
    stop: (): Promise<void> => ipcRenderer.invoke("bot:stop"),
    setAutomation: (enabled: boolean): Promise<BotStatus> =>
      ipcRenderer.invoke("bot:set-automation", enabled),
    sendProposal: (updateId: number): Promise<ReplyProposal> =>
      ipcRenderer.invoke("bot:send-proposal", updateId),
    onStatus: (listener: (status: BotStatus) => void): (() => void) => {
      const callback = (_event: Electron.IpcRendererEvent, status: BotStatus) =>
        listener(status);
      ipcRenderer.on("bot:status", callback);
      return () => ipcRenderer.removeListener("bot:status", callback);
    },
    onMessage: (listener: (message: BotMessage) => void): (() => void) => {
      const callback = (
        _event: Electron.IpcRendererEvent,
        message: BotMessage,
      ) => listener(message);
      ipcRenderer.on("bot:message", callback);
      return () => ipcRenderer.removeListener("bot:message", callback);
    },
    onProposal: (listener: (proposal: ReplyProposal) => void): (() => void) => {
      const callback = (
        _event: Electron.IpcRendererEvent,
        proposal: ReplyProposal,
      ) => listener(proposal);
      ipcRenderer.on("bot:proposal", callback);
      return () => ipcRenderer.removeListener("bot:proposal", callback);
    },
  },
};

contextBridge.exposeInMainWorld("personalTelegramAI", api);
export type PersonalTelegramAIAPI = typeof api;
