"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowUpRight, Check, Clock3, Copy, Crown, Heart, Link2, LoaderCircle,
  MessageCircle, Send, Sparkles, Volume2, VolumeX, Wifi, WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { readIdentity, saveIdentity } from "@/lib/identity";
import { getSocket } from "@/lib/socket";
import type { Identity, Player, RoomSnapshot } from "@/lib/types";
import { RoomChat } from "@/components/room-chat";

const avatars = ["🦊", "🐸", "🐼", "🐯", "🐙", "🦄", "🐻", "🐨"];
const avatarColors = ["avatar-blue", "avatar-coral", "avatar-yellow", "avatar-mint"];

function useClock() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 120);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function playTone(frequency: number, duration = 0.13) {
  try {
    const AudioContextConstructor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) return;
    const context = new AudioContextConstructor();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.055, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + duration);
    oscillator.onended = () => { void context.close(); };
  } catch {
    // Audio is an optional flourish; gameplay does not depend on it.
  }
}

export function JoinScreen({ code }: { code: string }) {
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [loadingSeat, setLoadingSeat] = useState(true);
  const [restoreError, setRestoreError] = useState("");
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(avatars[0]);
  const [joinError, setJoinError] = useState("");
  const [draft, setDraft] = useState("");
  const [answerError, setAnswerError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [copied, setCopied] = useState(false);
  const [kicked, setKicked] = useState(false);
  const [shareError, setShareError] = useState("");
  const now = useClock();
  const reduceMotion = useReducedMotion();
  const socket = getSocket();

  const applySnapshot = useCallback((snapshot: RoomSnapshot) => {
    setRoom(snapshot);
    setLoadingSeat(false);
  }, []);

  useEffect(() => {
    const socket = getSocket();
    let activeIdentity = readIdentity(code);
    if (activeIdentity) setIdentity(activeIdentity);

    const resume = () => {
      activeIdentity = readIdentity(code);
      if (!activeIdentity) {
        setLoadingSeat(false);
        return;
      }
      setIdentity(activeIdentity);
      socket.emit("resume-room", { code, ...activeIdentity }, (result: { ok: boolean; error?: string; data?: { room: RoomSnapshot } }) => {
        if (result.ok && result.data) {
          setRestoreError("");
          applySnapshot(result.data.room);
        } else {
          setIdentity(null);
          setLoadingSeat(false);
          setRestoreError(result.error || "Your saved seat could not be restored.");
        }
      });
    };
    const update = (snapshot: RoomSnapshot) => {
      if (snapshot.code === code) applySnapshot(snapshot);
    };
    const removed = (payload: { memberId: string }) => {
      const current = readIdentity(code);
      if (current?.memberId === payload.memberId) {
        localStorage.removeItem(`lettershift:${code}`);
        setIdentity(null);
        setRoom(null);
        setKicked(true);
        setLoadingSeat(false);
      }
    };
    socket.on("connect", resume);
    socket.on("room:update", update);
    socket.on("player:removed", removed);
    if (socket.connected) resume();
    return () => {
      socket.off("connect", resume);
      socket.off("room:update", update);
      socket.off("player:removed", removed);
    };
  }, [applySnapshot, code]);

  const me = room?.players.find((player) => player.id === identity?.memberId);
  const currentPlayer = room?.game?.currentPlayerId
    ? room.players.find((player) => player.id === room.game?.currentPlayerId)
    : undefined;
  const isMyTurn = room?.phase === "playing" && room.game?.currentPlayerId === identity?.memberId;
  const secondsLeft = useMemo(() => {
    if (!room?.game) return 0;
    if (room.phase === "paused") return Math.ceil((room.game.remainingMs ?? 0) / 1000);
    if (!room.game.turnEndsAt) return 0;
    return Math.max(0, Math.ceil((room.game.turnEndsAt - now) / 1000));
  }, [now, room]);
  const timeProgress = room?.game
    ? room.phase === "paused"
      ? (room.game.remainingMs ?? 0) / (room.game.turnSeconds * 1000)
      : Math.max(0, (room.game.turnEndsAt! - now) / (room.game.turnSeconds * 1000))
    : 1;
  const activityId = room?.game?.activity[0]?.id;

  useEffect(() => {
    if (activityId && soundOn && room?.game?.activity[0]?.kind === "answer") playTone(680, 0.17);
  }, [activityId, room?.game?.activity, soundOn]);

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setJoinError("");
    const prior = readIdentity(code);
    socket.emit("join-room", {
      code,
      name: name.trim() || "Player",
      avatar,
      ...(prior ?? {}),
    }, (result: {
      ok: boolean;
      error?: string;
      data?: { room: RoomSnapshot; identity: Identity };
    }) => {
      if (!result.ok || !result.data) {
        setJoinError(result.error || "Couldn't join this room. Try again.");
        return;
      }
      saveIdentity(code, result.data.identity);
      setIdentity(result.data.identity);
      applySnapshot(result.data.room);
      setRestoreError("");
      setKicked(false);
    });
  }

  function submitAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!identity || !draft.trim() || submitting) return;
    setSubmitting(true);
    setAnswerError("");
    socket.emit("answer", { code, ...identity, word: draft }, (result: { ok: boolean; error?: string }) => {
      setSubmitting(false);
      if (!result.ok) {
        setAnswerError(result.error || "That answer didn't go through.");
        if (result.error?.startsWith("Time ran out")) setDraft("");
        return;
      }
      setDraft("");
      playTone(490, 0.1);
    });
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setShareError("Copy isn't available in this browser. You can copy the link from the address bar.");
    }
  }

  async function shareInvite() {
    setShareError("");
    try {
      if (navigator.share) await navigator.share({ title: "Join my LetterShift game", url: window.location.href });
      else await copyInvite();
    } catch (error) {
      if (error instanceof Error && error.name !== "AbortError") setShareError("Your browser couldn't open the share menu.");
    }
  }

  if (loadingSeat) {
    return <main className="loading-screen"><LoaderCircle className="spin" size={28} /><span>Finding your seat…</span></main>;
  }

  if (!identity || !room || !me) {
    return (
      <main className="join-page">
        <header className="join-header">
          <a className="brand-lockup" href="/"><span className="brand-mark" aria-hidden="true"><span>L</span><span>S</span></span><span>lettershift</span></a>
          <span className="room-code-chip"><Link2 size={15} aria-hidden="true" /> ROOM {code}</span>
        </header>
        <motion.section className="join-card" initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <div className="join-illustration" aria-hidden="true"><span className="join-tile tile-blue">?</span><span className="join-tile tile-yellow">?</span><span className="join-tile tile-coral">?</span></div>
          <p className="hero-kicker join-kicker"><span className="kicker-line" /> YOUR FRIENDS ARE WAITING</p>
          <h1>Grab a seat.</h1>
          <p className="join-subtitle">Pick a name and a face. That’s your whole sign-up.</p>
          <form onSubmit={join} className="join-form">
            <label className="field-label" htmlFor="player-name">What should we call you?</label>
            <input id="player-name" className="text-input" value={name} onChange={(event) => setName(event.target.value)} maxLength={18} autoComplete="nickname" autoFocus placeholder="Your nickname" />
            <fieldset className="avatar-fieldset">
              <legend className="field-label">Pick your game face</legend>
              <div className="join-avatar-grid">
                {avatars.map((item, index) => (
                  <button
                    className={`join-avatar ${avatar === item ? "selected" : ""} ${avatarColors[index % avatarColors.length]}`}
                    type="button"
                    key={item}
                    onClick={() => setAvatar(item)}
                    aria-label={`Choose ${item} avatar`}
                    aria-pressed={avatar === item}
                  >{item}</button>
                ))}
              </div>
            </fieldset>
            {restoreError && <p className="inline-error">{restoreError}</p>}
            {kicked && <p className="inline-error">The host removed your seat from this room.</p>}
            {joinError && <p className="inline-error" role="alert">{joinError}</p>}
            <button type="submit" className="button button-primary join-submit"><span>Join the game</span><ArrowUpRight size={19} aria-hidden="true" /></button>
          </form>
          <p className="join-no-login"><Check size={14} aria-hidden="true" /> No account needed. Your seat is saved on this device.</p>
        </motion.section>
      </main>
    );
  }

  if (room.phase === "results") return <PlayerResults room={room} me={me} code={code} />;

  return (
    <main className="player-page">
      <header className="player-header">
        <a className="brand-lockup" href="/"><span className="brand-mark" aria-hidden="true"><span>L</span><span>S</span></span><span>lettershift</span></a>
        <div className="player-header-right">
          <span className="room-code-chip"><Link2 size={14} aria-hidden="true" /> {code}</span>
          <button type="button" className="icon-button sound-toggle" aria-label={soundOn ? "Mute game sounds" : "Turn on game sounds"} onClick={() => setSoundOn(!soundOn)}>
            {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        </div>
      </header>

      {room.phase === "lobby" ? (
        <section className="waiting-layout">
          <div className="waiting-copy">
            <div className="waiting-orbit" aria-hidden="true"><span className="waiting-letter">L</span><span className="waiting-letter">S</span><span className="waiting-spark">✳</span></div>
            <p className="hero-kicker"><span className="kicker-line" /> YOU’RE IN THE ROOM</p>
            <h1>Hey, {me.name}<span className="greeting-wave">!</span></h1>
            <p className="join-subtitle">The host is setting things up. The first word could be anything.</p>
            <div className="waiting-link-row">
              <span className="waiting-link-label">Bring someone else along</span>
              <div className="invite-actions">
                <button className="button button-light" type="button" onClick={copyInvite}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Link copied" : "Copy invite"}</button>
                <button className="button button-dark" type="button" onClick={shareInvite}>Share link <ArrowUpRight size={16} /></button>
              </div>
              {shareError && <span className="subtle-error">{shareError}</span>}
            </div>
          </div>
          <div className="waiting-side">
            <div className="waiting-roster">
              <div className="roster-head"><div><span className="roster-count">{room.players.length}</span><span> in the room</span></div><span className="connected-indicator"><span className="online-dot" /> LIVE</span></div>
              <div className="roster-list">
                {room.players.map((player, index) => <PlayerRow player={player} key={player.id} index={index} isHost={player.id === room.hostId} isMe={player.id === me.id} />)}
                {room.players.length < 2 && <div className="empty-roster"><span className="empty-plus">+</span><span>Share the link to fill the next seat</span></div>}
              </div>
              <div className="waiting-foot"><span className="waiting-pulse" /> You’ll jump in as soon as the host starts.</div>
            </div>
            <RoomChat code={code} identity={identity} messages={room.chat} />
          </div>
        </section>
      ) : (
        <section className="game-player-layout">
          <div className="play-main">
            <div className="play-topline"><span className="phase-label"><span className={room.phase === "paused" ? "pause-dot" : "live-dot"} /> {room.phase === "paused" ? "Game paused" : "The chain is live"}</span><span className="turn-index">{room.game?.chain.length ?? 1} words in</span></div>
            <div className="word-display-wrap">
              <p className="word-context">{room.phase === "paused" ? "TAKE A BREATHER" : isMyTurn ? "YOUR WORD, YOUR MOVE" : `${currentPlayer?.name ?? "Someone"} is up next`}</p>
              <div className="word-tiles" aria-label={`Current word: ${room.game?.word.toUpperCase()}`}>
                {(room.game?.word ?? "WORD").split("").map((letter, index) => <motion.span layout key={`${room.game?.word}-${index}`} className={`word-tile tile-${["blue", "yellow", "coral", "mint"][index % 4]}`}>{letter}</motion.span>)}
              </div>
            </div>
            <div className={`turn-card ${isMyTurn ? "my-turn" : ""}`}>
              <div className="turn-person">
                <span className={`player-avatar avatar-blue ${isMyTurn ? "avatar-bounce" : ""}`}>{currentPlayer?.avatar ?? "🎲"}</span>
                <span className="turn-person-copy"><small>{isMyTurn ? "IT’S YOUR TURN" : "ON THE SPOT"}</small><strong>{isMyTurn ? "You’ve got this." : currentPlayer?.name ?? "Waiting for a player"}</strong></span>
              </div>
              <div className={`timer-circle ${secondsLeft <= 5 && room.phase === "playing" ? "timer-danger" : ""}`} aria-label={`${secondsLeft} seconds remaining`}>
                <span>{room.phase === "paused" ? "Ⅱ" : secondsLeft}</span><small>{room.phase === "paused" ? "PAUSED" : "SECONDS"}</small>
                <svg viewBox="0 0 56 56" aria-hidden="true"><circle className="timer-track" cx="28" cy="28" r="25" /><circle className="timer-progress" cx="28" cy="28" r="25" style={{ strokeDashoffset: `${157 * (1 - timeProgress)}` }} /></svg>
              </div>
            </div>

            {isMyTurn && room.phase === "playing" ? (
              <form className="answer-form" onSubmit={submitAnswer}>
                <label className="field-label" htmlFor="word-answer">Change exactly one letter</label>
                <div className="answer-input-row">
                  <input id="word-answer" className="answer-input" value={draft} onChange={(event) => { setDraft(event.target.value.replace(/[^a-z]/gi, "").slice(0, room.game?.word.length ?? 12)); setAnswerError(""); }} maxLength={room.game?.word.length} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby={answerError ? "answer-error" : "answer-hint"} placeholder={`Try a ${room.game?.word.length ?? 3}-letter word`} autoFocus />
                  <button className="button button-primary answer-submit" type="submit" disabled={submitting || !draft.trim()} aria-label="Submit word">{submitting ? <LoaderCircle className="spin" size={19} /> : <Send size={19} />}<span>Play</span></button>
                </div>
                {answerError ? <p id="answer-error" className="inline-error" role="alert">{answerError}</p> : <p id="answer-hint" className="answer-hint"><Sparkles size={14} aria-hidden="true" /> Same spots. One switch. No repeats.</p>}
              </form>
            ) : (
              <div className="waiting-turn-note">
                {room.phase === "paused" ? <Clock3 size={17} /> : <span className="waiting-pulse" />}
                <span>{room.phase === "paused" ? "The host will restart the clock." : "Get a word ready. You’re up soon."}</span>
                <span className="turn-number">{Math.max(1, room.players.filter((player) => player.playing && player.lives > 0).findIndex((player) => player.id === currentPlayer?.id) + 1)} / {room.players.filter((player) => player.playing && player.lives > 0).length}</span>
              </div>
            )}

            <div className="chain-history">
              <div className="section-heading"><span>THE CHAIN</span><span>{room.game?.chain.length ?? 0} links</span></div>
              <div className="chain-scroll" aria-label="Word chain history">
                {(room.game?.chain ?? []).slice(-10).map((word, index, list) => (
                  <span className={`chain-word ${index === list.length - 1 ? "chain-word-current" : ""}`} key={`${word}-${index}`}>
                    {word.toUpperCase()}{index < list.length - 1 && <span className="chain-separator">›</span>}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <aside className="play-sidebar">
            <section className="personal-score">
              <div className="section-heading"><span>YOUR GAME</span><span className="my-seat-label">YOU</span></div>
              <div className="score-main"><strong>{me.score}</strong><span>points</span></div>
              <div className="lives-row"><span>Lives left</span><span className="life-hearts" aria-label={`${me.lives} lives remaining`}>{Array.from({ length: room.settings.startingLives }, (_, index) => <Heart key={index} size={16} fill={index < me.lives ? "currentColor" : "none"} className={index < me.lives ? "heart-full" : "heart-empty"} />)}</span></div>
            </section>
            <section className="activity-section">
              <div className="section-heading"><span>HAPPENING NOW</span><MessageCircle size={15} aria-hidden="true" /></div>
              <div className="activity-feed">
                {room.game?.activity.slice(0, 7).map((item) => <div className={`activity-item activity-${item.kind}`} key={item.id}><span className="activity-mark" /><span>{item.text}</span></div>)}
                {!room.game?.activity.length && <span className="activity-empty">The first word is on its way.</span>}
              </div>
            </section>
            <section className="mini-roster">
              <div className="section-heading"><span>PLAYERS</span><span>{room.players.filter((player) => player.playing).length}</span></div>
              {room.players.filter((player) => player.playing).sort((a, b) => b.score - a.score).map((player, index) => (
                <div className={`mini-player ${player.id === currentPlayer?.id ? "mini-player-active" : ""}`} key={player.id}>
                  <span className="mini-avatar">{player.avatar}</span><span className="mini-player-name">{player.name}{player.id === identity.memberId ? " (you)" : ""}</span><span className="mini-score">{player.score}</span>
                  {index === 0 && player.score > 0 && <span className="mini-crown"><Crown size={13} /></span>}
                </div>
              ))}
            </section>
            <RoomChat code={code} identity={identity} messages={room.chat} />
          </aside>
        </section>
      )}
      <footer className="player-footer"><span><Wifi size={14} aria-hidden="true" /> Live room updates</span><span>Need a break? Just close this tab — your seat is saved.</span></footer>
    </main>
  );
}

function PlayerRow({ player, index, isHost, isMe }: { player: Player; index: number; isHost: boolean; isMe: boolean }) {
  return (
    <motion.div className="roster-player" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.035 }}>
      <span className={`player-avatar ${avatarColors[index % avatarColors.length]}`}>{player.avatar}</span>
      <span className="roster-player-name">{player.name}{isMe ? " (you)" : ""}</span>
      {isHost && <span className="host-pill"><Crown size={12} /> HOST</span>}
      <span className={`connection-state ${player.connected ? "is-connected" : ""}`} title={player.connected ? "Connected" : "Reconnecting"}>{player.connected ? <Wifi size={15} /> : <WifiOff size={15} />}</span>
    </motion.div>
  );
}

function PlayerResults({ room, me, code }: { room: RoomSnapshot; me: Player; code: string }) {
  const ranking = [...room.players].filter((player) => player.playing).sort((a, b) => b.score - a.score);
  const fastest = [...room.players].filter((player) => player.stats.fastestMs !== null).sort((a, b) => (a.stats.fastestMs ?? Infinity) - (b.stats.fastestMs ?? Infinity))[0];
  const [copied, setCopied] = useState(false);
  return (
    <main className="results-page">
      <header className="player-header"><a className="brand-lockup" href="/"><span className="brand-mark" aria-hidden="true"><span>L</span><span>S</span></span><span>lettershift</span></a><span className="room-code-chip"><Link2 size={14} /> {code}</span></header>
      <section className="results-content">
        <div className="results-confetti" aria-hidden="true">{Array.from({ length: 22 }, (_, index) => <i key={index} style={{ left: `${(index * 47) % 100}%`, background: ["#3858f5", "#f4ce47", "#ff735f", "#67c8a4"][index % 4], animationDelay: `${(index % 8) * 0.13}s` }} />)}</div>
        <p className="hero-kicker"><span className="kicker-line" /> THAT’S A WRAP</p>
        <h1>What a chain.</h1>
        <p className="join-subtitle">You scored <strong>{me.score}</strong> points, with <strong>{me.stats.correct}</strong> words on the board.</p>
        <div className="podium">
          {ranking.slice(0, 3).map((player, index) => <div className={`podium-place podium-${index + 1}`} key={player.id}><span className="podium-avatar">{player.avatar}</span><span className="podium-name">{player.name}</span><span className="podium-score">{player.score}</span><span className="podium-step">{index + 1}</span></div>)}
        </div>
        <div className="results-details">
          <div className="results-detail"><span>LONGEST CHAIN</span><strong>{room.game?.chain.length ?? 0} words</strong><small>{(room.game?.chain ?? []).join("  →  ").toUpperCase()}</small></div>
          <div className="results-detail"><span>QUICKEST THINKER</span><strong>{fastest?.name ?? "Everyone took their time"}</strong><small>{fastest?.stats.fastestMs !== null && fastest?.stats.fastestMs !== undefined ? `${(fastest.stats.fastestMs / 1000).toFixed(1)} seconds` : "No answers recorded"}</small></div>
        </div>
        <div className="results-table">{ranking.map((player, index) => <div className="result-row" key={player.id}><span className="result-rank">{index + 1}</span><span className="result-avatar">{player.avatar}</span><span className="result-name">{player.name}{player.id === me.id ? " (you)" : ""}</span><span className="result-stat">{player.stats.correct} correct · {player.stats.missed} missed</span><strong>{player.score}</strong></div>)}</div>
        <div className="results-actions">
          <button className="button button-primary" type="button" onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/join/${code}`); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); } }}>{copied ? <Check size={16} /> : <Link2 size={16} />}{copied ? "Invite copied" : "Invite the group back"}</button>
        </div>
        <p className="rematch-hint">The host can start another round without anyone rejoining.</p>
      </section>
    </main>
  );
}
