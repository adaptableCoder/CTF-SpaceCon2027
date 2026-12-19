import { EventState } from '@prisma/client';
import { prisma } from '../db/prisma';

const EVENT_STATE_TTL_MS = 2_000;
let cachedState: EventState | null = null;
let cacheExpiresAt = 0;

export async function getCachedEventState(): Promise<EventState | null> {
  const now = Date.now();
  if (cachedState && cacheExpiresAt > now) {
    return cachedState;
  }
  const state = await prisma.eventState.findUnique({ where: { id: 'singleton' } });
  cachedState = state;
  cacheExpiresAt = now + EVENT_STATE_TTL_MS;
  return state;
}

export function invalidateEventStateCache(): void {
  cachedState = null;
  cacheExpiresAt = 0;
}
