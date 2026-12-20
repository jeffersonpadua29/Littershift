import { createServer } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import next from "next";
import { Server, type Socket } from "socket.io";
import dictionaryWords from "an-array-of-english-words";
import type {
  Ack,
  ChatMessage,
  GameActivity,
  GameSettings,
  GameState,
  Identity,
  Player,
  RoomSnapshot,
} from "./src/lib/types";

type Room = RoomSnapshot & {
  tokens: Map<string, string>;
  hostToken: string;
  connections: Map<string, Set<string>>;
  chatLastSentAt: Map<string, number>;
  lastBroadcast: number;
};

type MemberCredentials = { code: string; memberId: string; token: string };
type JoinRequest = MemberCredentials & { name: string; avatar: string };
type SettingsRequest = MemberCredentials & Partial<GameSettings>;
type AnswerRequest = MemberCredentials & { word: string };
type ChatRequest = MemberCredentials & { text: string };

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const dev = process.env.NODE_ENV !== "production";
const socketOnly = process.env.SOCKET_SERVER_ONLY === "true";
const app = socketOnly ? null : next({ dev, hostname: "0.0.0.0", port });
const dictionary = new Set((dictionaryWords as string[]).map((word) => word.toLowerCase()));
const rooms = new Map<string, Room>();
let io: Server;
const starterWords = [
  "cat", "bed", "map", "cold", "plant", "crane", "train", "stone", "bright",
  "sound", "game", "play", "words", "shift", "brave", "smile", "light",
  "house", "music", "water", "green", "heart",
].filter((word) => dictionary.has(word));

const defaultSettings: GameSettings = { turnSeconds: 20, startingLives: 3, hostPlays: true };

function cleanName(value: unknown) {
  if (typeof value !== "string") return "Player";
  return value.trim().replace(/\s+/g, " ").slice(0, 18) || "Player";
}

function createPlayer(id: string, name: string, avatar: string, playing: boolean, lives: number): Player {
  return {
    id,
    name: cleanName(name),
    avatar: typeof avatar === "string" ? avatar.slice(0, 12) : "🌞",
    connected: true,
    playing,
    score: 0,
    lives,
    stats: { correct: 0, missed: 0, fastestMs: null, totalAnswerMs: 0 },
  };
}

function publicRoom(room: Room): RoomSnapshot {
  const { code, hostId, phase, players, settings, game, chat } = room;
  return { code, hostId, phase, players, settings, game, chat };
}

function publish(room: Room) {
  room.lastBroadcast = Date.now();
  io.to(room.code).emit("room:update", publicRoom(room));
}

function activity(text: string, kind: GameActivity["kind"]): GameActivity {
  return { id: randomUUID(), text, kind, at: Date.now() };
}

function addActivity(room: Room, text: string, kind: GameActivity["kind"]) {
  if (!room.game) return;
  room.game.activity = [activity(text, kind), ...room.game.activity].slice(0, 16);
}

function generateCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  do {
    code = Array.from(randomBytes(4), (byte) => alphabet[byte % alphabet.length]).join("");
  } while (rooms.has(code));
  return code;
}

function credentialsMatch(room: Room | undefined, credentials: MemberCredentials) {
  return Boolean(
    room &&
      credentials.code.toUpperCase() === room.code &&
      room.tokens.get(credentials.memberId) === credentials.token &&
      room.players.some((player) => player.id === credentials.memberId),
  );
}

function hostMatches(room: Room | undefined, credentials: MemberCredentials) {
  return credentialsMatch(room, credentials) &&
    room?.hostId === credentials.memberId &&
    room.hostToken === credentials.token;
}

function activePlayers(room: Room) {
  return room.players.filter((player) => player.playing && player.lives > 0);
}

function finishGame(room: Room) {
  room.phase = "results";
  if (room.game) {
    room.game.turnEndsAt = null;
    room.game.remainingMs = null;
  }
}

