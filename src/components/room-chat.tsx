"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send } from "lucide-react";
import { getSocket } from "@/lib/socket";
import type { ChatMessage, Identity } from "@/lib/types";

export function RoomChat({
  code,
  identity,
  messages,
}: {
  code: string;
  identity: Identity;
  messages: ChatMessage[];
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);
  const latestMessageId = messages[messages.length - 1]?.id;

  useEffect(() => {
    const list = messagesRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [latestMessageId, messages.length]);

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    const socket = getSocket();
    if (!text || sending) return;
    if (!socket.connected) {
      setError("You’re offline. Reconnect before sending a message.");
      return;
    }

    setSending(true);
    setError("");
    socket.timeout(5000).emit(
      "chat:send",
      { code, ...identity, text },
      (timeoutError: Error | null, result: { ok: boolean; error?: string }) => {
        setSending(false);
        if (timeoutError) {
          setError("The message couldn’t be sent. Please try again.");
          return;
        }
        if (!result.ok) {
          setError(result.error || "The message couldn’t be sent.");
          return;
        }
        setDraft("");
      },
    );
  }

  return (
    <section className="room-chat" aria-labelledby="room-chat-title">
      <div className="room-chat-heading">
        <div><MessageCircle size={16} aria-hidden="true" /><h2 id="room-chat-title">Room chat</h2></div>
        <span>{messages.length ? `${messages.length} ${messages.length === 1 ? "message" : "messages"}` : "Say hello"}</span>
      </div>
      <div className="room-chat-messages" ref={messagesRef} role="log" aria-label="Room chat messages" aria-relevant="additions">
        {messages.length === 0 ? (
          <p className="room-chat-empty">No messages yet. Break the ice!</p>
        ) : messages.map((message) => (
          <article className={`room-chat-message ${message.memberId === identity.memberId ? "room-chat-own" : ""}`} key={message.id}>
            <span className="room-chat-avatar" aria-hidden="true">{message.avatar}</span>
            <div className="room-chat-message-content">
              <div className="room-chat-message-meta">
                <strong>{message.memberId === identity.memberId ? "You" : message.name}</strong>
                <time dateTime={new Date(message.at).toISOString()}>
                  {new Date(message.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                </time>
              </div>
              <p>{message.text}</p>
            </div>
          </article>
        ))}
      </div>
      <form className="room-chat-form" onSubmit={sendMessage}>
        <label className="sr-only" htmlFor={`room-chat-input-${code}`}>Write a chat message</label>
        <input
          id={`room-chat-input-${code}`}
          value={draft}
          onChange={(event) => { setDraft(event.target.value); setError(""); }}
          maxLength={280}
          autoComplete="off"
          placeholder="Say something kind…"
          aria-describedby={error ? `room-chat-error-${code}` : undefined}
        />
        <button type="submit" disabled={sending || !draft.trim()} aria-label="Send chat message">
          <Send size={17} aria-hidden="true" />
        </button>
      </form>
      {error && <p className="room-chat-error" id={`room-chat-error-${code}`} role="alert">{error}</p>}
    </section>
  );
}
