import type { AIConfig, AIProvider, GeneratedReply } from '../services/ai.service.js'
import { AIService } from '../services/ai.service.js'

export type BotConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error'
export type BotStatus = { state: BotConnectionState; username?: string; error?: string; automationEnabled: boolean; aiConfigured: boolean; aiProvider?: AIProvider }
export type BotMessage = { updateId: number; messageId: number; chatId: string; senderName: string; text: string; receivedAt: string; businessConnectionId?: string; source: 'bot-chat' | 'business-chat' }
export type ReplyProposal = BotMessage & GeneratedReply & { sent: boolean }
export type BotBehaviorConfig = { mentionsOnly: boolean; ownerUsername: string }

type TelegramResponse<T> = { ok: boolean; result?: T; description?: string }
type TelegramMessageEntity = { type: 'mention' | 'text_mention' | string; offset: number; length: number; user?: { id: number | string } }
type TelegramMessage = { message_id: number; chat: { id: number | string }; from?: { id: number | string; first_name?: string; last_name?: string; username?: string; is_bot?: boolean }; text?: string; entities?: TelegramMessageEntity[]; business_connection_id?: string }
type TelegramUpdate = { update_id: number; message?: TelegramMessage; business_message?: TelegramMessage; business_connection?: { id: string; user: { id: number | string }; is_enabled: boolean } }

export class TelegramBotService {
  private token: string | null = null
  private running = false
  private offset = 0
  private proposals = new Map<number, ReplyProposal>()
  private businessUsers = new Map<string, string>()
  private ai = new AIService()
  private behavior: BotBehaviorConfig = { mentionsOnly: false, ownerUsername: '' }
  private status: BotStatus = { state: 'disconnected', automationEnabled: false, aiConfigured: false }
  private onStatusChange: ((status: BotStatus) => void) | null = null
  private onMessage: ((message: BotMessage) => void) | null = null
  private onProposal: ((proposal: ReplyProposal) => void) | null = null

  setListeners(listeners: { onStatusChange: (status: BotStatus) => void; onMessage: (message: BotMessage) => void; onProposal: (proposal: ReplyProposal) => void }): void {
    this.onStatusChange = listeners.onStatusChange
    this.onMessage = listeners.onMessage
    this.onProposal = listeners.onProposal
  }

  getStatus(): BotStatus { return this.status }

  async start(token: string, aiConfig: AIConfig, automationEnabled: boolean, behavior: BotBehaviorConfig): Promise<BotStatus> {
    await this.stop()
    this.token = token.trim()
    if (!this.token) throw new Error('Токен Telegram-бота обязателен')
    this.ai.configure(aiConfig)
    this.behavior = { mentionsOnly: behavior.mentionsOnly, ownerUsername: behavior.ownerUsername.replace(/^@/, '').trim().toLowerCase() }
    this.setStatus({ state: 'connecting', automationEnabled, aiConfigured: true, aiProvider: aiConfig.provider })

    try {
      const me = await this.call<{ username?: string }>('getMe')
      await this.call('deleteWebhook', { drop_pending_updates: false })
      this.running = true
      this.setStatus({ state: 'connected', username: me.username, automationEnabled, aiConfigured: true, aiProvider: aiConfig.provider })
      void this.poll()
    } catch (error) {
      this.setStatus({ state: 'error', automationEnabled: false, aiConfigured: false, error: error instanceof Error ? error.message : String(error) })
      this.token = null
      throw error
    }
    return this.status
  }

  async stop(): Promise<void> {
    this.running = false
    this.token = null
    this.businessUsers.clear()
    if (this.status.state !== 'disconnected') this.setStatus({ state: 'disconnected', automationEnabled: false, aiConfigured: false })
  }

  async setAutomationEnabled(enabled: boolean): Promise<BotStatus> {
    this.setStatus({ ...this.status, automationEnabled: enabled })
    return this.status
  }

  async sendProposal(updateId: number): Promise<ReplyProposal> {
    const proposal = this.proposals.get(updateId)
    if (!proposal) throw new Error('Черновик ответа не найден')
    if (!proposal.sent) {
      await this.sendMessage(proposal.chatId, proposal.reply, proposal.messageId, proposal.businessConnectionId)
      proposal.sent = true
      this.onProposal?.(proposal)
    }
    return proposal
  }

