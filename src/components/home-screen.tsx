"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowDownRight, ArrowUpRight, Check, Clock3, Copy, Link2, Users, Volume2, X } from "lucide-react";
import { useState } from "react";
import { getSocket } from "@/lib/socket";
import { saveIdentity } from "@/lib/identity";

const avatars = ["🦊", "🐸", "🐼", "🐯", "🐙", "🦄", "🐻", "🐨"];

export function HomeScreen() {
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(avatars[0]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const reduceMotion = useReducedMotion();

  function createGame() {
    if (creating) return;
    setCreating(true);
    setError("");
    const socket = getSocket();
    socket.emit("create-room", { name: name.trim() || "Host", avatar }, (result: {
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
            <label className="field-label" htmlFor="host-name">Your name for the game</label>
            <div className="host-name-row">
              <input
                id="host-name"
                maxLength={18}
                placeholder="Host"
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") createGame(); }}
              />
              <div className="avatar-picker" role="group" aria-label="Choose your host avatar">
                {avatars.slice(0, 4).map((item) => (
                  <button
                    className={`avatar-choice ${avatar === item ? "selected" : ""}`}
                    type="button"
                    key={item}
                    onClick={() => setAvatar(item)}
                    aria-label={`Choose ${item} avatar`}
                    aria-pressed={avatar === item}
                  >{item}</button>
                ))}
                <span className="avatar-more" title="More avatars in the room">+4</span>
              </div>
            </div>
            <button type="button" className="button button-primary create-button" onClick={createGame} disabled={creating}>
              <span>{creating ? "Making your room..." : "Create a game"}</span>
              <ArrowUpRight size={19} strokeWidth={2.2} aria-hidden="true" />
            </button>
            <AnimatePresence>
              {error && <motion.p className="inline-error" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>{error}</motion.p>}
            </AnimatePresence>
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
