"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ArrowDownRight, ArrowUpRight, Check, Clock3, Link2, Users, Volume2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { getSocket } from "@/lib/socket";
import { readIdentity, saveIdentity } from "@/lib/identity";

const avatars = ["🦊", "🐸", "🐼", "🐯", "🐙", "🦄", "🐻", "🐨"];
const avatarColors = ["avatar-blue", "avatar-coral", "avatar-yellow", "avatar-mint"];

export function HomeScreen() {
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(avatars[0]);
  const [code, setCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [joinError, setJoinError] = useState("");
  const [nameError, setNameError] = useState("");
  const reduceMotion = useReducedMotion();

  function getPlayerName() {
    const playerName = name.trim();
    if (!playerName) {
      setNameError("Enter your name before continuing.");
      return null;
    }
    setNameError("");
    return playerName;
  }

  function createGame() {
    if (creating || joining) return;
    const playerName = getPlayerName();
    if (!playerName) return;
    setCreating(true);
    setError("");
    const socket = getSocket();
    socket.emit("create-room", { name: playerName, avatar }, (result: {
      ok: boolean;
      error?: string;
      data?: { room: { code: string }; identity: { memberId: string; token: string } };
    }) => {
      if (!result.ok || !result.data) {
        setError(result.error || "Couldn't create your room. Please try again.");
        setCreating(false);
        return;
      }
      saveIdentity(result.data.room.code, result.data.identity);
      window.location.assign(`/host/${result.data.room.code}`);
    });
  }

  function joinGame(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating || joining) return;
    const playerName = getPlayerName();
    if (!playerName) return;

    const roomCode = code.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{4}$/.test(roomCode)) {
      setJoinError("Enter the 4-character room code from your host.");
      return;
    }

    setJoinError("");
    setJoining(true);
    const socket = getSocket();
    socket.emit("join-room", {
      code: roomCode,
      name: playerName,
      avatar,
      ...(readIdentity(roomCode) ?? {}),
    }, (result: {
      ok: boolean;
      error?: string;
      data?: { identity: { memberId: string; token: string } };
    }) => {
      if (!result.ok || !result.data) {
        setJoinError(result.error || "Couldn't join that room. Check the code and try again.");
        setJoining(false);
        return;
      }
      saveIdentity(roomCode, result.data.identity);
      window.location.assign(`/join/${roomCode}`);
    });
  }

  return (
    <main className="home-shell">
      <header className="site-header">
        <a className="brand-lockup" href="/" aria-label="LetterShift home">
          <span className="brand-mark" aria-hidden="true"><span>L</span><span>S</span></span>
          <span>lettershift</span>
        </a>
        <div className="header-note"><span className="online-dot" /> made for a room full of friends</div>
      </header>

      <section className="home-hero">
        <motion.div
          className="hero-copy"
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.2, 0.7, 0.2, 1] }}
        >
          <p className="hero-kicker"><span className="kicker-line" /> A word game for your people</p>
          <h1>One letter.<br />A whole new <span>game.</span></h1>
          <p className="hero-description">
            Change one letter at a time. Keep the chain alive. Try not to let your friends get smug about it.
          </p>

          <div className="host-setup">
            <label className="field-label" htmlFor="host-name">Your name</label>
            <input
              id="host-name"
              className="text-input host-name-input"
              maxLength={18}
              required
              autoComplete="nickname"
              placeholder="Enter your name"
              value={name}
              onChange={(event) => { setName(event.target.value); setNameError(""); }}
              onKeyDown={(event) => { if (event.key === "Enter") createGame(); }}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? "home-name-error" : undefined}
            />
            {nameError && <p id="home-name-error" className="inline-error" role="alert">{nameError}</p>}

            <fieldset className="avatar-fieldset host-avatar-fieldset">
              <legend className="field-label">Choose your character <span>Pick any face</span></legend>
              <div className="home-avatar-grid">
                {avatars.map((item, index) => (
                  <button
                    className={`home-avatar-choice ${avatarColors[index % avatarColors.length]} ${avatar === item ? "selected" : ""}`}
                    type="button"
                    key={item}
                    onClick={() => setAvatar(item)}
                    aria-label={`Choose ${item} character`}
                    aria-pressed={avatar === item}
                  >{item}</button>
                ))}
              </div>
            </fieldset>

            <div className="home-actions" aria-label="Start or join a game">
              <section className="home-action-card">
                <h2>Create a game</h2>
                <p>Start a new room and invite your friends.</p>
                <button type="button" className="button button-primary" onClick={createGame} disabled={creating || joining}>
                  <span>{creating ? "Creating room..." : "Create room"}</span>
                  <ArrowUpRight size={18} aria-hidden="true" />
                </button>
                {error && <p className="inline-error" role="alert">{error}</p>}
              </section>

              <form className="home-action-card join-action-card" onSubmit={joinGame}>
                <h2>Join a party</h2>
                <p>Enter the room code your host shared.</p>
                <label className="field-label" htmlFor="room-code">Room code</label>
                <div className="room-code-entry">
                  <Link2 size={17} aria-hidden="true" />
                  <input
                    id="room-code"
                    value={code}
                    onChange={(event) => { setCode(event.target.value.replace(/[^a-hj-np-z2-9]/gi, "").slice(0, 4).toUpperCase()); setJoinError(""); }}
                    maxLength={4}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    aria-invalid={Boolean(joinError)}
                    aria-describedby={joinError ? "join-room-error" : undefined}
                    placeholder="4-letter code"
                  />
                </div>
                <button type="submit" className="button button-dark" disabled={creating || joining}>
                  <span>{joining ? "Joining room..." : "Join room"}</span>
                  <ArrowUpRight size={18} aria-hidden="true" />
                </button>
                {joinError && <p id="join-room-error" className="inline-error" role="alert">{joinError}</p>}
              </form>
            </div>

            <p className="no-signup"><Check size={14} aria-hidden="true" /> Free to play. No accounts. No app to download.</p>
          </div>
        </motion.div>

        <motion.div
          className="hero-stage"
          initial={reduceMotion ? false : { opacity: 0, scale: 0.96, rotate: 1.5 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={{ duration: 0.7, delay: 0.1, ease: [0.2, 0.7, 0.2, 1] }}
        >
          <div className="stage-topline"><span>THE WORD CHAIN</span><span className="round-chip"><span /> FRIENDS ARE PLAYING</span></div>
          <div className="tile-demo" aria-label="CAT changes to BAT, then BET, then BED">
            <div className="demo-row">
              <span className="demo-word"><LetterTile value="C" tone="blue" /><LetterTile value="A" tone="yellow" /><LetterTile value="T" tone="coral" /></span>
              <ArrowDownRight className="chain-arrow" size={20} aria-hidden="true" />
              <span className="demo-word"><LetterTile value="B" tone="blue" /><LetterTile value="A" tone="yellow" /><LetterTile value="T" tone="coral" /></span>
            </div>
            <div className="demo-row demo-row-offset">
              <span className="demo-word"><LetterTile value="B" tone="blue" /><LetterTile value="E" tone="mint" /><LetterTile value="T" tone="coral" /></span>
              <ArrowDownRight className="chain-arrow" size={20} aria-hidden="true" />
              <span className="demo-word"><LetterTile value="B" tone="blue" /><LetterTile value="E" tone="mint" /><LetterTile value="D" tone="yellow" /></span>
            </div>
          </div>
          <div className="stage-bottom">
            <div className="stage-avatar-stack" aria-hidden="true"><span>🦊</span><span>🐸</span><span>🐙</span><span>+2</span></div>
            <div className="stage-player-copy"><strong>Your turn is never far away.</strong><span>One word at a time, all together.</span></div>
            <Volume2 className="stage-sound-icon" size={20} aria-hidden="true" />
          </div>
          <div className="stage-sticker" aria-hidden="true">your<br />move!</div>
        </motion.div>
      </section>

      <section className="how-strip" aria-label="How the game works">
        <div className="how-heading"><span className="how-small">THE RULE IS TINY</span><strong>The fun is not.</strong></div>
        <div className="how-item"><span className="how-icon"><span className="mini-tile">A</span></span><span><b>Swap one letter</b><small>Keep every other letter put.</small></span></div>
        <div className="how-item"><span className="how-icon"><Clock3 size={19} /></span><span><b>Beat the clock</b><small>Your group sets the pace.</small></span></div>
        <div className="how-item"><span className="how-icon"><Users size={20} /></span><span><b>Bring everyone in</b><small>Share one link. Play anywhere.</small></span></div>
      </section>

      <footer className="home-footer">
        <span>lettershift <span className="footer-dot">©</span> 2026</span>
        <span>Better with your group chat.</span>
      </footer>
    </main>
  );
}

function LetterTile({ value, tone }: { value: string; tone: string }) {
  return <span className={`letter-tile tile-${tone}`}>{value}</span>;
}
