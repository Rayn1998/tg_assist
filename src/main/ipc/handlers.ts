import { BrowserWindow, ipcMain } from 'electron'
import { TelegramBotService } from '../telegram/bot.js'
import { AIService } from '../services/ai.service.js'
import type { AIConfig, AIProvider } from '../services/ai.service.js'
import type { BotBehaviorConfig, BotMessage, BotStatus, ReplyProposal } from '../telegram/bot.js'

export type AppStatus = { connected: boolean; automationEnabled: boolean; version: string; bot: BotStatus }
export type StartBotPayload = { token: string; ai: AIConfig; automationEnabled: boolean; behavior: BotBehaviorConfig }

const bot = new TelegramBotService()
const ai = new AIService()

function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) window.webContents.send(channel, payload)
}

export function registerIpcHandlers(): void {
  bot.setListeners({
    onStatusChange: (status: BotStatus) => broadcast('bot:status', status),
    onMessage: (message: BotMessage) => broadcast('bot:message', message),
    onProposal: (proposal: ReplyProposal) => broadcast('bot:proposal', proposal)
  })

  ipcMain.handle('app:get-status', (): AppStatus => ({ connected: bot.getStatus().state === 'connected', automationEnabled: bot.getStatus().automationEnabled, version: '0.2.0', bot: bot.getStatus() }))
  ipcMain.handle('bot:start', async (_event, payload: StartBotPayload) => bot.start(payload.token, payload.ai, payload.automationEnabled, payload.behavior))
  ipcMain.handle('bot:stop', async () => bot.stop())
  ipcMain.handle('bot:set-automation', async (_event, enabled: boolean) => bot.setAutomationEnabled(enabled))
  ipcMain.handle('bot:send-proposal', async (_event, updateId: number) => bot.sendProposal(updateId))
  ipcMain.handle('ai:list-models', async (_event, payload: { provider: AIProvider; apiKey: string }) => ai.listModels(payload.provider, payload.apiKey))
}
