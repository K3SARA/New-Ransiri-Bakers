import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, X, Trash2, Loader2 } from 'lucide-react';
import { AssistantService, AssistantMessage } from '../services/api';

const SUGGESTIONS = [
  "How much did we sell today?",
  'Top 10 products this month',
  'Which customers owe the most?',
  "What's at each outlet right now?",
  'How do I settle an outlet?',
  'Which products are low in stock?'
];

const storageKey = (userId: string) => 'sb_assistant_chat_' + userId;

const errorText = (e: any) => {
  if (e?.code === 'ECONNABORTED') return 'That took too long. Try again.';
  if (!e?.response) return 'Cannot reach the server. Check the internet connection.';
  return e.response.data?.error || 'The assistant could not answer. Try again.';
};

export const AssistantChat: React.FC<{ userId: string }> = ({ userId }) => {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey(userId)) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    sessionStorage.setItem(storageKey(userId), JSON.stringify(messages.slice(-30)));
  }, [messages, userId]);

  useEffect(() => {
    if (open) {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
      inputRef.current?.focus();
    }
  }, [open, messages, busy]);

  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const next: AssistantMessage[] = [...messages, { role: 'user', content: q }];
    setMessages(next);
    setInput('');
    setError('');
    setBusy(true);
    try {
      const out = await AssistantService.chat(userId, next);
      setMessages([...next, { role: 'assistant', content: out.reply, suggestions: out.suggestions }]);
    } catch (e) {
      setError(errorText(e));
      // Drop the unanswered question so it can be asked again
      setMessages(messages);
      setInput(q);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        title="Ask the assistant"
        className="fixed right-4 bottom-20 md:bottom-6 z-40 flex items-center gap-2 rounded-full bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-lg hover:bg-blue-700 print:hidden"
      >
        <Bot className="h-5 w-5" />
        <span className="hidden sm:inline">Ask</span>
      </button>
    );
  }

  return (
    <div className="fixed inset-x-2 bottom-20 top-16 z-40 flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl md:inset-x-auto md:right-6 md:bottom-6 md:top-auto md:h-[600px] md:max-h-[calc(100vh-3rem)] md:w-[400px] print:hidden">
      <div className="flex items-center justify-between border-b border-slate-200 bg-blue-600 px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <Bot className="h-5 w-5" />
          <div>
            <div className="text-sm font-bold leading-tight">App Assistant</div>
            <div className="text-[11px] text-blue-100 leading-tight">Built-in help and live figures</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              onClick={() => { setMessages([]); setError(''); }}
              disabled={busy}
              title="Clear chat"
              className="rounded-lg p-1.5 hover:bg-blue-500 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          <button onClick={() => setOpen(false)} title="Close" className="rounded-lg p-1.5 hover:bg-blue-500">
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-3">
        {messages.length === 0 && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              Ask about sales, products, customer balances, outlets, stock, bills, expenses, cheques, or how to do something in the app. Add a period like "today", "last month" or "1/12 to 15/12", or a name (outlet, cashier, customer, product).
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => ask(s)}
                  className="rounded-full border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i}>
          <div className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
                m.role === 'user' ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-800'
              }`}
            >
              {m.content}
            </div>
          </div>
          {m.role === 'assistant' && i === messages.length - 1 && !busy && m.suggestions && m.suggestions.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {m.suggestions.map((s) => (
                <button
                  key={s}
                  onClick={() => ask(s)}
                  className="rounded-full border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Looking that up...
          </div>
        )}
        {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); ask(input); }}
        className="flex items-end gap-2 border-t border-slate-200 bg-white p-2"
      >
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(input); }
          }}
          rows={1}
          maxLength={1000}
          placeholder="e.g. sales today, top products last month"
          className="max-h-28 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="rounded-xl bg-blue-600 p-2.5 text-white hover:bg-blue-700 disabled:opacity-40"
          title="Send"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
};
