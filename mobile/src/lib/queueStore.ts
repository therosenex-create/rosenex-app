import AsyncStorage from '@react-native-async-storage/async-storage';
import type { QueueItem } from './offline';
import type { PhotoItem } from './photos';
import type { DocUpload } from './employeeDocs';

const KEY = 'rosenex.crew.queue.v1';

export type ReportDraft = {
  id: string;
  projectId: string;
  reportDate: string;
  work: string;
  delays: string;
  issues: string;
  materials: string;
  equipment: string;
};

export type SavedQueue = { punches: QueueItem[]; photos: PhotoItem[]; reports: ReportDraft[]; documents: DocUpload[] };

const empty = (): SavedQueue => ({ punches: [], photos: [], reports: [], documents: [] });

export async function loadQueue(): Promise<SavedQueue> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return empty();
    const parsed = JSON.parse(raw) as Partial<SavedQueue>;
    return { punches: parsed.punches ?? [], photos: parsed.photos ?? [], reports: parsed.reports ?? [], documents: parsed.documents ?? [] };
  } catch {
    return empty();
  }
}

export async function saveQueue(q: SavedQueue): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(q));
}
