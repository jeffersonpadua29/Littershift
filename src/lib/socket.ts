"use client";

import { io, type Socket } from "socket.io-client";

let socket: Socket | null = null;

export function getSocket() {
  if (!socket) {
    socket = io({ autoConnect: true, reconnection: true, reconnectionAttempts: Infinity });
  }
  return socket;
}
