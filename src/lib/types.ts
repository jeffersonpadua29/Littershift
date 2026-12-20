export type GamePhase = "lobby" | "playing" | "paused" | "results";

export type PlayerStats = {
  correct: number;
  missed: number;
  fastestMs: number | null;
  totalAnswerMs: number;
};

export type Player = {
  id: string;
  name: string;
  avatar: string;
  connected: boolean;
  playing: boolean;
  score: number;
  lives: number;
  stats: PlayerStats;
};

export type GameSettings = {
  turnSeconds: number;
  startingLives: number;
  hostPlays: boolean;
};

export type GameActivity = {
  id: string;
  text: string;
  kind: "answer" | "miss" | "system";
  at: number;
};

export type ChatMessage = {
  id: string;
  memberId: string;
  name: string;
  avatar: string;
  text: string;
  at: number;
};

export type GameState = {
  word: string;
  chain: string[];
  usedWords: string[];
  currentPlayerId: string;
  turnEndsAt: number | null;
  remainingMs: number | null;
  turnStartedAt: number;
  turnSeconds: number;
  activity: GameActivity[];
};

export type RoomSnapshot = {
  code: string;
  hostId: string;
  phase: GamePhase;
  players: Player[];
  settings: GameSettings;
  game: GameState | null;
  chat: ChatMessage[];
};

export type Identity = {
  memberId: string;
  token: string;
};

export type Ack<T = undefined> = (result: { ok: true; data?: T } | { ok: false; error: string }) => void;
