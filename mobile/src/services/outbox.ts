import { createOutbox } from '../lib/outbox';
import { localStore } from '../storage/localStore';
import { errorKind } from '../utils/errors';
import { getCurrentUserId } from './currentUser';
import { resolveEmergency, uploadPoints } from './emergency';
import { endTrip } from './trips';

export const outbox = createOutbox(localStore, {
  uploadPoints,
  end: ({ kind, id, endedAt }) => (kind === 'emergency' ? resolveEmergency(id, endedAt) : endTrip(id)),
  errorKind,
  currentUserId: getCurrentUserId,
});
