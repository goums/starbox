import { createHmac } from "node:crypto";
import type { ProviderId } from "../../src/types";
import { AGE_BUCKET_MINUTES } from "./spec";

/** Opaque per-unit id: base64url(HMAC-SHA256(salt, provider|realId))[0:12]. The salt is random per process and rotated at least daily, so ids cannot be followed for long. */
export function opaqueId(salt: Buffer, provider: ProviderId, realId: string): string {
  return createHmac("sha256", salt).update(`id|${provider}|${realId}`).digest("base64url").slice(0, 12);
}

/** A stable pseudo-random number in [0, 1) for (salt, key, purpose): the same inputs always give the same value, a new salt gives a new one. */
export function unitRandom(salt: Buffer, key: string, purpose: string): number {
  return createHmac("sha256", salt).update(`${purpose}|${key}`).digest().readUInt32BE(0) / 2 ** 32;
}

/** Per-unit bucket edges in minutes: every edge gets its own random position inside its range (so two published crossings cannot be combined to solve for one hidden parameter), sorted ascending. */
export function unitEdges(salt: Buffer, key: string, purpose: string, ranges: ReadonlyArray<readonly [number, number]>): number[] {
  return ranges.map(([lo, hi], i) => lo + (hi - lo) * unitRandom(salt, key, `${purpose}|edge${i}`)).sort((a, b) => a - b);
}

export const AGE_EDGE_RANGES = AGE_BUCKET_MINUTES.map((m) => [m * 0.5, m * 1.5] as const);
export const STOPPED_EDGE_RANGES = [[2.5, 7.5], [8, 22], [20, 30]] as const;

const bucket = (minutes: number, edges: readonly number[]) => { const i = edges.findIndex((b) => minutes < b); return i < 0 ? edges.length : i; };

/** Age bucket 0..3 (about under 5 min, 5 to 30 min, 30 min to 2 h, over 2 h); `edges` are this unit's own edges from unitEdges(AGE_EDGE_RANGES). */
export const ageBucket = (ageMs: number, edges: readonly number[]): number => bucket(Math.max(0, ageMs) / 60_000, edges);

/** Stopped bucket 1..3 (about under 5 min, 5 to 15 min, 15 to 30 min), or 4 when the unit stopped longer ago than its last edge (not published). */
export const stoppedBucket = (sinceMs: number, edges: readonly number[]): number => 1 + bucket(Math.max(0, sinceMs) / 60_000, edges);
