/// <reference types="vite/client" />

import type { PersonalTelegramAIAPI } from '../preload/index.js'

declare global {
  interface Window {
    personalTelegramAI: PersonalTelegramAIAPI
  }
}