function advanceTurn(room: Room, reason: "answer" | "miss" | "skip", missedPlayer?: Player) {
  const game = room.game;
  if (!game) return;

  if (missedPlayer && reason === "miss") {
    missedPlayer.lives = Math.max(0, missedPlayer.lives - 1);
    missedPlayer.stats.missed += 1;
    addActivity(room, `${missedPlayer.name} ran out of time${missedPlayer.lives === 0 ? " and is out" : ""}.`, "miss");
  } else if (missedPlayer && reason === "skip") {
    addActivity(room, `${missedPlayer.name}'s turn was skipped.`, "system");
  }

  const alive = activePlayers(room);
  if (alive.length <= 1) {
    finishGame(room);
    publish(room);
    return;
  }

  const oldIndex = room.players.findIndex((player) => player.id === game.currentPlayerId);
  let nextPlayer: Player | undefined;
  for (let step = 1; step <= room.players.length; step += 1) {
    const candidate = room.players[(oldIndex + step + room.players.length) % room.players.length];
    if (candidate.playing && candidate.lives > 0) {
      nextPlayer = candidate;
      break;
    }
  }

  if (!nextPlayer) {
    finishGame(room);
    publish(room);
    return;
  }

  game.currentPlayerId = nextPlayer.id;
  game.turnStartedAt = Date.now();
  game.turnEndsAt = Date.now() + game.turnSeconds * 1000;
  game.remainingMs = null;
  publish(room);
}

function randomStarter() {
  return starterWords[Math.floor(Math.random() * starterWords.length)] ?? "cat";
}

function createGame(room: Room) {
  const word = randomStarter();
  const participants = room.players.filter((player) => player.playing && player.connected);
  for (const player of room.players) {
    player.score = 0;
    player.lives = room.settings.startingLives;
    player.stats = { correct: 0, missed: 0, fastestMs: null, totalAnswerMs: 0 };
  }
  room.phase = "playing";
  room.game = {
    word,
    chain: [word],
    usedWords: [word],
    currentPlayerId: participants[0].id,
    turnEndsAt: Date.now() + room.settings.turnSeconds * 1000,
    remainingMs: null,
    turnStartedAt: Date.now(),
    turnSeconds: room.settings.turnSeconds,
    activity: [activity(`The first word is ${word.toUpperCase()}. Let the chain begin!`, "system")],
  };
  publish(room);
}

function validReplacement(before: string, after: string) {
  if (!/^[a-z]+$/i.test(after) || before.length !== after.length) return false;
  let changed = 0;
  for (let index = 0; index < before.length; index += 1) {
    if (before[index] !== after[index]) changed += 1;
  }
  return changed === 1;
}

function identityFor(room: Room, memberId: string): Identity {
  return { memberId, token: room.tokens.get(memberId) ?? "" };
}

function enterSocketRoom(socket: Socket, room: Room, memberId: string) {
  socket.data.code = room.code;
  socket.data.memberId = memberId;
  let memberConnections = room.connections.get(memberId);
  if (!memberConnections) {
    memberConnections = new Set();
    room.connections.set(memberId, memberConnections);
  }
  memberConnections.add(socket.id);
  void socket.join(room.code);
}

function ackError<T>(ack: Ack<T>, error: string) {
  ack({ ok: false, error });
}

