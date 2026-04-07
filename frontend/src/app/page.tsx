'use client';

import {
  FormEvent,
  useEffect,
  useRef,
  useState,
  useTransition,
} from 'react';
import { io, Socket } from 'socket.io-client';

type SessionUser = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
};

type ChatSummary = {
  id: string;
  title: string;
  createdAt: string;
  lastMessage: string | null;
  lastMessageAt: string | null;
  lastMessageUser: string | null;
  messageCount: number;
};

type ChatMessage = {
  id: string;
  chatId: string;
  body: string;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
};

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? '/api';
const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL;
const sessionStorageKey = 'messenger-session-token';

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    },
  });

  if (!response.ok) {
    const fallbackMessage = 'Request failed.';

    try {
      const payload = (await response.json()) as { message?: string };
      throw new Error(payload.message ?? fallbackMessage);
    } catch (error) {
      if (error instanceof Error && error.message !== 'Unexpected end of JSON input') {
        throw error;
      }

      throw new Error(fallbackMessage);
    }
  }

  return (await response.json()) as T;
}

function formatRelativeTime(timestamp: string | null) {
  if (!timestamp) {
    return 'No messages yet';
  }

  return new Intl.DateTimeFormat('en', {
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    day: 'numeric',
  }).format(new Date(timestamp));
}

