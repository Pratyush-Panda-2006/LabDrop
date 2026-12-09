import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createClient, RealtimeChannel } from '@supabase/supabase-js';
import { PlaygroundMessage, PlaygroundUser } from '../types';
import {
  Send,
  Code2,
  MessageSquare,
  Users,
  Copy,
  Check,
  User,
  LogOut,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

const LANGUAGES = [
  { id: 'python', label: 'Python' },
  { id: 'java', label: 'Java' },
  { id: 'cpp', label: 'C++' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'json', label: 'JSON' },
  { id: 'sql', label: 'SQL' },
  { id: 'text', label: 'Plain Text' },
];

function createClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `user_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export const PlaygroundCard: React.FC = () => {
  // Identity / Join state
  const [joinedUser, setJoinedUser] = useState<PlaygroundUser | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [runtimeConfig, setRuntimeConfig] = useState<{ url: string; key: string } | null>(null);

  // Live room state
  const [onlineUsers, setOnlineUsers] = useState<PlaygroundUser[]>([]);
  const [messages, setMessages] = useState<PlaygroundMessage[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [showUsersList, setShowUsersList] = useState(true);

  // Composer state
  const [composerMode, setComposerMode] = useState<'text' | 'code'>('text');
  const [textInput, setTextInput] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [language, setLanguage] = useState('python');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const supabaseClient = useMemo(() => {
    const url = (
      runtimeConfig?.url ||
      import.meta.env.NEXT_PUBLIC_SUPABASE_URL ||
      import.meta.env.VITE_SUPABASE_URL ||
      ''
    ).trim();
    const key = (
      runtimeConfig?.key ||
      import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      ''
    ).trim();

    if (!url || !key) return null;

    return createClient(url, key, {
      auth: { persistSession: false },
      realtime: { params: { eventsPerSecond: 10 } },
    });
  }, [runtimeConfig]);

  // Auto-scroll when messages update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Connect to Supabase Realtime channel when joinedUser is set
  useEffect(() => {
    if (!joinedUser || !supabaseClient) return;

    setConnectionStatus('connecting');
    const channel = supabaseClient.channel('labdrop-playground', {
      config: {
        presence: { key: joinedUser.id },
        broadcast: { self: true },
      },
    });

    channelRef.current = channel;

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<PlaygroundUser>();
        const users: PlaygroundUser[] = [];
        const seenIds = new Set<string>();

        Object.values(state).forEach((entries) => {
          entries.forEach((entry) => {
            if (entry?.id && !seenIds.has(entry.id)) {
              seenIds.add(entry.id);
              users.push({
                id: entry.id,
                name: entry.name,
                joinedAt: entry.joinedAt,
              });
            }
          });
        });

        users.sort((a, b) => a.name.localeCompare(b.name));
        setOnlineUsers(users);
      })
      .on('broadcast', { event: 'message' }, ({ payload }) => {
        const msg = payload as PlaygroundMessage;
        if (!msg?.id) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev.slice(-149), msg];
        });
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          setConnectionStatus('live');
          await channel.track(joinedUser);
          await channel.send({
            type: 'broadcast',
            event: 'message',
            payload: {
              id: `sys_${Date.now()}_${joinedUser.id}`,
              senderId: joinedUser.id,
              senderName: joinedUser.name,
              kind: 'system',
              content: `${joinedUser.name} joined the live playground`,
              createdAt: new Date().toISOString(),
            } satisfies PlaygroundMessage,
          });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setConnectionStatus('error');
        }
      });

    return () => {
      channel.untrack().catch(() => {});
      supabaseClient.removeChannel(channel);
      channelRef.current = null;
    };
  }, [joinedUser, supabaseClient]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError('');

    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setJoinError('Please enter your display name to join.');
      return;
    }

    if (!supabaseClient) {
      setIsJoining(true);
      try {
        const res = await fetch('/api/playground/config');
        const data = await res.json();
        if (!res.ok || !data.success || !data.supabaseUrl || !data.supabaseKey) {
          setJoinError(data.error || 'Supabase Realtime is not configured.');
          return;
        }
        setRuntimeConfig({ url: data.supabaseUrl, key: data.supabaseKey });
      } catch {
        setJoinError('Unable to load Realtime configuration from server.');
        return;
      } finally {
        setIsJoining(false);
      }
    }

    setJoinedUser({
      id: createClientId(),
      name: trimmedName,
      joinedAt: new Date().toISOString(),
    });
    setMessages([]);
  };

  const handleLeave = async () => {
    if (channelRef.current && joinedUser) {
      await channelRef.current
        .send({
          type: 'broadcast',
          event: 'message',
          payload: {
            id: `sys_leave_${Date.now()}_${joinedUser.id}`,
            senderId: joinedUser.id,
            senderName: joinedUser.name,
            kind: 'system',
            content: `${joinedUser.name} left the playground`,
            createdAt: new Date().toISOString(),
          } satisfies PlaygroundMessage,
        })
        .catch(() => {});
    }
    setJoinedUser(null);
    setOnlineUsers([]);
    setMessages([]);
    setConnectionStatus('idle');
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!joinedUser || !channelRef.current || connectionStatus !== 'live') return;

    const rawContent = composerMode === 'code' ? codeInput : textInput;
    const trimmed = rawContent.trim();
    if (!trimmed) return;

    const msg: PlaygroundMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      senderId: joinedUser.id,
      senderName: joinedUser.name,
      kind: composerMode,
      content: composerMode === 'code' ? codeInput.replace(/\s+$/, '') : trimmed,
      language: composerMode === 'code' ? language : undefined,
      createdAt: new Date().toISOString(),
    };

    if (composerMode === 'code') {
      setCodeInput('');
    } else {
      setTextInput('');
    }

    await channelRef.current.send({
      type: 'broadcast',
      event: 'message',
      payload: msg,
    });
  };

  const handleCopyCode = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  // Join screen inside Liquid-Glass card
  if (!joinedUser) {
    return (
      <div className="w-full flex flex-col items-center justify-center">
        <div className="relative w-[701px] max-md:w-[calc(100vw-48px)] bg-white/[0.08] border-[3px] border-white rounded-[44px] shadow-[0_0_8px_0_rgba(0,0,0,0.12)] overflow-hidden backdrop-blur-[24px] p-7 flex flex-col gap-5 transition-all duration-300">
          {/* Top row */}
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-black/5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-vault-dark" />
              <span className="font-sans text-sm font-semibold text-vault-dark">
                Join Live Lab Playground
              </span>
            </div>

            <div className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/30 border border-white/60 backdrop-blur-md">
              <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
              <span className="font-sans text-xs font-semibold text-vault-dark tracking-wide uppercase">
                Live Room
              </span>
            </div>
          </div>

          <form onSubmit={handleJoin} className="flex flex-col gap-3">
            {/* Display Name */}
            <div className="flex items-center gap-2.5 bg-white/45 hover:bg-white/65 focus-within:bg-white/80 transition-all rounded-2xl px-4 py-3 border border-white/80 shadow-inner">
              <User className="w-4 h-4 text-vault-muted shrink-0" />
              <input
                type="text"
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  if (joinError) setJoinError('');
                }}
                maxLength={40}
                autoFocus
                placeholder="Enter your name (e.g. Rohan)"
                className="w-full bg-transparent outline-none text-sm font-sans text-vault-dark placeholder:text-vault-muted/70 font-medium"
              />
            </div>

            <p className="text-xs text-vault-muted font-sans px-1">
              Enter your name to join the live chat and share code with everyone online.
            </p>

            {joinError && (
              <div className="px-4 py-2.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-900 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{joinError}</span>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-black/5">
              <button
                type="submit"
                disabled={isJoining}
                className="px-7 h-12 bg-black rounded-full text-[#fafafa] font-sans text-sm uppercase tracking-[0.04em] font-medium hover:bg-[#333] active:scale-95 transition-all disabled:opacity-50 cursor-pointer shadow-md"
              >
                {isJoining ? 'Connecting...' : 'Enter Playground'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Active Live Playground View
  return (
    <div className="w-full flex flex-col items-center justify-center">
      <div className="relative w-[960px] max-w-[calc(100vw-32px)] bg-white/[0.12] border-[3px] border-white rounded-[40px] max-md:rounded-[28px] shadow-[0_0_12px_0_rgba(0,0,0,0.12)] overflow-hidden backdrop-blur-[24px] flex flex-col transition-all duration-300">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 max-md:px-4 border-b border-black/10 bg-white/25">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-white/60 border border-white/80">
              <span
                className={`w-2 h-2 rounded-full ${
                  connectionStatus === 'live'
                    ? 'bg-emerald-600 animate-pulse'
                    : connectionStatus === 'error'
                    ? 'bg-red-500'
                    : 'bg-amber-500 animate-pulse'
                }`}
              />
              <span className="text-xs font-semibold font-sans text-vault-dark uppercase tracking-wide">
                {connectionStatus === 'live'
                  ? 'Live'
                  : connectionStatus === 'error'
                  ? 'Disconnected'
                  : 'Connecting'}
              </span>
            </div>

            <span className="text-xs text-vault-muted font-sans truncate hidden sm:inline">
              Signed in as <strong className="text-vault-dark">{joinedUser.name}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowUsersList((v) => !v)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/50 hover:bg-white/80 border border-white/80 text-xs font-semibold text-vault-dark transition-all cursor-pointer"
              title="Toggle live users panel"
            >
              <Users className="w-3.5 h-3.5 text-emerald-700" />
              <span>{onlineUsers.length} Live</span>
            </button>

            <button
              type="button"
              onClick={handleLeave}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/80 hover:bg-black text-white text-xs font-medium transition-all cursor-pointer"
              title="Leave playground"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="max-sm:hidden">Leave</span>
            </button>
          </div>
        </div>

        {/* Main Body: Chat Feed + Live Users Sidebar */}
        <div className="flex flex-col md:flex-row h-[430px] max-md:h-[460px]">
          {/* Chat & Code Feed */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-3">
              {messages.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center select-none px-4">
                  <Code2 className="w-8 h-8 text-vault-muted/60 mb-2" />
                  <p className="font-sans text-sm font-semibold text-vault-dark">
                    Playground is live &amp; ready
                  </p>
                  <p className="font-sans text-xs text-vault-muted max-w-sm mt-1">
                    Send a chat message or switch to Code mode below to share Python, Java, C++, or JS snippets live with everyone online.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  if (msg.kind === 'system') {
                    return (
                      <div key={msg.id} className="flex justify-center my-0.5">
                        <span className="px-3 py-1 rounded-full bg-white/40 border border-white/60 text-[11px] font-sans text-vault-muted">
                          {msg.content}
                        </span>
                      </div>
                    );
                  }

                  const isMine = msg.senderId === joinedUser.id;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col gap-1 max-w-[85%] ${
                        isMine ? 'self-end items-end' : 'self-start items-start'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 px-1 text-[11px] font-sans text-vault-muted">
                        <span className="font-semibold text-vault-dark">
                          {isMine ? 'You' : msg.senderName}
                        </span>
                        <span>•</span>
                        <span>{formatTime(msg.createdAt)}</span>
                      </div>

                      {msg.kind === 'code' ? (
                        <div className="w-full min-w-[260px] max-w-[540px] rounded-2xl overflow-hidden bg-[#141414] text-[#f4f4f5] border border-black/20 shadow-md">
                          <div className="flex items-center justify-between px-3.5 py-2 bg-[#1f1f22] border-b border-white/10">
                            <span className="text-[11px] font-mono uppercase tracking-wider text-white/70">
                              {msg.language || 'code'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyCode(msg.id, msg.content)}
                              className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-sans text-white transition-all cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="p-3.5 text-xs font-mono overflow-x-auto leading-relaxed whitespace-pre">
                            <code>{msg.content}</code>
                          </pre>
                        </div>
                      ) : (
                        <div
                          className={`px-4 py-2.5 rounded-2xl text-sm font-sans leading-relaxed shadow-sm break-words ${
                            isMine
                              ? 'bg-vault-dark text-white rounded-br-sm'
                              : 'bg-white/75 text-vault-dark border border-white/80 rounded-bl-sm'
                          }`}
                        >
                          {msg.content}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSendMessage}
              className="p-3.5 border-t border-black/10 bg-white/30 flex flex-col gap-2.5"
            >
              {/* Mode Toggle + Language Selector */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1 p-1 rounded-full bg-white/50 border border-white/80">
                  <button
                    type="button"
                    onClick={() => setComposerMode('text')}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all cursor-pointer ${
                      composerMode === 'text'
                        ? 'bg-black text-white shadow-sm'
                        : 'text-vault-dark hover:bg-white/60'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Chat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerMode('code')}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all cursor-pointer ${
                      composerMode === 'code'
                        ? 'bg-black text-white shadow-sm'
                        : 'text-vault-dark hover:bg-white/60'
                    }`}
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    <span>Code</span>
                  </button>
                </div>

                {composerMode === 'code' && (
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    aria-label="Code language"
                    className="px-3 py-1.5 rounded-full bg-white/70 border border-white/80 text-xs font-mono font-medium text-vault-dark outline-none cursor-pointer"
                  >
                    {LANGUAGES.map((lang) => (
                      <option key={lang.id} value={lang.id}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Input Row */}
              {composerMode === 'text' ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder="Type a message to everyone in the playground..."
                    maxLength={800}
                    className="flex-1 bg-white/70 focus:bg-white/90 border border-white/80 rounded-full px-4 py-2.5 text-sm font-sans text-vault-dark placeholder:text-vault-muted/70 outline-none transition-all"
                  />
                  <button
                    type="submit"
                    disabled={!textInput.trim() || connectionStatus !== 'live'}
                    className="w-10 h-10 rounded-full bg-black text-white flex items-center justify-center hover:bg-[#333] active:scale-95 transition-all disabled:opacity-40 cursor-pointer shrink-0 shadow-sm"
                    title="Send message"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <textarea
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    rows={3}
                    placeholder="Paste or type your code here (Ctrl+Enter to send)..."
                    className="w-full bg-[#141414] text-[#f4f4f5] border border-black/20 rounded-2xl px-4 py-3 text-xs font-mono placeholder:text-white/40 outline-none resize-none"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-vault-muted font-sans">
                      Press Ctrl+Enter or click Send Code
                    </span>
                    <button
                      type="submit"
                      disabled={!codeInput.trim() || connectionStatus !== 'live'}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-black text-white text-xs font-medium uppercase tracking-wider hover:bg-[#333] active:scale-95 transition-all disabled:opacity-40 cursor-pointer shadow-sm"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send Code</span>
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>

          {/* Live Users Panel */}
          {showUsersList && (
            <aside className="w-full md:w-[230px] border-t md:border-t-0 md:border-l border-black/10 bg-white/20 p-4 flex flex-col gap-3 max-md:max-h-[140px] overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-vault-muted font-sans">
                  Live Users ({onlineUsers.length})
                </span>
              </div>

              <div className="flex md:flex-col gap-2 flex-wrap">
                {onlineUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-white/55 border border-white/80 shadow-sm"
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                    <span className="text-xs font-medium font-sans text-vault-dark truncate">
                      {u.name}
                      {u.id === joinedUser.id ? ' (You)' : ''}
                    </span>
                  </div>
                ))}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
};