  private async poll(): Promise<void> {
    while (this.running) {
      try {
        const updates = await this.call<TelegramUpdate[]>('getUpdates', { offset: this.offset, timeout: 30, limit: 100, allowed_updates: ['message', 'business_connection', 'business_message', 'edited_business_message', 'deleted_business_messages'] })
        for (const update of updates) {
          this.offset = update.update_id + 1
          await this.processUpdate(update)
        }
      } catch (error) {
        if (!this.running) return
        this.setStatus({ ...this.status, state: 'error', error: error instanceof Error ? error.message : String(error) })
        await new Promise((resolve) => setTimeout(resolve, 3000))
        if (this.running) this.setStatus({ ...this.status, state: 'connected', error: undefined })
      }
    }
  }

  private async processUpdate(update: TelegramUpdate): Promise<void> {
    if (update.business_connection) {
      if (update.business_connection.is_enabled) this.businessUsers.set(update.business_connection.id, String(update.business_connection.user.id))
      else this.businessUsers.delete(update.business_connection.id)
      return
    }
    const incoming = update.business_message ?? update.message
    if (!incoming?.text || incoming.from?.is_bot) return
    const businessConnectionId = incoming.business_connection_id
    if (update.business_message && businessConnectionId && incoming.from?.id !== undefined) {
      if (!this.businessUsers.has(businessConnectionId)) {
        const connection = await this.call<{ user: { id: number | string } }>('getBusinessConnection', { business_connection_id: businessConnectionId })
        this.businessUsers.set(businessConnectionId, String(connection.user.id))
      }
      if (this.businessUsers.get(businessConnectionId) === String(incoming.from.id)) return
    }
    if (this.behavior.mentionsOnly && !this.mentionsOwner(incoming)) return
    const senderName = [incoming.from?.first_name, incoming.from?.last_name].filter(Boolean).join(' ') || incoming.from?.username || 'Пользователь'
    const message: BotMessage = { updateId: update.update_id, messageId: incoming.message_id, chatId: String(incoming.chat.id), senderName, text: incoming.text, receivedAt: new Date().toISOString(), businessConnectionId, source: update.business_message ? 'business-chat' : 'bot-chat' }
    this.onMessage?.(message)
    const generated = await this.ai.generateReply(senderName, incoming.text)
    const proposal: ReplyProposal = { ...message, ...generated, sent: false }
    this.proposals.set(update.update_id, proposal)
    this.onProposal?.(proposal)
    if (this.status.automationEnabled) await this.sendProposal(update.update_id)
  }

  private mentionsOwner(message: TelegramMessage): boolean {
    const ownerUsername = this.behavior.ownerUsername
    const businessUserId = message.business_connection_id ? this.businessUsers.get(message.business_connection_id) : undefined
    return (message.entities ?? []).some((entity) => {
      if (entity.type === 'text_mention' && entity.user) return businessUserId !== undefined && String(entity.user.id) === businessUserId
      if (entity.type === 'mention' && ownerUsername && message.text) {
        const value = message.text.slice(entity.offset, entity.offset + entity.length).replace(/^@/, '').toLowerCase()
        return value === ownerUsername
      }
      return false
    })
  }

  private async sendMessage(chatId: string, text: string, replyToMessageId: number, businessConnectionId?: string): Promise<void> {
    await this.call('sendMessage', { chat_id: chatId, text, business_connection_id: businessConnectionId, reply_parameters: { message_id: replyToMessageId } })
  }

  private async call<T>(method: string, body?: Record<string, unknown>): Promise<T> {
    if (!this.token) throw new Error('Бот не подключён')
    const response = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })
    const data = await response.json() as TelegramResponse<T>
    if (!response.ok || !data.ok) throw new Error(data.description || `Telegram API error: ${response.status}`)
    return data.result as T
  }

  private setStatus(status: BotStatus): void { this.status = status; this.onStatusChange?.(status) }
}
