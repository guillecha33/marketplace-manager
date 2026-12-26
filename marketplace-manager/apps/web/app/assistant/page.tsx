"use client";

import { useState, useRef, useEffect } from "react";
import { Send, Bot, User, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

const SUGGESTIONS = [
  "Dame un resumen del negocio",
  "¿Cuánto vendimos esta semana?",
  "¿Cuáles son los más rentables?",
  "¿Quiénes son mis mejores clientes?",
  "¿Qué productos no tienen contenido?",
  "¿Qué publicamos recientemente?",
  "¿Cómo está el inventario?",
  "¿Cuánto gastamos este mes?",
];

export default function AssistantPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const sendMessage = async (text?: string) => {
    const msg = text || input.trim();
    if (!msg || sending) return;

    const userMsg: Message = {
      id: `u-${Date.now()}`,
      role: "user",
      content: msg,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSending(true);

    try {
      const history = messages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg, history }),
      });

      if (!res.ok) throw new Error();
      const data = await res.json();

      const assistantMsg: Message = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: data.response || "No pude procesar tu consulta.",
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content: "Error al comunicarse con el asistente. Intenta de nuevo.",
          timestamp: new Date(),
        },
      ]);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  return (
    <div className="page-padding max-w-screen-lg mx-auto flex flex-col h-[calc(100vh-4rem)]">
      <PageHeader title="Asistente" subtitle="Consulta información del negocio con lenguaje natural" />

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-3 pb-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 gap-4">
            <div className="w-16 h-16 rounded-full bg-dm-gold/10 flex items-center justify-center">
              <Sparkles className="h-8 w-8 text-dm-gold" />
            </div>
            <p className="text-dm-text-muted text-sm text-center max-w-sm">
              Pregunta lo que necesites sobre el negocio: ventas, inventario, productos, gastos, rentabilidad...
            </p>
            <div className="flex flex-wrap gap-2 justify-center max-w-lg">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => sendMessage(s)}
                  className="text-xs px-3 py-1.5 rounded-full border border-dm-border text-dm-text-muted hover:bg-dm-surface-2 hover:text-dm-text transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex gap-2.5 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            {msg.role === "assistant" && (
              <div className="w-7 h-7 rounded-full bg-dm-gold/10 flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="h-4 w-4 text-dm-gold" />
              </div>
            )}
            <Card
              className={`max-w-[80%] px-3 py-2 shadow-none ${
                msg.role === "user"
                  ? "bg-dm-gold text-white border-dm-gold"
                  : "bg-dm-surface border-dm-border"
              }`}
            >
              <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
              <p className={`text-xs mt-1 ${msg.role === "user" ? "text-white/60" : "text-dm-text-muted"}`}>
                {msg.timestamp.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}
              </p>
            </Card>
            {msg.role === "user" && (
              <div className="w-7 h-7 rounded-full bg-gray-200 flex items-center justify-center shrink-0 mt-0.5">
                <User className="h-4 w-4 text-gray-600" />
              </div>
            )}
          </div>
        ))}

        {sending && (
          <div className="flex gap-2.5">
            <div className="w-7 h-7 rounded-full bg-dm-gold/10 flex items-center justify-center shrink-0">
              <Bot className="h-4 w-4 text-dm-gold" />
            </div>
            <Card className="px-3 py-2 shadow-none bg-dm-surface border-dm-border">
              <div className="flex gap-1">
                <div className="w-2 h-2 bg-dm-gold/40 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                <div className="w-2 h-2 bg-dm-gold/40 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                <div className="w-2 h-2 bg-dm-gold/40 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
            </Card>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="border-t border-dm-border pt-3 pb-2">
        <form
          onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
          className="flex gap-2"
        >
          <Input
            ref={inputRef}
            placeholder="Escribe tu pregunta..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
            className="flex-1 h-11"
            autoFocus
          />
          <Button type="submit" disabled={sending || !input.trim()} className="h-11 px-4 bg-dm-gold hover:bg-dm-gold-dark">
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
