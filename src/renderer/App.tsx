import { useEffect, useMemo, useState } from "react";
import type { AppStatus } from "../main/ipc/handlers.js";
import type {
  BotMessage,
  BotStatus,
  ReplyProposal,
} from "../main/telegram/bot.js";

const defaultStatus: BotStatus = {
  state: "disconnected",
  automationEnabled: false,
  aiConfigured: false,
};
const initialStatus: AppStatus = {
  connected: false,
  automationEnabled: false,
  version: "0.2.0",
  bot: defaultStatus,
};

const fallbackModels: Record<"openai" | "groq", string[]> = {
  openai: ["gpt-6.3-astra"],
  groq: ["openai/gpt-oss-20b"],
};

function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }): React.JSX.Element | null {
  if (pages <= 1) return null;
  return <div className="pagination"><button className="secondary" onClick={() => onChange(page - 1)} disabled={page <= 1}>←</button><span>Страница {page} из {pages}</span><button className="secondary" onClick={() => onChange(page + 1)} disabled={page >= pages}>→</button></div>;
}

function App(): React.JSX.Element {
  const [status, setStatus] = useState<AppStatus>(initialStatus);
  const [token, setToken] = useState("");
  const [provider, setProvider] = useState<"openai" | "groq">("openai");
  const [aiKey, setAiKey] = useState("");
  const [model, setModel] = useState("gpt-6.3-astra");
  const [models, setModels] = useState<string[]>(fallbackModels.openai);
  const [loadingModels, setLoadingModels] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState(
    "Отвечай вежливо, кратко и естественно от имени владельца аккаунта. Не выдумывай факты и задавай уточняющие вопросы, если информации недостаточно.",
  );
  const [automation, setAutomation] = useState(false);
  const [mentionsOnly, setMentionsOnly] = useState(false);
  const [ownerUsername, setOwnerUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<BotMessage[]>([]);
  const [proposals, setProposals] = useState<ReplyProposal[]>([]);
  const [showIncoming, setShowIncoming] = useState(true);
  const [showOutgoing, setShowOutgoing] = useState(true);
  const [pageSize, setPageSize] = useState(10);
  const [incomingPage, setIncomingPage] = useState(1);
  const [outgoingPage, setOutgoingPage] = useState(1);
  const defaultModelFor = (selectedProvider: "openai" | "groq"): string => selectedProvider === "groq" ? "openai/gpt-oss-20b" : "gpt-6.3-astra";
  const incomingPages = Math.max(1, Math.ceil(messages.length / pageSize));
  const outgoingPages = Math.max(1, Math.ceil(proposals.length / pageSize));
  const visibleMessages = useMemo(() => messages.slice((incomingPage - 1) * pageSize, incomingPage * pageSize), [messages, incomingPage, pageSize]);
  const visibleProposals = useMemo(() => proposals.slice((outgoingPage - 1) * pageSize, outgoingPage * pageSize), [proposals, outgoingPage, pageSize]);

  useEffect(() => {
    window.personalTelegramAI
      .getStatus()
      .then(setStatus)
      .catch(() => undefined);
    const removeStatus = window.personalTelegramAI.bot.onStatus((bot) =>
      setStatus((current) => ({
        ...current,
        connected: bot.state === "connected",
        automationEnabled: bot.automationEnabled,
        bot,
      })),
    );
    const removeMessage = window.personalTelegramAI.bot.onMessage((message) =>
      setMessages((current) => [message, ...current].slice(0, 30)),
    );
    const removeProposal = window.personalTelegramAI.bot.onProposal(
      (proposal) =>
        setProposals((current) =>
          [
            proposal,
            ...current.filter((item) => item.updateId !== proposal.updateId),
          ].slice(0, 20),
        ),
    );
    return () => {
      removeStatus();
      removeMessage();
      removeProposal();
    };
  }, []);

  const start = async (): Promise<void> => {
    setBusy(true);
    try {
      await window.personalTelegramAI.bot.start({
        token,
        ai: { apiKey: aiKey, model, systemPrompt, provider },
        automationEnabled: automation,
        behavior: { mentionsOnly, ownerUsername },
      });
    } catch (error) {
      window.alert(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const stop = async (): Promise<void> => {
    await window.personalTelegramAI.bot.stop();
  };
  const toggleAutomation = async (enabled: boolean): Promise<void> => {
    setAutomation(enabled);
    await window.personalTelegramAI.bot.setAutomation(enabled);
  };
  const sendProposal = async (updateId: number): Promise<void> => {
    try {
      await window.personalTelegramAI.bot.sendProposal(updateId);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : String(error));
    }
  };
  const refreshModels = async (): Promise<void> => {
    if (!aiKey) return;
    setLoadingModels(true);
    try {
      const available = await window.personalTelegramAI.ai.listModels({ provider, apiKey: aiKey });
      if (available.length > 0) { setModels(available); if (!available.includes(model)) setModel(available[0]); }
    } catch (error) { window.alert(error instanceof Error ? error.message : String(error)); }
    finally { setLoadingModels(false); }
  };

  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">✦</div>
          <div>
            <strong>Personal AI</strong>
            <span>Telegram bot assistant</span>
          </div>
        </div>
        <nav aria-label="Основная навигация">
          <a className="nav-item active" href="#overview">
            Обзор
          </a>
          <a className="nav-item" href="#bot">
            Бот
          </a>
          <a className="nav-item" href="#proposals">
            Ответы
          </a>
          <a className="nav-item" href="#history">
            История
          </a>
        </nav>
        <div className="sidebar-footer">Версия {status.version}</div>
      </aside>

      <section className="content" id="overview">
        <header className="topbar">
          <div>
            <p className="eyebrow">Центр управления</p>
            <h1>Telegram Bot AI</h1>
          </div>
          <div className="status-pill">
            <span
              className={`status-dot ${status.connected ? "online" : ""}`}
            />
            {status.connected
              ? `@${status.bot.username ?? "bot"} подключён`
              : "Бот не подключён"}
          </div>
        </header>
        <section className="hero-card">
          <div>
            <p className="eyebrow light">Bot API + AI pipeline</p>
            <h2>Сообщение проходит анализ перед ответом</h2>
            <p>
              Бот получает входящие сообщения, AI формирует анализ и черновик,
              после чего ответ можно отправить вручную или включить
              автоматический режим.
            </p>
          </div>
          <div className="hero-orbit">✦</div>
        </section>

        <section className="cards">
          <article className="card">
            <div className="card-icon blue">T</div>
            <div>
              <h3>Telegram Bot API</h3>
              <p>
                {status.connected
                  ? "Long polling активно"
                  : "Ожидает токен бота"}
              </p>
            </div>
            <span className={`badge ${status.connected ? "success" : "muted"}`}>
              {status.bot.state}
            </span>
          </article>
          <article className="card">
            <div className="card-icon purple">AI</div>
            <div>
              <h3>Нейросеть</h3>
              <p>
                {status.bot.aiConfigured
                  ? `${status.bot.aiProvider}: ${model}`
                  : "Ожидает API key"}
              </p>
            </div>
            <span
              className={`badge ${status.bot.aiConfigured ? "success" : "muted"}`}
            >
              {status.bot.aiConfigured ? "Готова" : "Нет"}
            </span>
          </article>
          <article className="card">
            <div className="card-icon green">✓</div>
            <div>
              <h3>Автоотправка</h3>
              <p>
                {status.automationEnabled
                  ? "Ответы отправляются"
                  : "Требует подтверждения"}
              </p>
            </div>
            <span
              className={`badge ${status.automationEnabled ? "success" : "muted"}`}
            >
              {status.automationEnabled ? "Вкл." : "Выкл."}
            </span>
          </article>
        </section>

        <section className="telegram-panel" id="bot">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Bot configuration</p>
              <h2>Подключение бота и AI</h2>
            </div>
            <span className="connection-state">{status.bot.state}</span>
          </div>
          <p className="panel-note">
            Токен берётся у BotFather. API key выбранного AI-провайдера используется только в main process и не передаётся в Telegram.
          </p>
          <div className="form-grid">
            <label>
              Токен Telegram-бота
              <input
                value={token}
                onChange={(event) => setToken(event.target.value)}
                type="password"
                placeholder="123456:ABC..."
              />
            </label>
            <label>
              {provider === "groq" ? "Groq API key" : "OpenAI API key"}
              <input
                value={aiKey}
                onChange={(event) => setAiKey(event.target.value)}
                type="password"
                placeholder="sk-..."
              />
            </label>
            <label>
              Провайдер
              <select value={provider} onChange={(event) => { const next = event.target.value as "openai" | "groq"; setProvider(next); setModels(fallbackModels[next]); setModel(defaultModelFor(next)); }}>
                <option value="openai">OpenAI</option>
                <option value="groq">Groq</option>
              </select>
            </label>
            <label>
              Модель
              <select
                value={model}
                onChange={(event) => setModel(event.target.value)}
              >
                {models.map((availableModel) => <option key={availableModel} value={availableModel}>{availableModel}</option>)}
              </select>
            </label>
          </div>
          <label className="wide-label">
            Системная инструкция
            <textarea
              value={systemPrompt}
              onChange={(event) => setSystemPrompt(event.target.value)}
              rows={3}
            />
          </label>
          <div className="mention-settings">
            <label className="switch-label"><input type="checkbox" checked={mentionsOnly} onChange={(event) => setMentionsOnly(event.target.checked)} /> Отвечать только когда меня упомянули</label>
            {mentionsOnly && <label className="mention-username">Мой username<input value={ownerUsername} onChange={(event) => setOwnerUsername(event.target.value)} placeholder="username или @username" /></label>}
          </div>
          <div className="panel-actions">
            <button
              onClick={status.connected ? stop : start}
              disabled={busy || (!status.connected && (!token || !aiKey))}
            >
              {busy
                ? "Подключение..."
                : status.connected
                  ? "Отключить бота"
                  : "Подключить бота"}
            </button>
            <label className="switch-label">
              <input
                type="checkbox"
                checked={automation}
                onChange={(event) =>
                  void toggleAutomation(event.target.checked)
                }
                disabled={!status.connected}
              />{" "}
              Автоматически отправлять сгенерированные ответы
            </label>
            <button className="secondary" onClick={() => void refreshModels()} disabled={!aiKey || loadingModels}>{loadingModels ? "Загрузка моделей..." : "Обновить модели"}</button>
          </div>
          {status.bot.error && <p className="error-text">{status.bot.error}</p>}
        </section>

        <section className="telegram-panel" id="proposals">
          <div className="section-heading">
            <div>
              <p className="eyebrow">AI drafts</p>
              <h2>Черновики ответов</h2>
            </div>
            <span className="connection-state">{proposals.length}</span>
          </div>
          <div className="view-controls"><label className="switch-label"><input type="checkbox" checked={showOutgoing} onChange={(event) => setShowOutgoing(event.target.checked)} /> Показывать исходящие</label><label>На странице<select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setIncomingPage(1); setOutgoingPage(1); }}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option></select></label></div>
          {proposals.length === 0 ? (
            <p className="panel-note">
              После входящего сообщения здесь появятся анализ и готовый ответ.
            </p>
          ) : !showOutgoing ? (
            <p className="panel-note">Исходящие сообщения скрыты.</p>
          ) : (
            <div className="proposal-list">
              {visibleProposals.map((proposal) => (
                <article className="proposal" key={proposal.updateId}>
                  <div className="proposal-meta">
                    <strong>{proposal.senderName}</strong>
                    <span>{proposal.sent ? "Отправлено" : "Черновик"}</span>
                  </div>
                  <p className="analysis">
                    <b>Анализ:</b> {proposal.analysis}
                  </p>
                  <p className="reply">
                    <b>Ответ:</b> {proposal.reply}
                  </p>
                  {!proposal.sent && !status.automationEnabled && (
                    <button
                      className="small-button"
                      onClick={() => void sendProposal(proposal.updateId)}
                    >
                      Отправить
                    </button>
                  )}
                </article>
              ))}
              <Pagination page={outgoingPage} pages={outgoingPages} onChange={setOutgoingPage} />
            </div>
          )}
        </section>

        <section className="telegram-panel" id="history">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Incoming updates</p>
              <h2>Входящие сообщения</h2>
            </div>
            <span className="connection-state">{messages.length}</span>
          </div>
          <div className="view-controls"><label className="switch-label"><input type="checkbox" checked={showIncoming} onChange={(event) => setShowIncoming(event.target.checked)} /> Показывать входящие</label><span className="view-summary">{messages.length} сообщений</span></div>
          {messages.length === 0 ? (
            <p className="panel-note">
              Напишите боту в Telegram после подключения.
            </p>
          ) : !showIncoming ? (
            <p className="panel-note">Входящие сообщения скрыты.</p>
          ) : (
            <div className="message-list">
              {visibleMessages.map((message) => (
                <article className="message-row" key={message.updateId}>
                  <div>
                    <strong>{message.senderName}</strong>
                    <p>{message.text}</p>
                  </div>
                  <time>
                    {new Date(message.receivedAt).toLocaleTimeString()}
                  </time>
                </article>
              ))}
              <Pagination page={incomingPage} pages={incomingPages} onChange={setIncomingPage} />
            </div>
          )}
        </section>
      </section>
    </main>
  );
}

export default App;
