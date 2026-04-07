import { randomUUID } from 'node:crypto';
import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { DatabaseService } from './database.service';
import { ChatMessage, ChatSummary, UserRecord } from './types';

type ChatRow = {
  id: string;
  title: string;
  created_at: Date;
  last_message: string | null;
  last_message_at: Date | null;
  last_message_user: string | null;
  message_count: string;
};

type MessageRow = {
  id: string;
  chat_id: string;
  body: string;
  created_at: Date;
  user_id: string;
  user_name: string;
  user_email: string;
};

type ChatIdRow = {
  id: string;
};

@Injectable()
export class ChatService {
  constructor(private readonly databaseService: DatabaseService) {}

  async listChats(): Promise<ChatSummary[]> {
    const result = await this.databaseService.query<ChatRow>(`
      SELECT
        c.id,
        c.title,
        c.created_at,
        lm.body AS last_message,
        lm.created_at AS last_message_at,
        u.name AS last_message_user,
        COUNT(m.id)::text AS message_count
      FROM chats c
      LEFT JOIN messages m ON m.chat_id = c.id
      LEFT JOIN LATERAL (
        SELECT body, created_at, user_id
        FROM messages
        WHERE chat_id = c.id
        ORDER BY created_at DESC
        LIMIT 1
      ) lm ON TRUE
      LEFT JOIN users u ON u.id = lm.user_id
      GROUP BY c.id, lm.body, lm.created_at, u.name
      ORDER BY COALESCE(lm.created_at, c.created_at) DESC
    `);

    return result.rows.map((row) => ({
      id: row.id,
      title: row.title,
      createdAt: row.created_at.toISOString(),
      lastMessage: row.last_message,
      lastMessageAt: row.last_message_at?.toISOString() ?? null,
      lastMessageUser: row.last_message_user,
      messageCount: Number(row.message_count),
    }));
  }

  async createChat(input: { title?: string }): Promise<ChatSummary> {
    const title = input.title?.trim();
    if (!title) {
      throw new UnauthorizedException('Chat title is required.');
    }

    const slugBase = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const slug = `${slugBase || 'chat'}-${Date.now()}`;

    const result = await this.databaseService.query<ChatIdRow>(
      `
        INSERT INTO chats (id, title, slug)
        VALUES ($1, $2, $3)
        RETURNING id
      `,
      [randomUUID(), title, slug],
    );

    const chats = await this.listChats();
    const chat = chats.find((item) => item.id === result.rows[0].id);
    if (!chat) {
      throw new NotFoundException('Chat was created but not found.');
    }

    return chat;
  }

  async getMessages(chatId: string): Promise<ChatMessage[]> {
    await this.ensureChatExists(chatId);

    const result = await this.databaseService.query<MessageRow>(
      `
        SELECT
          m.id,
          m.chat_id,
          m.body,
          m.created_at,
          u.id AS user_id,
          u.name AS user_name,
          u.email AS user_email
        FROM messages m
        INNER JOIN users u ON u.id = m.user_id
        WHERE m.chat_id = $1
        ORDER BY m.created_at ASC
      `,
      [chatId],
    );

    return result.rows.map((row) => this.toChatMessage(row));
  }

  async createMessage(input: {
    chatId?: string;
    body?: string;
    user: UserRecord;
  }): Promise<ChatMessage> {
    const chatId = input.chatId?.trim();
    const body = input.body?.trim();

    if (!chatId || !body) {
      throw new UnauthorizedException('Chat and message body are required.');
    }

    await this.ensureChatExists(chatId);

    const result = await this.databaseService.query<MessageRow>(
      `
        INSERT INTO messages (id, chat_id, user_id, body)
        VALUES ($1, $2, $3, $4)
        RETURNING id, chat_id, body, created_at
      `,
      [randomUUID(), chatId, input.user.id, body],
    );

    const createdMessage = result.rows[0];
    return {
      id: createdMessage.id,
      chatId: createdMessage.chat_id,
      body: createdMessage.body,
      createdAt: createdMessage.created_at.toISOString(),
      user: {
        id: input.user.id,
        name: input.user.name,
        email: input.user.email,
      },
    };
  }

  private async ensureChatExists(chatId: string) {
    const result = await this.databaseService.query<ChatIdRow>(
      'SELECT id FROM chats WHERE id = $1',
      [chatId],
    );

    if (!result.rowCount) {
      throw new NotFoundException('Chat not found.');
    }
  }

  private toChatMessage(row: MessageRow): ChatMessage {
    return {
      id: row.id,
      chatId: row.chat_id,
      body: row.body,
      createdAt: row.created_at.toISOString(),
      user: {
        id: row.user_id,
        name: row.user_name,
        email: row.user_email,
      },
    };
  }
}
