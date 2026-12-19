# LetterShift

LetterShift is a real-time word-chain party game built with Next.js, TypeScript, Tailwind CSS, Framer Motion, and Socket.IO.

## Run locally

Requires Node.js 20 or newer.

```sh
npm install
npm run dev
```

Open `http://localhost:3000`, create a room, and join its invitation link from another browser or device. For friends outside your local network, deploy the app to a server with a public URL and persistent WebSocket support.

## Production

```sh
npm run typecheck
npm run build
npm start
```

`npm start` starts the custom Next.js and Socket.IO server. Use a Node.js host that supports long-running processes and WebSocket connections; a static site host or a serverless-only deployment is not sufficient.

## Room storage

Rooms currently live in server memory. They need no database to play, but are cleared when the server restarts, and a single app process should serve each room. For restart recovery or multiple app instances, add shared persistence and a Socket.IO adapter (for example, Redis). No database credentials are required for local development.
# Lettershift
# Littershift
# Littershift
