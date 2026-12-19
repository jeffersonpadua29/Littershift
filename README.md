# LetterShift

LetterShift is a real-time word-chain party game built with Next.js, TypeScript, Tailwind CSS, Framer Motion, and Socket.IO.

## Run locally

Requires Node.js 20 or newer.

```sh
npm install
npm run dev
```

Open `http://localhost:3000`, create a room, and join its invitation link from another browser or device.

## Deploy the website on Vercel

Create a Vercel project from this repository and set `NEXT_PUBLIC_SOCKET_URL` to the public URL of your Socket.IO service before deploying. Vercel builds the Next.js app with its standard Next.js build; do not configure a custom start command.

## Run the Socket.IO service

Deploy this repository a second time as a long-running Node.js service on Railway, Render, or another host with WebSocket support:

- Build command: `npm ci`
- Start command: `npm run start:socket`
- `APP_ORIGINS`: the exact Vercel site origin, such as `https://lettershift.vercel.app` (no trailing slash). Separate multiple allowed origins with commas.

The service uses the host-provided `PORT`. Copy its public URL into Vercel as `NEXT_PUBLIC_SOCKET_URL`, then redeploy the Vercel app. Keep one Socket.IO instance: room state is held in its memory.

For local development, `npm run dev` still starts the combined Next.js and Socket.IO server. To run the combined production server yourself, use `npm run build` followed by `npm start`.

## Room storage

Rooms currently live in Socket.IO server memory. They need no database to play, but are cleared when that service restarts. For restart recovery or multiple app instances, add shared persistence and a Socket.IO adapter (for example, Redis).
