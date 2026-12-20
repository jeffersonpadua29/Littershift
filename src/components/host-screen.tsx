"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowUpRight, Check, ChevronRight, Clock3, Copy, Crown, Expand, Heart, Link2,
  LoaderCircle, LockKeyhole, MessageCircle, Minimize2, Pause, Play, RotateCcw,
  Send, Settings2, SkipForward, Sparkles, Trophy, Users, Volume2, VolumeX, Wifi,
  WifiOff, X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { readIdentity, saveIdentity } from "@/lib/identity";
import { getSocket } from "@/lib/socket";
import type { GameSettings, Identity, Player, RoomSnapshot } from "@/lib/types";
import { RoomChat } from "@/components/room-chat";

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

export function HostScreen({ code }: { code: string }) {
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [inviteCopied, setInviteCopied] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [draft, setDraft] = useState("");
  const [answerError, setAnswerError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [shareError, setShareError] = useState("");
  const [ending, setEnding] = useState(false);
  const reduceMotion = useReducedMotion();
  const now = useClock();

  const applySnapshot = useCallback((snapshot: RoomSnapshot) => {
    if (snapshot.code === code) {
      setRoom(snapshot);
      setLoadError("");
    }
  }, [code]);

  useEffect(() => {
    const socket = getSocket();
    let restoredIdentity = readIdentity(code);
    if (restoredIdentity) setIdentity(restoredIdentity);
    const resume = () => {
      restoredIdentity = readIdentity(code);
      if (!restoredIdentity) {
        setLoadError("This host seat isn't saved on this device. Create a new game to host.");
        return;
      }
      setIdentity(restoredIdentity);
      socket.emit("resume-room", { code, ...restoredIdentity }, (result: { ok: boolean; error?: string; data?: { room: RoomSnapshot } }) => {
        if (result.ok && result.data) applySnapshot(result.data.room);
        else setLoadError(result.error || "This host seat couldn't be restored.");
      });
    };
    const update = (snapshot: RoomSnapshot) => applySnapshot(snapshot);
    socket.on("connect", resume);
    socket.on("room:update", update);
    if (socket.connected) resume();
    return () => {
      socket.off("connect", resume);
      socket.off("room:update", update);
    };
  }, [applySnapshot, code]);

  const me = room?.players.find((player) => player.id === identity?.memberId);
  const currentPlayer = room?.game?.currentPlayerId
    ? room.players.find((player) => player.id === room.game?.currentPlayerId)
    : undefined;
  const hostCredentials = identity ? { code, ...identity } : null;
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
  const isMyTurn = room?.phase === "playing" && room.game?.currentPlayerId === identity?.memberId;
  const latestActivity = room?.game?.activity[0];

  useEffect(() => {
    if (latestActivity?.kind === "answer" && soundOn) playTone(680, 0.16);
  }, [latestActivity?.id, latestActivity?.kind, soundOn]);

  function hostAction(event: string, extra: Record<string, unknown> = {}, onSuccess?: (snapshot: RoomSnapshot) => void) {
    if (!hostCredentials) return;
    setActionError("");
    getSocket().emit(event, { ...hostCredentials, ...extra }, (result: {
      ok: boolean;
      error?: string;
      data?: { room: RoomSnapshot };
    }) => {
      if (!result.ok) {
        setActionError(result.error || "That action couldn't be completed.");
        return;
      }
      if (result.data?.room) {
        applySnapshot(result.data.room);
        onSuccess?.(result.data.room);
      }
    });
  }

  function updateSettings(next: Partial<GameSettings>) {
    hostAction("host-settings", next);
  }

  function startGame() {
    hostAction("host-start");
  }

  function removePlayer(player: Player) {
    if (!window.confirm(`Remove ${player.name} from this room?`)) return;
    hostAction("host-kick", { targetId: player.id });
  }

  function submitAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!identity || !draft.trim() || submitting) return;
    setSubmitting(true);
    setAnswerError("");
    getSocket().emit("answer", { code, ...identity, word: draft }, (result: { ok: boolean; error?: string }) => {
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
      await navigator.clipboard.writeText(`${window.location.origin}/join/${code}`);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 1800);
    } catch {
      setShareError("Clipboard access is blocked. Copy the invitation from the address bar: " + `${window.location.origin}/join/${code}`);
    }
  }

  async function shareInvite() {
    setShareError("");
    try {
      if (navigator.share) await navigator.share({ title: "Join my LetterShift game", text: "One letter can change everything. Come play.", url: `${window.location.origin}/join/${code}` });
      else await copyInvite();
    } catch (error) {
      if (error instanceof Error && error.name !== "AbortError") setShareError("Your browser couldn't open the share menu.");
    }
  }

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      setActionError("Fullscreen isn't available in this browser.");
    }
  }

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  if (!room || !identity || !me) {
    return <main className="loading-screen"><LoaderCircle className="spin" size={28} /><span>{loadError || "Opening your game room…"}</span>{loadError && <a className="button button-primary" href="/">Create a game</a>}</main>;
  }

  if (room.phase === "results") return (
    <main className="host-page results-page">
      <header className="host-header"><Brand /><span className="room-code-chip"><Link2 size={14} /> ROOM {code}</span></header>
      <Results room={room} me={me} onReplay={startGame} onCopy={copyInvite} copied={inviteCopied} />
      {actionError && <p className="floating-error" role="alert">{actionError}</p>}
    </main>
  );

  if (room.phase === "lobby") {
    const activeCount = room.players.filter((player) => player.playing && player.connected).length;
    const invite = `${typeof window === "undefined" ? "" : window.location.origin}/join/${code}`;
    return (
      <main className="host-page">
        <header className="host-header"><Brand /><div className="host-header-meta"><span className="room-code-chip"><Link2 size={14} /> ROOM {code}</span><span className="connected-indicator"><span className="online-dot" /> LIVE</span></div></header>
        <section className="lobby-layout">
          <div className="lobby-main">
            <div className="lobby-title-row"><div><p className="hero-kicker"><span className="kicker-line" /> THE ROOM IS YOURS</p><h1>Get the gang in.</h1><p className="lobby-subtitle">Send the link. Pick your settings. Make some words.</p></div><div className="lobby-count-stamp"><strong>{room.players.length}</strong><span>in the<br />room</span></div></div>
            <section className="invite-panel">
              <div className="invite-panel-icon"><Link2 size={20} /></div>
              <div className="invite-copy"><span>YOUR INVITATION LINK</span><strong>{invite}</strong><small>Anyone with the link can jump right in.</small></div>
              <div className="invite-button-stack">
                <button className="button button-light" type="button" onClick={copyInvite}>{inviteCopied ? <Check size={16} /> : <Copy size={16} />}{inviteCopied ? "Copied" : "Copy link"}</button>
                <button className="button button-dark" type="button" onClick={shareInvite}>Share invite <ArrowUpRight size={15} /></button>
              </div>
            </section>
            {shareError && <p className="subtle-error">{shareError}</p>}
            <section className="lobby-players">
              <div className="lobby-section-head"><div className="section-heading"><span>PLAYERS IN THE ROOM</span><span className="player-count">{room.players.length} / 12</span></div><span className="section-live"><span className="online-dot" /> updates live</span></div>
              <div className="lobby-roster">
                {room.players.map((player, index) => (
                  <motion.div className="lobby-player" key={player.id} initial={reduceMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }}>
                    <span className={`player-avatar avatar-${["blue", "coral", "yellow", "mint"][index % 4]}`}>{player.avatar}</span>
                    <div className="lobby-player-info"><strong>{player.name}{player.id === identity.memberId ? " (you)" : ""}</strong><span>{player.id === room.hostId ? <><Crown size={12} /> Host</> : player.playing ? "Ready to play" : "Watching this round"}</span></div>
                    <span className={`connection-state ${player.connected ? "is-connected" : ""}`} title={player.connected ? "Connected" : "Reconnecting"}>{player.connected ? <Wifi size={15} /> : <WifiOff size={15} />}</span>
                    {player.id === room.hostId
                      ? <button className={`toggle-switch ${room.settings.hostPlays ? "toggle-on" : ""}`} type="button" role="switch" aria-checked={room.settings.hostPlays} onClick={() => updateSettings({ hostPlays: !room.settings.hostPlays })}><span /></button>
                      : <button className="remove-player" type="button" onClick={() => removePlayer(player)} aria-label={`Remove ${player.name}`} title={`Remove ${player.name}`}><X size={17} /></button>}
                    {player.id === room.hostId && <span className="host-play-label">{room.settings.hostPlays ? "Playing" : "Watching"}</span>}
                  </motion.div>
                ))}
                {room.players.length < 2 && <div className="empty-roster"><span className="empty-plus">+</span><span>Send the invite to bring the first player in.</span></div>}
              </div>
              <p className="host-player-note"><span className="small-switch-dot" /> Toggle whether you join the word chain or run the room from here.</p>
            </section>
          </div>

          <aside className="lobby-settings">
            <div className="settings-title"><span className="settings-icon"><Settings2 size={18} /></span><div><h2>Make it yours</h2><p>Change these any time before you start.</p></div></div>
            <label className="setting-row"><span><Clock3 size={17} /><span><b>Time per turn</b><small>Give everyone a fair shot</small></span></span><select value={room.settings.turnSeconds} onChange={(event) => updateSettings({ turnSeconds: Number(event.target.value) })} aria-label="Time per turn">{[10, 15, 20, 30, 45, 60].map((value) => <option value={value} key={value}>{value} sec</option>)}</select></label>
            <label className="setting-row"><span><Heart size={17} /><span><b>Lives per player</b><small>Miss a turn, lose a life</small></span></span><select value={room.settings.startingLives} onChange={(event) => updateSettings({ startingLives: Number(event.target.value) })} aria-label="Lives per player">{[1, 2, 3, 4, 5].map((value) => <option value={value} key={value}>{value} {value === 1 ? "life" : "lives"}</option>)}</select></label>
            <div className="settings-divider" />
            <div className="rule-reminder"><span className="rule-tile">1</span><p><strong>One letter changes.</strong><br />No rearranging. No repeat words. Dictionary rules.</p></div>
            <div className="rule-reminder"><span className="rule-tile rule-tile-yellow"><Heart size={15} fill="currentColor" /></span><p><strong>Keep your lives.</strong><br />A missed turn costs one. Last player standing wins.</p></div>
            <div className="start-area">
              <button className="button button-primary start-button" type="button" onClick={startGame} disabled={activeCount < 2}>
                <span>{activeCount < 2 ? "Waiting for players" : "Start the game"}</span><ArrowUpRight size={19} />
              </button>
              <span className="start-hint">{activeCount < 2 ? "Invite at least one more player to begin." : `${activeCount} players are ready to play.`}</span>
            </div>
            <RoomChat code={code} identity={identity} messages={room.chat} />
          </aside>
        </section>
        {actionError && <p className="floating-error" role="alert">{actionError}<button type="button" onClick={() => setActionError("")} aria-label="Dismiss error"><X size={14} /></button></p>}
        <footer className="player-footer"><span><LockKeyhole size={13} /> Your room is private to people with the invite link.</span><span>Want the big-screen view? Hit the fullscreen button in game.</span></footer>
      </main>
    );
  }

  return (
    <main className={`host-page game-host-page ${fullscreen ? "presentation-mode" : ""}`}>
      <header className="host-header game-host-header"><Brand /><div className="game-host-meta"><span className={`phase-label ${room.phase === "paused" ? "phase-paused" : ""}`}><span className={room.phase === "paused" ? "pause-dot" : "live-dot"} /> {room.phase === "paused" ? "Paused" : "Live game"}</span><span className="room-code-chip"><Link2 size={13} /> {code}</span><button className="icon-button sound-toggle" type="button" onClick={() => setSoundOn(!soundOn)} aria-label={soundOn ? "Mute sounds" : "Turn on sounds"}>{soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />}</button><button className="icon-button fullscreen-button" type="button" onClick={toggleFullscreen} aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}>{fullscreen ? <Minimize2 size={17} /> : <Expand size={17} />}</button></div></header>
      <section className="host-game-layout">
        <div className="host-game-main">
          <div className="host-game-overline"><span>Current word</span><span className="chain-length">{room.game?.chain.length ?? 0} words in the chain</span></div>
          <div className="host-word-stage">
            <AnimatePresence mode="popLayout">
              <motion.div className="host-word-tiles" key={room.game?.word} initial={reduceMotion ? false : { opacity: 0, y: 20, scale: 0.92 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reduceMotion ? undefined : { opacity: 0, y: -14, scale: 0.94 }} transition={{ type: "spring", stiffness: 280, damping: 22 }}>
                {(room.game?.word ?? "WORD").split("").map((letter, index) => <motion.span layout key={`${room.game?.word}-${index}`} className={`host-letter-tile tile-${["blue", "yellow", "coral", "mint"][index % 4]}`}>{letter}</motion.span>)}
              </motion.div>
            </AnimatePresence>
            <span className="host-word-caption">Change one letter to make a new word.</span>
          </div>

          <div className={`host-turn-banner ${isMyTurn ? "host-turn-self" : ""}`}>
            <div className="turn-player-block">
              <motion.span className={`host-current-avatar avatar-${["blue", "coral", "yellow", "mint"][room.players.findIndex((player) => player.id === currentPlayer?.id) % 4] || "blue"}`} animate={room.phase === "playing" && !reduceMotion ? { y: [0, -3, 0] } : undefined} transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}>{currentPlayer?.avatar ?? "🎲"}</motion.span>
              <span className="turn-player-text"><small>{isMyTurn ? "Your turn" : room.phase === "paused" ? "Game paused" : "Current turn"}</small><strong>{isMyTurn ? "You’re up!" : currentPlayer?.name ?? "Waiting for a player"}</strong></span>
            </div>
            <div className={`host-timer ${secondsLeft <= 5 && room.phase === "playing" ? "timer-danger" : ""}`} aria-label={`${secondsLeft} seconds remaining`}>
              <span className="host-timer-number">{room.phase === "paused" ? "Ⅱ" : secondsLeft}</span><span className="host-timer-unit">{room.phase === "paused" ? "Paused" : "seconds left"}</span>
              <svg viewBox="0 0 76 76" aria-hidden="true"><circle className="timer-track" cx="38" cy="38" r="34" /><circle className="timer-progress" cx="38" cy="38" r="34" style={{ strokeDashoffset: `${213.6 * (1 - timeProgress)}` }} /></svg>
            </div>
          </div>

          {isMyTurn && room.phase === "playing" && <form className="answer-form host-answer-form" onSubmit={submitAnswer}>
            <label className="field-label" htmlFor="host-answer">You’re playing too. Change one letter:</label>
            <div className="answer-input-row"><input id="host-answer" className="answer-input" value={draft} onChange={(event) => { setDraft(event.target.value.replace(/[^a-z]/gi, "").slice(0, room.game?.word.length ?? 12)); setAnswerError(""); }} maxLength={room.game?.word.length} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby={answerError ? "host-answer-error" : undefined} placeholder="Your word" autoFocus /><button className="button button-primary answer-submit" type="submit" disabled={submitting || !draft.trim()}>{submitting ? <LoaderCircle className="spin" size={18} /> : <Send size={18} />} Play</button></div>
            {answerError && <p className="inline-error" id="host-answer-error" role="alert">{answerError}</p>}
          </form>}

          <div className="host-chain-section">
            <div className="section-heading"><span>Word chain</span><span>{room.game?.chain.length ?? 0} words</span></div>
            <div className="host-chain-list">
              {(room.game?.chain ?? []).slice(-12).map((word, index, list) => <span className={`host-chain-word ${index === list.length - 1 ? "host-chain-current" : ""}`} key={`${word}-${index}`}>{word.toUpperCase()}{index !== list.length - 1 && <ChevronRight size={13} />}</span>)}
              {(room.game?.chain.length ?? 0) > 12 && <span className="chain-more">+{(room.game?.chain.length ?? 0) - 12} earlier</span>}
            </div>
          </div>

          <div className="host-controls">
            <span className="host-controls-title">Game controls</span>
            {room.phase === "playing"
              ? <button className="control-button control-pause" type="button" onClick={() => hostAction("host-pause")}><Pause size={16} fill="currentColor" /> Pause game</button>
              : <button className="control-button control-resume" type="button" onClick={() => hostAction("host-resume")}><Play size={16} fill="currentColor" /> Resume game</button>}
            <button className="control-button" type="button" onClick={() => hostAction("host-skip")} disabled={room.phase !== "playing"}><SkipForward size={16} /> Skip turn</button>
            <button className="control-button control-end" type="button" onClick={() => setEnding(true)}><X size={16} /> End game</button>
          </div>
        </div>

        <aside className="host-game-sidebar">
          <section className="leaderboard-panel">
            <div className="leaderboard-title"><div><Trophy size={17} /><span>Players</span></div><span className="leader-live"><span className="online-dot" /> Live</span></div>
            <div className="leaderboard-list">
              {[...room.players].filter((player) => player.playing).sort((a, b) => b.score - a.score).map((player, index) => (
                <div className={`leader-player ${player.id === currentPlayer?.id ? "leader-on-turn" : ""} ${player.lives === 0 ? "leader-out" : ""}`} key={player.id}>
                  <span className={`leader-rank ${index === 0 ? "rank-first" : ""}`}>{index + 1}</span>
                  <span className="leader-avatar">{player.avatar}</span>
                  <span className="leader-player-copy"><strong>{player.name}{player.id === room.hostId ? " · host" : ""}</strong><small>{player.id === currentPlayer?.id ? "current turn" : player.lives === 0 ? "out of lives" : player.connected ? "in the game" : "reconnecting"}</small></span>
                  <span className="leader-points">{player.score}<small>pts</small></span>
                  <span className="leader-lives" aria-label={`${player.lives} lives left`}>{Array.from({ length: room.settings.startingLives }, (_, life) => <i className={life < player.lives ? "life-on" : ""} key={life} />)}</span>
                </div>
              ))}
            </div>
            <div className="scoreboard-foot"><Heart size={14} fill="currentColor" /><span>Miss a turn and lose a life.</span></div>
          </section>

          <section className="host-activity-panel">
            <div className="section-heading"><span>Recent activity</span><MessageCircle size={15} /></div>
            <div className="host-activity-list">{room.game?.activity.slice(0, 5).map((item) => <div className={`activity-item activity-${item.kind}`} key={item.id}><span className="activity-mark" /><span>{item.text}</span></div>)}</div>
          </section>
          <RoomChat code={code} identity={identity} messages={room.chat} />
          <div className="host-connected-note"><Users size={15} /> {room.players.filter((player) => player.connected).length} connected <span>·</span> {room.players.filter((player) => !player.connected).length > 0 ? <><WifiOff size={14} /> someone reconnecting</> : "all seats live"}</div>
        </aside>
      </section>
      <footer className="player-footer"><span><Wifi size={14} /> All screens are in sync</span><span><button className="footer-fullscreen" type="button" onClick={toggleFullscreen}>{fullscreen ? <Minimize2 size={13} /> : <Expand size={13} />}{fullscreen ? "Exit presentation mode" : "Present on a big screen"}</button></span></footer>

      <AnimatePresence>
        {ending && <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setEnding(false)}>
          <motion.div className="confirm-modal" initial={{ scale: 0.94, y: 8 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 8 }} onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="end-game-title">
            <span className="modal-icon"><X size={20} /></span><h2 id="end-game-title">Call it a round?</h2><p>We’ll save the current scores and show everyone the results.</p>
            <div className="modal-actions"><button className="button button-light" type="button" onClick={() => setEnding(false)}>Keep playing</button><button className="button button-primary" type="button" onClick={() => { setEnding(false); hostAction("host-end"); }}>End game</button></div>
          </motion.div>
        </motion.div>}
      </AnimatePresence>
      {actionError && <p className="floating-error" role="alert">{actionError}<button type="button" onClick={() => setActionError("")} aria-label="Dismiss error"><X size={14} /></button></p>}
    </main>
  );
}