async function startServer() {
  if (app) await app.prepare();
  const allowedOrigins = new Set(
    (process.env.APP_ORIGINS ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
  if (socketOnly && allowedOrigins.size === 0) {
    throw new Error("Set APP_ORIGINS to the allowed Vercel origin before starting the Socket.IO server.");
  }

  const httpServer = createServer((request, response) => {
    if (!app) {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("LetterShift Socket.IO server is running.");
      return;
    }
    app.getRequestHandler()(request, response);
  });
  io = new Server(httpServer, socketOnly ? {
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) callback(null, true);
        else callback(new Error("Origin is not allowed."));
      },
      methods: ["GET", "POST"],
    },
  } : undefined);

  io.on("connection", (socket) => {
  socket.on("create-room", (payload: { name?: string; avatar?: string }, ack: Ack<{ room: RoomSnapshot; identity: Identity }>) => {
    const code = generateCode();
    const memberId = randomUUID();
    const token = randomBytes(24).toString("hex");
    const host = createPlayer(memberId, payload?.name ?? "Host", payload?.avatar ?? "🌞", defaultSettings.hostPlays, defaultSettings.startingLives);
    const room: Room = {
      code,
      hostId: memberId,
      hostToken: token,
      tokens: new Map([[memberId, token]]),
      connections: new Map(),
      chatLastSentAt: new Map(),
      phase: "lobby",
      players: [host],
      settings: { ...defaultSettings },
      game: null,
      chat: [],
      lastBroadcast: Date.now(),
    };
    rooms.set(code, room);
    enterSocketRoom(socket, room, memberId);
    ack({ ok: true, data: { room: publicRoom(room), identity: identityFor(room, memberId) } });
    publish(room);
  });

  socket.on("join-room", (payload: JoinRequest, ack: Ack<{ room: RoomSnapshot; identity: Identity }>) => {
    const room = rooms.get(payload?.code?.toUpperCase());
    if (!room) return ackError(ack, "That room has closed or the link is incorrect.");
    if (room.phase !== "lobby") return ackError(ack, "This game has already started. Ask the host for a new invite.");

    if (payload.memberId && payload.token && credentialsMatch(room, payload)) {
      const returning = room.players.find((player) => player.id === payload.memberId);
      if (returning) {
        returning.connected = true;
        enterSocketRoom(socket, room, returning.id);
        publish(room);
        return ack({ ok: true, data: { room: publicRoom(room), identity: identityFor(room, returning.id) } });
      }
    }

    if (room.players.length >= 12) return ackError(ack, "This room is full (12 players max).");
    const memberId = randomUUID();
    const token = randomBytes(24).toString("hex");
    room.tokens.set(memberId, token);
    room.players.push(createPlayer(memberId, payload.name, payload.avatar, true, room.settings.startingLives));
    enterSocketRoom(socket, room, memberId);
    publish(room);
    ack({ ok: true, data: { room: publicRoom(room), identity: identityFor(room, memberId) } });
  });

  socket.on("resume-room", (credentials: MemberCredentials, ack: Ack<{ room: RoomSnapshot; identity: Identity }>) => {
    const room = rooms.get(credentials?.code?.toUpperCase());
    if (!credentialsMatch(room, credentials)) return ackError(ack, "Your seat could not be restored. Rejoin using the invite link.");
    const player = room?.players.find((person) => person.id === credentials.memberId);
    if (!room || !player) return ackError(ack, "Your seat could not be restored. Rejoin using the invite link.");
    player.connected = true;
    enterSocketRoom(socket, room, player.id);
    publish(room);
    ack({ ok: true, data: { room: publicRoom(room), identity: identityFor(room, player.id) } });
  });

  socket.on("chat:send", (request: ChatRequest, ack: Ack<{ message: ChatMessage }>) => {
    if (
      !request ||
      typeof request.code !== "string" ||
      typeof request.memberId !== "string" ||
      typeof request.token !== "string"
    ) return ackError(ack, "Your seat is no longer active. Rejoin the room.");
    const room = rooms.get(request.code.toUpperCase());
    if (!credentialsMatch(room, request)) return ackError(ack, "Your seat is no longer active. Rejoin the room.");
    if (!room) return ackError(ack, "That room has closed.");

    const text = typeof request.text === "string"
      ? request.text.replace(/\s+/g, " ").trim().slice(0, 280)
      : "";
    if (!text) return ackError(ack, "Write a message before sending.");

    const now = Date.now();
    const lastSentAt = room.chatLastSentAt.get(request.memberId) ?? 0;
    if (now - lastSentAt < 750) return ackError(ack, "Please wait a moment before sending another message.");
    room.chatLastSentAt.set(request.memberId, now);

    const player = room.players.find((person) => person.id === request.memberId);
    if (!player) return ackError(ack, "Your seat is no longer active. Rejoin the room.");
    const message: ChatMessage = {
      id: randomUUID(),
      memberId: player.id,
      name: player.name,
      avatar: player.avatar,
      text,
      at: now,
    };
    room.chat = [...room.chat, message].slice(-100);
    publish(room);
    ack({ ok: true, data: { message } });
  });

  socket.on("host-settings", (request: SettingsRequest, ack: Ack<{ room: RoomSnapshot }>) => {
    const room = rooms.get(request?.code?.toUpperCase());
    if (!room || !hostMatches(room, request)) return ackError(ack, "Only the host can change game settings.");
    if (room?.phase !== "lobby") return ackError(ack, "Settings are locked after the game begins.");
    if (request.turnSeconds !== undefined && [10, 15, 20, 30, 45, 60].includes(request.turnSeconds)) room.settings.turnSeconds = request.turnSeconds;
    if (request.startingLives !== undefined && [1, 2, 3, 4, 5].includes(request.startingLives)) room.settings.startingLives = request.startingLives;
    if (request.hostPlays !== undefined) {
      room.settings.hostPlays = Boolean(request.hostPlays);
      const host = room.players.find((player) => player.id === room.hostId);
      if (host) host.playing = room.settings.hostPlays;
    }
    publish(room);
    ack({ ok: true, data: { room: publicRoom(room) } });
  });

  socket.on("host-kick", (request: MemberCredentials & { targetId: string }, ack: Ack<{ room: RoomSnapshot }>) => {
    const room = rooms.get(request?.code?.toUpperCase());
    if (!room || !hostMatches(room, request) || room.phase !== "lobby") return ackError(ack, "Players can only be removed by the host in the lobby.");
    if (request.targetId === room.hostId) return ackError(ack, "The host cannot remove themselves.");
    const target = room.players.find((player) => player.id === request.targetId);
    room.players = room.players.filter((player) => player.id !== request.targetId);
    room.tokens.delete(request.targetId);
    room.chatLastSentAt.delete(request.targetId);
    if (target) io.to(room.code).emit("player:removed", { memberId: target.id });
    publish(room);
    ack({ ok: true, data: { room: publicRoom(room) } });
  });

  socket.on("host-start", (credentials: MemberCredentials, ack: Ack<{ room: RoomSnapshot }>) => {
    const room = rooms.get(credentials?.code?.toUpperCase());
    if (!room || !hostMatches(room, credentials)) return ackError(ack, "Only the host can start the game.");
    const playing = room.players.filter((player) => player.playing && player.connected);
    if (playing.length < 2) return ackError(ack, "At least two connected players need to join the game.");
    if (room.phase !== "lobby" && room.phase !== "results") return ackError(ack, "The game is already in progress.");
    createGame(room);
    ack({ ok: true, data: { room: publicRoom(room) } });
  });

  socket.on("answer", (request: AnswerRequest, ack: Ack<{ room: RoomSnapshot }>) => {
    const room = rooms.get(request?.code?.toUpperCase());
    if (!credentialsMatch(room, request)) return ackError(ack, "Your seat is no longer active. Rejoin the room.");
    if (!room || room.phase !== "playing" || !room.game) return ackError(ack, "The game is not accepting answers right now.");
    if (room.game.currentPlayerId !== request.memberId) return ackError(ack, "It is not your turn yet.");
    if (room.game.turnEndsAt === null || Date.now() >= room.game.turnEndsAt) {
      advanceTurn(room, "miss", room.players.find((player) => player.id === request.memberId));
      return ackError(ack, "Time ran out. The next player is up.");
    }

    const word = typeof request.word === "string" ? request.word.trim().toLowerCase() : "";
    if (!validReplacement(room.game.word, word)) return ackError(ack, "Change exactly one letter without moving any others.");
    if (!dictionary.has(word)) return ackError(ack, "That word isn't in the English dictionary. Try another.");
    if (room.game.usedWords.includes(word)) return ackError(ack, "That word has already been used in this chain.");

    const player = room.players.find((person) => person.id === request.memberId);
    if (!player) return ackError(ack, "Your seat is no longer active. Rejoin the room.");
    const answerMs = Math.max(0, Date.now() - room.game.turnStartedAt);
    player.score += 10;
    player.stats.correct += 1;
    player.stats.totalAnswerMs += answerMs;
    player.stats.fastestMs = player.stats.fastestMs === null ? answerMs : Math.min(player.stats.fastestMs, answerMs);
    room.game.word = word;
    room.game.chain.push(word);
    room.game.usedWords.push(word);
    addActivity(room, `${player.name} changed it to ${word.toUpperCase()}!`, "answer");
    advanceTurn(room, "answer");
    ack({ ok: true, data: { room: publicRoom(room) } });
  });

  socket.on("host-pause", (credentials: MemberCredentials, ack: Ack<{ room: RoomSnapshot }>) => {
    const room = rooms.get(credentials?.code?.toUpperCase());
    if (!room || !hostMatches(room, credentials) || room.phase !== "playing" || !room.game?.turnEndsAt) return ackError(ack, "The game cannot be paused right now.");
    room.game.remainingMs = Math.max(0, room.game.turnEndsAt - Date.now());
    room.game.turnEndsAt = null;
    room.phase = "paused";
    addActivity(room, "The host paused the game.", "system");
    publish(room);
    ack({ ok: true, data: { room: publicRoom(room) } });
  });

  socket.on("host-resume", (credentials: MemberCredentials, ack: Ack<{ room: RoomSnapshot }>) => {
    const room = rooms.get(credentials?.code?.toUpperCase());
    if (!room || !hostMatches(room, credentials) || room.phase !== "paused" || !room.game) return ackError(ack, "The game cannot be resumed right now.");
    const remaining = room.game.remainingMs ?? 0;
    room.game.turnEndsAt = Date.now() + remaining;
    room.game.turnStartedAt = Date.now() - (room.game.turnSeconds * 1000 - remaining);
    room.game.remainingMs = null;
    room.phase = "playing";
    addActivity(room, "The host resumed the game.", "system");
    publish(room);
    ack({ ok: true, data: { room: publicRoom(room) } });
  });

  socket.on("host-skip", (credentials: MemberCredentials, ack: Ack<{ room: RoomSnapshot }>) => {
    const room = rooms.get(credentials?.code?.toUpperCase());
    if (!room || !hostMatches(room, credentials) || room.phase !== "playing" || !room.game) return ackError(ack, "A turn cannot be skipped right now.");
    const current = room.players.find((player) => player.id === room.game?.currentPlayerId);
    advanceTurn(room, "skip", current);
    ack({ ok: true, data: { room: publicRoom(room) } });
  });

  socket.on("host-end", (credentials: MemberCredentials, ack: Ack<{ room: RoomSnapshot }>) => {
    const room = rooms.get(credentials?.code?.toUpperCase());
    if (!room || !hostMatches(room, credentials) || !["playing", "paused"].includes(room.phase)) return ackError(ack, "The game has already ended.");
    finishGame(room);
    addActivity(room, "The host ended the game.", "system");
    publish(room);
    ack({ ok: true, data: { room: publicRoom(room) } });
  });

  socket.on("disconnect", () => {
    const code = socket.data.code as string | undefined;
    const memberId = socket.data.memberId as string | undefined;
    const room = code ? rooms.get(code) : undefined;
    if (!room || !memberId) return;
    const memberConnections = room.connections.get(memberId);
    memberConnections?.delete(socket.id);
    if (memberConnections && memberConnections.size > 0) return;
    room.connections.delete(memberId);
    const player = room.players.find((person) => person.id === memberId);
    if (player) {
      player.connected = false;
      publish(room);
    }
  });
  });

  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.phase === "playing" && room.game?.turnEndsAt && now >= room.game.turnEndsAt) {
        advanceTurn(room, "miss", room.players.find((player) => player.id === room.game?.currentPlayerId));
      } else if (now - room.lastBroadcast >= 1000) {
        publish(room);
      }
    }
  }, 250);

  httpServer.listen(port, "0.0.0.0", () => {
    console.log(socketOnly ? `LetterShift Socket.IO ready on port ${port}` : `LetterShift ready on http://localhost:${port}`);
  });
}

void startServer();
