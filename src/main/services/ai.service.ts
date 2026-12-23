import OpenAI from 'openai'

export type AIProvider = 'openai' | 'groq'

export type AIConfig = {
  apiKey: string
  model: string
  systemPrompt: string
  provider: AIProvider
}

export type GeneratedReply = {
  analysis: string
  reply: string
}

export class AIService {
  private client: OpenAI | null = null
  private config: AIConfig | null = null

  configure(config: AIConfig): void {
    if (!config.apiKey.trim()) throw new Error(`${config.provider === 'groq' ? 'Groq' : 'OpenAI'} API key обязателен`)
    const baseURL = config.provider === 'groq' ? 'https://api.groq.com/openai/v1' : undefined
    this.client = new OpenAI({ apiKey: config.apiKey.trim(), baseURL })
    this.config = { ...config, model: config.model.trim() || this.defaultModel(config.provider) }
  }

  isConfigured(): boolean { return this.client !== null && this.config !== null }

  async listModels(provider: AIProvider, apiKey: string): Promise<string[]> {
    if (!apiKey.trim()) throw new Error(`${provider === 'groq' ? 'Groq' : 'OpenAI'} API key обязателен`)
    const client = new OpenAI({ apiKey: apiKey.trim(), baseURL: provider === 'groq' ? 'https://api.groq.com/openai/v1' : undefined })
    const page = await client.models.list()
    return page.data.map((model) => model.id).filter((id) => !id.includes('embedding') && !id.includes('whisper') && !id.includes('tts')).sort()
  }

  async generateReply(senderName: string, incomingText: string): Promise<GeneratedReply> {
    if (!this.client || !this.config) throw new Error('AI ещё не настроена')

    const response = await this.client.responses.create({
      model: this.config.model,
      instructions: `${this.config.systemPrompt}\n\nОтветь только JSON-объектом без markdown: {"analysis":"краткий анализ намерения и контекста","reply":"готовый текст ответа"}.`,
      input: `Имя отправителя: ${senderName}\nВходящее сообщение:\n${incomingText}`
    })
    const raw = response.output_text.trim()
    try {
      const parsed = JSON.parse(raw) as Partial<GeneratedReply>
      if (typeof parsed.analysis === 'string' && typeof parsed.reply === 'string') return parsed as GeneratedReply
    } catch {
      // Fall back to the generated text if a provider returns non-JSON output.
    }
    return { analysis: 'AI вернула текст без структурированного анализа.', reply: raw }
  }

  private defaultModel(provider: AIProvider): string {
    return provider === 'groq' ? 'openai/gpt-oss-20b' : 'gpt-6.3-astra'
  }
}