function Brand() {
  return <a className="brand-lockup" href="/"><span className="brand-mark" aria-hidden="true"><span>L</span><span>S</span></span><span>lettershift</span></a>;
}

function Results({ room, me, onReplay, onCopy, copied }: { room: RoomSnapshot; me: Player; onReplay: () => void; onCopy: () => void; copied: boolean }) {
  const ranking = [...room.players].filter((player) => player.playing).sort((a, b) => b.score - a.score);
  const fastest = [...room.players].filter((player) => player.stats.fastestMs !== null).sort((a, b) => (a.stats.fastestMs ?? Infinity) - (b.stats.fastestMs ?? Infinity))[0];
  return (
    <section className="results-content host-results-content">
      <div className="results-confetti" aria-hidden="true">{Array.from({ length: 28 }, (_, index) => <i key={index} style={{ left: `${(index * 43) % 100}%`, background: ["#3858f5", "#f4ce47", "#ff735f", "#67c8a4"][index % 4], animationDelay: `${(index % 8) * 0.13}s` }} />)}</div>
      <p className="hero-kicker"><span className="kicker-line" /> THAT’S A WRAP</p><h1>What a chain.</h1><p className="join-subtitle">One word became {room.game?.chain.length ?? 0}. The group did the rest.</p>
      <div className="podium">{ranking.slice(0, 3).map((player, index) => <div className={`podium-place podium-${index + 1}`} key={player.id}><span className="podium-avatar">{player.avatar}</span><span className="podium-name">{player.name}</span><span className="podium-score">{player.score}</span><span className="podium-step">{index + 1}</span></div>)}</div>
      <div className="results-details"><div className="results-detail"><span>LONGEST CHAIN</span><strong>{room.game?.chain.length ?? 0} words</strong><small>{(room.game?.chain ?? []).join("  →  ").toUpperCase()}</small></div><div className="results-detail"><span>QUICKEST THINKER</span><strong>{fastest?.name ?? "Everyone took their time"}</strong><small>{fastest?.stats.fastestMs !== null && fastest?.stats.fastestMs !== undefined ? `${(fastest.stats.fastestMs / 1000).toFixed(1)} seconds` : "No answers recorded"}</small></div></div>
      <div className="results-table">{ranking.map((player, index) => <div className="result-row" key={player.id}><span className="result-rank">{index + 1}</span><span className="result-avatar">{player.avatar}</span><span className="result-name">{player.name}{player.id === me.id ? " (you)" : ""}</span><span className="result-stat">{player.stats.correct} correct · {player.stats.missed} missed</span><strong>{player.score}</strong></div>)}</div>
      <div className="results-actions"><button className="button button-primary" type="button" onClick={onReplay}><span>Play another round</span><RotateCcw size={17} /></button><button className="button button-light" type="button" onClick={onCopy}>{copied ? <Check size={16} /> : <Link2 size={16} />}{copied ? "Invite copied" : "Invite the group back"}</button></div>
      <p className="rematch-hint">Same room, same people. A brand new chain.</p>
    </section>
  );
}
