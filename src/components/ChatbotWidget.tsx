/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { X, Send, Sparkles, Bot } from 'lucide-react';
import ReactMarkdown from 'react-markdown';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: Date;
}

interface ChatbotWidgetProps {
  authToken: string;
  onRefreshData?: () => void;
}

export default function ChatbotWidget({ authToken, onRefreshData }: ChatbotWidgetProps) {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      content: "Hello! I'm your **Operations Co-Pilot** — your digital pipeline analyst for PAPELEMENTO DocFlow.\n\nI read live data from your orders, alerts, reports, and bottlenecks so you get clear answers fast.\n\n**Try asking:**\n- Which orders are at risk of missing delivery?\n- What's our main bottleneck this week?\n- Summarize high-priority and rush orders\n- Which departments have missing documents?\n- Give me a quick performance report",
      timestamp: new Date(),
    }
  ]);
  const [input, setInput] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const handleSend = async (textToSend?: string) => {
    const prompt = (textToSend || input).trim();
    if (!prompt) return;

    if (!textToSend) {
      setInput('');
    }

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}-user`,
      role: 'user',
      content: prompt,
      timestamp: new Date(),
    };

    setMessages(prev => [...prev, userMsg]);
    setIsSending(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          messages: [...messages, userMsg].map(m => ({
            role: m.role,
            content: m.content
          }))
        })
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to get response from server');
      }

      const data = await response.json();
      if (data && data.message) {
        setMessages(prev => [...prev, {
          id: `msg-${Date.now()}-model`,
          role: 'model',
          content: data.message.content,
          timestamp: new Date()
        }]);

        // Optional: trigger background refresh if chatbot response indicates pipeline actions,
        // but here we just have a harmless optional trigger
        if (onRefreshData && (prompt.toLowerCase().includes('refresh') || prompt.toLowerCase().includes('sync'))) {
          onRefreshData();
        }
      }
    } catch (err: any) {
      console.error('Error sending message:', err);
      setMessages(prev => [...prev, {
        id: `msg-${Date.now()}-err`,
        role: 'model',
        content: `**Something went wrong.** ${err?.message || 'I could not reach the AI server.'}\n\nPlease try again in a moment. If this keeps happening, check that \`GEMINI_API_KEY\` is set in your \`.env\` file.`,
        timestamp: new Date()
      }]);
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Preset Quick Queries
  const PRESET_QUERIES = [
    { label: 'At-risk orders', prompt: 'Which orders are currently at risk of missing their target delivery dates? List them clearly.' },
    { label: 'Bottleneck stage', prompt: 'Identify our main bottleneck stage this week and summarize why items are getting delayed there.' },
    { label: 'Priority & rush', prompt: 'Provide a quick summary of active high-priority and rush orders for the manager.' },
    { label: 'Missing documents', prompt: 'Are there any departments with incomplete required documents that are stalling progress?' },
    { label: 'Performance report', prompt: 'Give me a straightforward summary of current pipeline analytics and performance reports.' },
  ];

  return (
    <div className="fixed bottom-6 right-6 z-50 font-sans">
      {/* Floating Toggle Button */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="relative flex items-center justify-center w-14 h-14 rounded-full bg-slate-900 hover:bg-indigo-950 text-white shadow-xl transition-all duration-300 transform hover:scale-105 active:scale-95 group focus:outline-none"
          id="chatbot-trigger-bubble"
        >
          {/* Subtle pulse border rings for a highly interactive polished feel */}
          <span className="absolute inset-0 rounded-full border-2 border-indigo-500 animate-ping opacity-25 group-hover:opacity-40"></span>
          <Bot className="w-6 h-6 transition-transform group-hover:rotate-6 text-white" />
          
          {/* Floating dynamic hint pill */}
          <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-indigo-500"></span>
          </span>
        </button>
      )}

      {/* Main Chat Panel */}
      {isOpen && (
        <div 
          className="w-[420px] max-w-[calc(100vw-32px)] h-[580px] rounded-2xl bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden transition-all duration-300 transform scale-100"
          id="chatbot-panel"
        >
          {/* Panel Header */}
          <div className="bg-slate-950 px-5 py-4 flex items-center justify-between text-white border-b border-slate-800">
            <div className="flex items-center space-x-2.5">
              <div className="p-1.5 bg-indigo-500/10 rounded-lg text-indigo-400 border border-indigo-500/20">
                <Sparkles className="w-4 h-4 animate-pulse" />
              </div>
              <div>
                <h3 className="font-semibold text-sm tracking-tight flex items-center gap-1.5">
                  Operations Co-Pilot
                </h3>
                <p className="text-[10px] text-slate-400 font-mono tracking-wider">LIVE PIPELINE · REPORTS & ANALYTICS</p>
              </div>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors focus:outline-none"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Panel Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 bg-slate-50 space-y-4">
            {messages.map((m) => {
              const isModel = m.role === 'model';
              return (
                <div key={m.id} className={`flex ${isModel ? 'justify-start' : 'justify-end'}`}>
                  <div className={`flex items-start space-x-2 max-w-[85%] ${isModel ? '' : 'flex-row-reverse space-x-reverse'}`}>
                    {isModel && (
                      <div className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center flex-shrink-0 text-indigo-400 text-xs">
                        <Bot className="w-3.5 h-3.5" />
                      </div>
                    )}
                    <div className={`rounded-2xl px-4 py-2.5 text-xs shadow-sm leading-relaxed ${
                      isModel 
                        ? 'bg-white border border-slate-200 text-slate-800' 
                        : 'bg-indigo-600 text-white font-medium'
                    }`}>
                      {isModel ? (
                        <div className="prose prose-slate prose-sm max-w-none text-slate-800 prose-p:my-1 prose-ul:my-1 prose-li:my-0.5">
                          <ReactMarkdown>{m.content}</ReactMarkdown>
                        </div>
                      ) : (
                        <div className="whitespace-pre-wrap">{m.content}</div>
                      )}
                      <span className={`block mt-1.5 text-[9px] text-right font-mono ${isModel ? 'text-slate-400' : 'text-indigo-200'}`}>
                        {m.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
            
            {/* Loading placeholder */}
            {isSending && (
              <div className="flex justify-start">
                <div className="flex items-start space-x-2 max-w-[85%]">
                  <div className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center flex-shrink-0 text-indigo-400 text-xs">
                    <Bot className="w-3.5 h-3.5 animate-bounce" />
                  </div>
                  <div className="bg-white border border-slate-200 text-slate-500 rounded-2xl px-4 py-3 shadow-sm text-xs flex items-center space-x-1.5">
                    <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                    <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                    <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                  </div>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Quick Preset Buttons (only show when not loading) */}
          {!isSending && (
            <div className="bg-white border-t border-slate-100 px-3 py-2.5 flex flex-wrap gap-1.5 max-h-[105px] overflow-y-auto">
              {PRESET_QUERIES.map((q, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSend(q.prompt)}
                  className="px-2.5 py-1 text-[10px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-full hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 transition-all cursor-pointer whitespace-nowrap"
                >
                  {q.label}
                </button>
              ))}
            </div>
          )}

          {/* Input Form area */}
          <div className="bg-white p-3 border-t border-slate-200 flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyPress}
              placeholder="Ask about orders, bottlenecks, reports..."
              disabled={isSending}
              className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-1.5 focus:ring-indigo-500 focus:border-indigo-500 bg-slate-50 focus:bg-white transition-all disabled:opacity-50"
            />
            <button
              onClick={() => handleSend()}
              disabled={isSending || !input.trim()}
              className="p-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
