# Next.js + NestJS Messenger

Simple messenger where:

- `backend` is a NestJS API + WebSocket server
- `frontend` is a Next.js messenger UI
- `PostgreSQL` stores users, chats, and messages

## Local run

Install dependencies:

```bash
npm install
```

Create a PostgreSQL database, for example:

```bash
createdb websocket_app
```

Copy environment files:

```bash
backend/.env.example -> backend/.env
frontend/.env.local.example -> frontend/.env.local
```

Start backend:

```bash
npm run dev:backend
```

Start frontend in another terminal:

```bash
npm run dev:frontend
```

## Environment variables

Backend:

```bash
PORT=4000
FRONTEND_URL=http://localhost:3000
DATABASE_URL=postgres://postgres:postgres@localhost:5432/websocket_app
JWT_SECRET=replace-with-a-long-secret
```

Frontend:

```bash
NEXT_PUBLIC_API_URL=http://localhost:4000/api
NEXT_PUBLIC_SOCKET_URL=http://localhost:4000
```

## Features

- registration and login
- JWT auth for API and WebSocket
- chat sidebar with message previews
- Telegram-style message area
- persistent messages in PostgreSQL

## Production notes

- deploy `backend` as a Node.js service with access to PostgreSQL
- deploy `frontend` as a Next.js app
- set `NEXT_PUBLIC_API_URL` to your backend API URL
- set `NEXT_PUBLIC_SOCKET_URL` to your backend socket URL
- set `FRONTEND_URL` on backend to your frontend domain
- set a strong `JWT_SECRET`

## Docker deploy on a server

Create a server env file from [.env.server.example](c:\Desktop\websocket\.env.server.example):

```bash
cp .env.server.example .env
```

Then edit `.env` and set:

- `POSTGRES_PASSWORD`
- `JWT_SECRET`
- `FRONTEND_URL`
- `NEXT_PUBLIC_API_URL`
- `NEXT_PUBLIC_SOCKET_URL`

Start everything:

```bash
docker compose up -d --build
```

Check logs:

```bash
docker compose logs -f
```

Stop:

```bash
docker compose down
```
