import { getRedisClient } from '../config/redis.js';

const ACQUIRE_SEATS_LUA = `
local userId = ARGV[1]
local ttlMs = tonumber(ARGV[2])

for i = 1, #KEYS do
  local existing = redis.call("GET", KEYS[i])
  if existing and existing ~= userId then
    return 0
  end
end

for i = 1, #KEYS do
  redis.call("SET", KEYS[i], userId, "PX", ttlMs)
end

return 1
`;

const RELEASE_SEATS_LUA = `
local userId = ARGV[1]
local released = 0

for i = 1, #KEYS do
  local existing = redis.call("GET", KEYS[i])
  if existing == userId then
    redis.call("DEL", KEYS[i])
    released = released + 1
  end
end

return released
`;

export function seatLockKey(eventId: string, seatId: string): string {
  return `lock:seat:${eventId}:${seatId}`;
}

export async function acquireRedisSeatLocks(
  eventId: string,
  seatIds: string[],
  userId: string,
  ttlMs: number,
): Promise<boolean> {
  if (seatIds.length === 0) return true;
  const redis = getRedisClient();
  const keys = seatIds.map((id) => seatLockKey(eventId, id));
  const result = await redis.eval(ACQUIRE_SEATS_LUA, keys.length, ...keys, userId, String(ttlMs));
  return Number(result) === 1;
}

export async function releaseRedisSeatLocks(
  eventId: string,
  seatIds: string[],
  userId: string,
): Promise<number> {
  if (seatIds.length === 0) return 0;
  const redis = getRedisClient();
  const keys = seatIds.map((id) => seatLockKey(eventId, id));
  const result = await redis.eval(RELEASE_SEATS_LUA, keys.length, ...keys, userId);
  return Number(result);
}

export async function forceDeleteRedisSeatLocks(eventId: string, seatIds: string[]): Promise<void> {
  if (seatIds.length === 0) return;
  const redis = getRedisClient();
  const keys = seatIds.map((id) => seatLockKey(eventId, id));
  await redis.del(...keys);
}
