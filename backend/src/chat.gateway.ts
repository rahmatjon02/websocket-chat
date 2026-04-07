import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { AuthService } from './auth.service';
import { ChatService } from './chat.service';
import { UserRecord } from './types';

type AuthenticatedSocket = Socket & {
  data: {
    user?: UserRecord;
  };
};

@WebSocketGateway({
  cors: {
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    credentials: true,
  },
})
export class ChatGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly authService: AuthService,
    private readonly chatService: ChatService,
  ) {}

  async handleConnection(client: AuthenticatedSocket) {
    const token = this.readToken(client);

    if (!token) {
      client.emit('chat:error', { message: 'Missing socket token.' });
      client.disconnect();
      return;
    }

    try {
      const user = await this.authService.getUserFromToken(token);
      client.data.user = user;

      const chats = await this.chatService.listChats();
      await Promise.all(
        chats.map((chat) => client.join(this.getChatRoom(chat.id))),
      );

      client.emit('chat:ready', {
        user,
        chats,
      });
    } catch {
      client.emit('chat:error', { message: 'Socket authentication failed.' });
      client.disconnect();
    }
  }

  @SubscribeMessage('chat:send')
  async handleMessage(
    @MessageBody()
    payload: {
      chatId?: string;
      body?: string;
    },
    @ConnectedSocket() client: AuthenticatedSocket,
  ) {
    const user = client.data.user;
    if (!user) {
      client.emit('chat:error', { message: 'Unauthorized socket session.' });
      return;
    }

    try {
      const message = await this.chatService.createMessage({
        chatId: payload.chatId,
        body: payload.body,
        user,
      });

      this.server
        .to(this.getChatRoom(message.chatId))
        .emit('chat:message', message);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to send message.';
      client.emit('chat:error', { message });
    }
  }

  private readToken(client: Socket) {
    const authToken =
      typeof client.handshake.auth.token === 'string'
        ? client.handshake.auth.token
        : undefined;

    const authorizationHeader =
      typeof client.handshake.headers.authorization === 'string'
        ? client.handshake.headers.authorization
        : undefined;

    if (authToken) {
      return authToken;
    }

    if (authorizationHeader?.startsWith('Bearer ')) {
      return authorizationHeader.slice(7);
    }

    return undefined;
  }

  private getChatRoom(chatId: string) {
    return `chat:${chatId}`;
  }
}
