// ============================================================
// GrindHub — Cross-Tab State Synchronization Bus
// Combines BroadcastChannel with a localStorage pulse fallback
// so multiple open tabs stay synchronized for the same account.
// ============================================================

export type SyncScope =
  | 'sessions'
  | 'bankroll'
  | 'goals'
  | 'social'
  | 'profile'
  | 'settings'
  | 'demo_cleared';

export interface CrossTabSyncMessage {
  tabId: string;
  userId: string;
  scopes: SyncScope[];
  ts: number;
}

const CHANNEL_NAME = 'grindhub-sync';
const STORAGE_PULSE_KEY = 'grindhub-sync-pulse';
const TAB_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
  }
  return channel;
}

/**
 * Emits a cross-tab invalidation event for the given authenticated `userId` and domain scopes.
 */
export function emitCrossTabSync(userId: string | undefined | null, scopes: SyncScope[]): void {
  if (typeof window === 'undefined' || !userId || scopes.length === 0) return;

  const msg: CrossTabSyncMessage = {
    tabId: TAB_ID,
    userId,
    scopes: Array.from(new Set(scopes)),
    ts: Date.now(),
  };

  try {
    getChannel()?.postMessage(msg);
  } catch {
    // Ignore closed channel errors
  }

  try {
    window.localStorage.setItem(STORAGE_PULSE_KEY, JSON.stringify(msg));
  } catch {
    // Ignore storage quota / private browsing errors
  }
}

/**
 * Subscribes to cross-tab invalidation events from OTHER tabs (`tabId !== TAB_ID`).
 */
export function subscribeCrossTabSync(handler: (msg: CrossTabSyncMessage) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;

  let lastTs = 0;

  const dispatchIfRemote = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return;
    const msg = raw as Partial<CrossTabSyncMessage>;
    if (
      typeof msg.tabId !== 'string' ||
      msg.tabId === TAB_ID ||
      typeof msg.userId !== 'string' ||
      !Array.isArray(msg.scopes) ||
      typeof msg.ts !== 'number'
    ) {
      return;
    }
    if (msg.ts <= lastTs) return;
    lastTs = msg.ts;
    handler(msg as CrossTabSyncMessage);
  };

  const bc = getChannel();
  const onMessage = (event: MessageEvent) => {
    dispatchIfRemote(event.data);
  };
  bc?.addEventListener('message', onMessage);

  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_PULSE_KEY || !event.newValue) return;
    try {
      dispatchIfRemote(JSON.parse(event.newValue));
    } catch {
      // Ignore malformed pulse
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    bc?.removeEventListener('message', onMessage);
    window.removeEventListener('storage', onStorage);
  };
}
