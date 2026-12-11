import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { appendEditHistory, isVisitUnpaid } from '../lib/visitSummary';
import { Note, Visit, VisitEditSource } from '../types';
import { updateVisit } from './days';
import { syncNotesForVisit, updateNote } from './notes';

function getCurrentActor(): string {
  return auth.currentUser?.email || 'system';
}

export async function markVisitSolvedWithSync(
  dayId: string,
  visit: Visit,
  source: VisitEditSource = 'pending'
): Promise<void> {
  const now = Date.now();
  const actor = getCurrentActor();
  const wasUnpaid = isVisitUnpaid(visit);

  await updateVisit(dayId, visit.id, {
    followUp: false,
    unpaid: false,
    paid: true,
    paidAt: now,
    solvedAt: now,
    solvedFromUnpaid: wasUnpaid,
    lastModifiedBy: actor,
    lastModifiedAt: now,
    editHistory: appendEditHistory(visit.editHistory, {
      at: now,
      by: actor,
      source,
      changes: [wasUnpaid ? 'Marked as Paid & Solved' : 'Marked as Solved'],
    }),
  });

  await syncNotesForVisit({
    visitId: visit.id,
    noteId: visit.noteId,
    patch: { resolved: true },
  });
}

export async function reopenVisitWithSync(
  dayId: string,
  visit: Visit,
  source: VisitEditSource = 'pending'
): Promise<void> {
  const now = Date.now();
  const actor = getCurrentActor();
  const shouldRestoreUnpaid =
    visit.solvedFromUnpaid === true ||
    (visit.solvedFromUnpaid === undefined &&
      visit.payment !== 'cash' &&
      visit.payment !== 'prepaid');

  await updateVisit(dayId, visit.id, {
    followUp: true,
    solvedAt: undefined,
    ...(shouldRestoreUnpaid
      ? {
          unpaid: true,
          paid: false,
          paidAt: undefined,
        }
      : {}),
    lastModifiedBy: actor,
    lastModifiedAt: now,
    editHistory: appendEditHistory(visit.editHistory, {
      at: now,
      by: actor,
      source,
      changes: [shouldRestoreUnpaid ? 'Reopened as Unpaid / Follow-up' : 'Reopened for Follow-up'],
    }),
  });

  await syncNotesForVisit({
    visitId: visit.id,
    noteId: visit.noteId,
    patch: { followUp: true, resolved: false },
  });
}

export async function setVisitPaidWithSync(
  dayId: string,
  visit: Partial<Visit> & { id: string },
  paid: boolean,
  source: VisitEditSource = 'summary'
): Promise<void> {
  const now = Date.now();
  const actor = getCurrentActor();

  let editHistory = visit.editHistory;
  let followUp = visit.followUp;
  let solvedAt = visit.solvedAt;
  let noteId = visit.noteId;

  if (editHistory === undefined) {
    try {
      const snap = await getDoc(doc(db, 'days', dayId, 'visits', visit.id));
      if (snap && snap.exists()) {
        const data = snap.data() as Visit;
        editHistory = data.editHistory;
        if (followUp === undefined) followUp = data.followUp;
        if (solvedAt === undefined) solvedAt = data.solvedAt;
        if (noteId === undefined) noteId = data.noteId;
      }
    } catch (err) {
      console.warn(`setVisitPaidWithSync(${dayId}, ${visit.id}) getDoc fallback:`, err);
    }
  }

  if (paid) {
    const resolvesFollowUp = followUp === true;
    await updateVisit(dayId, visit.id, {
      paid: true,
      unpaid: false,
      paidAt: now,
      ...(resolvesFollowUp
        ? {
            followUp: false,
            solvedAt: now,
            solvedFromUnpaid: true,
          }
        : {}),
      lastModifiedBy: actor,
      lastModifiedAt: now,
      editHistory: appendEditHistory(editHistory, {
        at: now,
        by: actor,
        source,
        changes: [resolvesFollowUp ? 'Marked as Paid & Solved' : 'Marked as Paid'],
      }),
    });

    if (resolvesFollowUp) {
      await syncNotesForVisit({
        visitId: visit.id,
        noteId,
        patch: { resolved: true },
      });
    }
    return;
  }

  const reopensSolved = Boolean(solvedAt);
  await updateVisit(dayId, visit.id, {
    paid: false,
    unpaid: true,
    paidAt: undefined,
    ...(reopensSolved
      ? {
          solvedAt: undefined,
          followUp: true,
        }
      : {}),
    lastModifiedBy: actor,
    lastModifiedAt: now,
    editHistory: appendEditHistory(editHistory, {
      at: now,
      by: actor,
      source,
      changes: [reopensSolved ? 'Reopened as Unpaid' : 'Marked as Unpaid'],
    }),
  });

  if (reopensSolved) {
    await syncNotesForVisit({
      visitId: visit.id,
      noteId,
      patch: { followUp: true, resolved: false },
    });
  }
}

export async function resolveNoteWithSync(
  note: Note,
  source: VisitEditSource = 'notes'
): Promise<void> {
  await updateNote(note.id, { resolved: true });
  if (!note.dayId || !note.visitId) return;

  try {
    const visitRef = doc(db, 'days', note.dayId, 'visits', note.visitId);
    const snap = await getDoc(visitRef);
    if (!snap || !snap.exists()) return;
    const visit = snap.data() as Visit;
    const now = Date.now();
    const actor = getCurrentActor();

    await updateVisit(note.dayId, note.visitId, {
      followUp: false,
      solvedAt: visit.solvedAt || now,
      lastModifiedBy: actor,
      lastModifiedAt: now,
      editHistory: appendEditHistory(visit.editHistory, {
        at: now,
        by: actor,
        source,
        changes: [
          source === 'pending'
            ? 'Follow-up resolved from Pending'
            : 'Follow-up resolved from Notes',
        ],
      }),
    });
  } catch (err) {
    console.warn(`resolveNoteWithSync(${note.id}) visit sync error:`, err);
  }
}

export async function reopenNoteWithSync(
  note: Note,
  source: VisitEditSource = 'notes'
): Promise<void> {
  await updateNote(note.id, { followUp: true, resolved: false });
  if (!note.dayId || !note.visitId) return;

  try {
    const visitRef = doc(db, 'days', note.dayId, 'visits', note.visitId);
    const snap = await getDoc(visitRef);
    if (!snap || !snap.exists()) return;
    const visit = snap.data() as Visit;
    const now = Date.now();
    const actor = getCurrentActor();

    await updateVisit(note.dayId, note.visitId, {
      followUp: true,
      solvedAt: undefined,
      lastModifiedBy: actor,
      lastModifiedAt: now,
      editHistory: appendEditHistory(visit.editHistory, {
        at: now,
        by: actor,
        source,
        changes: ['Follow-up reopened'],
      }),
    });
  } catch (err) {
    console.warn(`reopenNoteWithSync(${note.id}) visit sync error:`, err);
  }
}
