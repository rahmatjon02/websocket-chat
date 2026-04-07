import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { AuthService } from './auth.service';
import { ChatService } from './chat.service';

@Controller('chats')
export class ChatController {
  constructor(
    private readonly authService: AuthService,
    private readonly chatService: ChatService,
  ) {}

  @Get()
  async listChats(@Headers('authorization') authorization?: string) {
    await this.authService.requireUserFromAuthHeader(authorization);
    return this.chatService.listChats();
  }

  @Post()
  async createChat(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: { title?: string },
  ) {
    await this.authService.requireUserFromAuthHeader(authorization);
    return this.chatService.createChat(body);
  }

  @Get(':chatId/messages')
  async getMessages(
    @Headers('authorization') authorization: string | undefined,
    @Param('chatId') chatId: string,
  ) {
    await this.authService.requireUserFromAuthHeader(authorization);
    return this.chatService.getMessages(chatId);
  }
}
