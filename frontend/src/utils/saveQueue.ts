// Serialize writes for one snippet while retaining the most recent edit.
import type { Snippet } from '../App';

export type SaveJob = { key: string; latest: Snippet; createdId?: number };

// One writer per snippet. Coalesce blur, autosave and manual saves while the network is busy.
export async function flushEdits(job: SaveJob, write: (value: Snippet) => Promise<Snippet>) {
  let id = job.latest.id;
  for (;;) {
    const snapshot = job.latest;
    const saved = await write(id ? { ...snapshot, id } : snapshot);
    if (!saved?.id) throw new Error('Missing saved snippet ID');
    if (job.latest === snapshot) return saved;
    // Typing continued during creation. The next write must update the row we just created.
    id = saved.id;
    if (!snapshot.id) job.createdId = id;
  }
}
