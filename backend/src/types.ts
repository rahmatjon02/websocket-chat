export type UserRecord = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
};

export type AuthPayload = {
  sub: string;
  name: string;
  email: string;
};

export type ChatSummary = {
  id: string;
  title: string;
  createdAt: string;
  lastMessage: string | null;
  lastMessageAt: string | null;
  lastMessageUser: string | null;
  messageCount: number;
};

export type ChatMessage = {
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
