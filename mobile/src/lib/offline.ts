// Punch queue. The database accepts each item once (client id or entry id)
// and refuses times in the future or older than 72 hours.

export type MealAnswer = {
  status: string;
  mealStart: string | null;
  mealEnd: string | null;
  note: string | null;
};

export type ShiftItem = {
  kind: 'shift';
  clientId: string;
  jobId: string | null;
  jobName: string | null;
  clockIn: string;
  clockOut: string | null;
  inLat: number | null;
  inLng: number | null;
  inAcc: number | null;
  inStatus: string | null;
  outLat: number | null;
  outLng: number | null;
  outAcc: number | null;
  outStatus: string | null;
  meal: MealAnswer | null;
};

export type CloseItem = {
  kind: 'close';
  entryId: string;
  clockOut: string;
  outLat: number | null;
  outLng: number | null;
  outAcc: number | null;
  outStatus: string | null;
  meal: MealAnswer | null;
};

export type QueueItem = ShiftItem | CloseItem;

export function upsertQueue(items: QueueItem[], item: QueueItem): QueueItem[] {
  if (item.kind === 'shift') {
    const i = items.findIndex((x) => x.kind === 'shift' && x.clientId === item.clientId);
    if (i < 0) return [...items, item];
    const prev = items[i] as ShiftItem;
    const merged: ShiftItem = {
      ...prev,
      ...item,
      clockIn: prev.clockIn,
      inLat: prev.inLat,
      inLng: prev.inLng,
      inAcc: prev.inAcc,
      inStatus: prev.inStatus,
    };
    return items.map((x, idx) => (idx === i ? merged : x));
  }
  const i = items.findIndex((x) => x.kind === 'close' && x.entryId === item.entryId);
  if (i < 0) return [...items, item];
  return items.map((x, idx) => (idx === i ? item : x));
}

export function isNetworkError(e: unknown): boolean {
  const message = typeof e === 'string' ? e
    : e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : '';
  return /network|fetch|offline|timeout|load failed|failed to fetch|internet/i.test(message);
}

/** The server will keep refusing these, so they must not sit in the queue. */
export function permanentPunchError(message: string): boolean {
  return /72 hours|in the future|correction request|not allowed|duplicate key|already clocked/i.test(message);
}

export type PunchPoster = {
  recordShift: (item: ShiftItem) => Promise<void>;
  closeShift: (item: CloseItem) => Promise<void>;
};

export async function syncPunches(items: QueueItem[], poster: PunchPoster): Promise<{ left: QueueItem[]; errors: string[] }> {
  const left: QueueItem[] = [];
  const errors: string[] = [];
  for (const item of items) {
    try {
      if (item.kind === 'shift') await poster.recordShift(item);
      else await poster.closeShift(item);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      errors.push(message);
      if (!permanentPunchError(message)) left.push(item);
    }
  }
  return { left, errors };
}
