import type { Identity } from "@/lib/types";

const keyFor = (code: string) => `lettershift:${code.toUpperCase()}`;

export function readIdentity(code: string): Identity | null {
  try {
    const raw = localStorage.getItem(keyFor(code));
    if (!raw) return null;
    const value = JSON.parse(raw) as Identity;
    return value.memberId && value.token ? value : null;
  } catch {
    return null;
  }
}

export function saveIdentity(code: string, identity: Identity) {
  localStorage.setItem(keyFor(code), JSON.stringify(identity));
}
