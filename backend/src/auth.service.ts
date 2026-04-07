import { randomUUID } from 'node:crypto';
import {
  Injectable,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { compare, hash } from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { DatabaseService } from './database.service';
import { AuthPayload, UserRecord } from './types';

type UserRow = {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  created_at: Date;
};

@Injectable()
export class AuthService {
  constructor(private readonly databaseService: DatabaseService) {}

  async register(input: {
    name?: string;
    email?: string;
    password?: string;
  }): Promise<{ token: string; user: UserRecord }> {
    const name = input.name?.trim();
    const email = input.email?.trim().toLowerCase();
    const password = input.password?.trim();

    if (!name || !email || !password) {
      throw new UnauthorizedException('Name, email, and password are required.');
    }

    if (password.length < 6) {
      throw new UnauthorizedException(
        'Password must be at least 6 characters long.',
      );
    }

    const existingUser = await this.databaseService.query<UserRow>(
      'SELECT * FROM users WHERE email = $1',
      [email],
    );

    if (existingUser.rowCount) {
      throw new ConflictException('User with this email already exists.');
    }

    const passwordHash = await hash(password, 10);
    const result = await this.databaseService.query<UserRow>(
      `
        INSERT INTO users (id, name, email, password_hash)
        VALUES ($1, $2, $3, $4)
        RETURNING id, name, email, password_hash, created_at
      `,
      [randomUUID(), name, email, passwordHash],
    );

    const user = this.toUserRecord(result.rows[0]);
    return { token: this.signToken(user), user };
  }

  async login(input: {
    email?: string;
    password?: string;
  }): Promise<{ token: string; user: UserRecord }> {
    const email = input.email?.trim().toLowerCase();
    const password = input.password?.trim();

    if (!email || !password) {
      throw new UnauthorizedException('Email and password are required.');
    }

    const result = await this.databaseService.query<UserRow>(
      'SELECT * FROM users WHERE email = $1',
      [email],
    );

    const userRow = result.rows[0];
    if (!userRow) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const passwordMatches = await compare(password, userRow.password_hash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const user = this.toUserRecord(userRow);
    return { token: this.signToken(user), user };
  }

  async getUserFromToken(token: string): Promise<UserRecord> {
    let payload: AuthPayload;

    try {
      payload = jwt.verify(token, this.getJwtSecret()) as AuthPayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired token.');
    }

    const result = await this.databaseService.query<UserRow>(
      'SELECT * FROM users WHERE id = $1',
      [payload.sub],
    );

    const userRow = result.rows[0];
    if (!userRow) {
      throw new UnauthorizedException('User not found.');
    }

    return this.toUserRecord(userRow);
  }

  async requireUserFromAuthHeader(
    authorizationHeader?: string,
  ): Promise<UserRecord> {
    const token = authorizationHeader?.startsWith('Bearer ')
      ? authorizationHeader.slice(7)
      : undefined;

    if (!token) {
      throw new UnauthorizedException('Missing bearer token.');
    }

    return this.getUserFromToken(token);
  }

  private signToken(user: UserRecord) {
    return jwt.sign(
      {
        sub: user.id,
        name: user.name,
        email: user.email,
      } satisfies AuthPayload,
      this.getJwtSecret(),
      { expiresIn: '7d' },
    );
  }

  private getJwtSecret() {
    return process.env.JWT_SECRET ?? 'change-me-in-production';
  }

  private toUserRecord(user: UserRow): UserRecord {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.created_at.toISOString(),
    };
  }
}