export default function HomePage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [token, setToken] = useState('');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [status, setStatus] = useState('Waiting for session');
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [activeChatId, setActiveChatId] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [newChatTitle, setNewChatTitle] = useState('');
  const [isPending, startTransition] = useTransition();
  const [isBooting, setIsBooting] = useState(true);
  const [hasCheckedStorage, setHasCheckedStorage] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeChatIdRef = useRef('');

  useEffect(() => {
    const savedToken = window.localStorage.getItem(sessionStorageKey);
    if (!savedToken) {
      setHasCheckedStorage(true);
      setIsBooting(false);
      return;
    }

    setToken(savedToken);
    setHasCheckedStorage(true);
  }, []);

  useEffect(() => {
    if (!hasCheckedStorage) {
      return;
    }

    if (!token) {
      setIsBooting(false);
      return;
    }

    let cancelled = false;

    async function bootstrapSession() {
      try {
        const [sessionUser, chatList] = await Promise.all([
          apiRequest<SessionUser>('/auth/me', {}, token),
          apiRequest<ChatSummary[]>('/chats', {}, token),
        ]);

        if (cancelled) {
          return;
        }

        setUser(sessionUser);
        setChats(chatList);
        setActiveChatId((current) => current || chatList[0]?.id || '');
        setStatus('Session restored');
      } catch (error) {
        if (cancelled) {
          return;
        }

        setAuthError(error instanceof Error ? error.message : 'Failed to restore session.');
        window.localStorage.removeItem(sessionStorageKey);
        setToken('');
        setUser(null);
      } finally {
        if (!cancelled) {
          setIsBooting(false);
        }
      }
    }

    bootstrapSession();

    return () => {
      cancelled = true;
    };
  }, [hasCheckedStorage, token]);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    if (!token || !user) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      return;
    }

    const socket = io(socketUrl, {
      transports: ['websocket'],
      withCredentials: true,
      auth: { token },
    });

    socket.on('connect', () => {
      setStatus('Live connection online');
    });

    socket.on('disconnect', () => {
      setStatus('Live connection offline');
    });

    socket.on('chat:ready', (payload: { chats: ChatSummary[] }) => {
      setChats(payload.chats);
      setActiveChatId((current) => current || payload.chats[0]?.id || '');
    });

    socket.on('chat:message', (message: ChatMessage) => {
      setChats((current) =>
        [...current]
          .map((chat) =>
            chat.id === message.chatId
              ? {
                  ...chat,
                  lastMessage: message.body,
                  lastMessageAt: message.createdAt,
                  lastMessageUser: message.user.name,
                  messageCount: chat.messageCount + 1,
                }
              : chat,
          )
          .sort((left, right) => {
            const leftTime = left.lastMessageAt ?? left.createdAt;
            const rightTime = right.lastMessageAt ?? right.createdAt;
            return new Date(rightTime).getTime() - new Date(leftTime).getTime();
          }),
      );

      setMessages((current) => {
        if (activeChatIdRef.current === message.chatId) {
          return [...current, message];
        }

        return current;
      });
    });

    socket.on('chat:error', (payload: { message: string }) => {
      setStatus(payload.message);
    });

    socketRef.current = socket;

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, user]);

  useEffect(() => {
    if (!token || !activeChatId) {
      return;
    }

    let cancelled = false;

    async function loadMessages() {
      try {
        const chatMessages = await apiRequest<ChatMessage[]>(
          `/chats/${activeChatId}/messages`,
          {},
          token,
        );

        if (!cancelled) {
          setMessages(chatMessages);
        }
      } catch (error) {
        if (!cancelled) {
          setStatus(error instanceof Error ? error.message : 'Failed to load messages.');
        }
      }
    }

    loadMessages();

    return () => {
      cancelled = true;
    };
  }, [activeChatId, token]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) {
      return;
    }

    element.scrollTop = element.scrollHeight;
  }, [messages]);

  const activeChat = chats.find((chat) => chat.id === activeChatId) ?? null;

  const handleAuthSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError('');

    startTransition(async () => {
      try {
        const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
        const payload =
          mode === 'login'
            ? { email: authEmail, password: authPassword }
            : { name: authName, email: authEmail, password: authPassword };

        const result = await apiRequest<{ token: string; user: SessionUser }>(
          endpoint,
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
        );

        window.localStorage.setItem(sessionStorageKey, result.token);
        setToken(result.token);
        setUser(result.user);
        setAuthName('');
        setAuthEmail('');
        setAuthPassword('');
        setStatus('Authenticated');
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : 'Authentication failed.');
      }
    });
  };

  const handleCreateChat = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || !newChatTitle.trim()) {
      return;
    }

    startTransition(async () => {
      try {
        const chat = await apiRequest<ChatSummary>(
          '/chats',
          {
            method: 'POST',
            body: JSON.stringify({ title: newChatTitle }),
          },
          token,
        );

        setChats((current) => [chat, ...current]);
        setActiveChatId(chat.id);
        setNewChatTitle('');
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Failed to create chat.');
      }
    });
  };

  const handleSendMessage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const socket = socketRef.current;

    if (!socket || !activeChatId || !draft.trim()) {
      return;
    }

    socket.emit('chat:send', {
      chatId: activeChatId,
      body: draft,
    });

    setDraft('');
  };

  const handleLogout = () => {
    window.localStorage.removeItem(sessionStorageKey);
    socketRef.current?.disconnect();
    socketRef.current = null;
    setToken('');
    setUser(null);
    setChats([]);
    setMessages([]);
    setActiveChatId('');
    setStatus('Signed out');
  };

  if (isBooting) {
    return (
      <main className="shell shellCenter">
        <section className="authCard">
          <p className="eyebrow">NestJS + Next.js messenger</p>
          <h1>Restoring your workspace</h1>
          <p className="muted">Checking saved session and loading chats.</p>
        </section>
      </main>
    );
  }

  if (!user || !token) {
    return (
      <main className="shell shellCenter">
        <section className="authCard">
          <div className="authIntro">
            <p className="eyebrow">Realtime messenger</p>
            <h1>Login or create your account</h1>
            <p className="muted">
              Users are stored in PostgreSQL, then messages flow through WebSocket in real time.
            </p>
          </div>

          <div className="authTabs">
            <button
              className={mode === 'login' ? 'tabButton active' : 'tabButton'}
              type="button"
              onClick={() => setMode('login')}
            >
              Login
            </button>
            <button
              className={mode === 'register' ? 'tabButton active' : 'tabButton'}
              type="button"
              onClick={() => setMode('register')}
            >
              Register
            </button>
          </div>

          <form className="authForm" onSubmit={handleAuthSubmit}>
            {mode === 'register' ? (
              <label>
                Name
                <input
                  value={authName}
                  onChange={(event) => setAuthName(event.target.value)}
                  placeholder="Your display name"
                />
              </label>
            ) : null}

            <label>
              Email
              <input
                value={authEmail}
                onChange={(event) => setAuthEmail(event.target.value)}
                placeholder="you@example.com"
                type="email"
              />
            </label>

            <label>
              Password
              <input
                value={authPassword}
                onChange={(event) => setAuthPassword(event.target.value)}
                placeholder="At least 6 characters"
                type="password"
              />
            </label>

            {authError ? <p className="errorText">{authError}</p> : null}

            <button className="primaryButton" disabled={isPending} type="submit">
              {isPending
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Login'
                  : 'Create account'}
            </button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="shell">
      <section className="messenger">
        <aside className="sidebar">
          <div className="sidebarTop">
            <div>
              <p className="eyebrow">Workspace</p>
              <h2>{user.name}</h2>
              <p className="muted">{user.email}</p>
            </div>
            <button className="ghostButton" onClick={handleLogout} type="button">
              Logout
            </button>
          </div>

          <form className="createChatForm" onSubmit={handleCreateChat}>
            <input
              value={newChatTitle}
              onChange={(event) => setNewChatTitle(event.target.value)}
              placeholder="New chat title"
            />
            <button className="primaryButton" disabled={isPending} type="submit">
              New chat
            </button>
          </form>

          <div className="chatList">
            {chats.map((chat) => (
              <button
                className={activeChatId === chat.id ? 'chatRow active' : 'chatRow'}
                key={chat.id}
                onClick={() => setActiveChatId(chat.id)}
                type="button"
              >
                <div className="chatRowHeader">
                  <strong>{chat.title}</strong>
                  <span>{formatRelativeTime(chat.lastMessageAt)}</span>
                </div>
                <p>
                  {chat.lastMessage
                    ? `${chat.lastMessageUser ?? 'Unknown'}: ${chat.lastMessage}`
                    : 'Start the conversation'}
                </p>
              </button>
            ))}
          </div>
        </aside>

        <section className="conversation">
          <header className="conversationHeader">
            <div>
              <p className="eyebrow">Live chat</p>
              <h1>{activeChat?.title ?? 'Choose a chat'}</h1>
            </div>
            <p className="muted">{status}</p>
          </header>

          <div className="messageStream" ref={scrollRef}>
            {activeChat ? (
              messages.length ? (
                messages.map((message) => {
                  const ownMessage = message.user.id === user.id;

                  return (
                    <article
                      className={ownMessage ? 'bubble bubbleOwn' : 'bubble'}
                      key={message.id}
                    >
                      <div className="bubbleMeta">
                        <strong>{ownMessage ? 'You' : message.user.name}</strong>
                        <span>{formatRelativeTime(message.createdAt)}</span>
                      </div>
                      <p>{message.body}</p>
                    </article>
                  );
                })
              ) : (
                <div className="emptyState">
                  <h3>No messages yet</h3>
                  <p>Send the first message and it will be saved in PostgreSQL.</p>
                </div>
              )
            ) : (
              <div className="emptyState">
                <h3>No chat selected</h3>
                <p>Create a chat on the left or choose one from the list.</p>
              </div>
            )}
          </div>

          <form className="composer" onSubmit={handleSendMessage}>
            <input
              disabled={!activeChat}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={
                activeChat ? 'Write a message...' : 'Select a chat to start typing'
              }
              value={draft}
            />
            <button className="primaryButton" disabled={!activeChat || !draft.trim()} type="submit">
              Send
            </button>
          </form>
        </section>
      </section>
    </main>
  );
}
