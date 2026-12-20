import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

/** A running trip. Only the latest location is kept, and the document is deleted when it ends. */
export interface ITripSession {
  userId: Types.ObjectId;
  startedAt: Date;
  expiresAt: Date;
  lastLatitude: number;
  lastLongitude: number;
  lastLocationAt: Date;
  lastSeenAt: Date;
  lossNotified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type TripSessionDocument = HydratedDocument<ITripSession>;

const tripSchema = new Schema<ITripSession>(
  {
    // Unique: one trip per person.
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    startedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: true },
    lastLatitude: { type: Number, required: true, min: -90, max: 90 },
    lastLongitude: { type: Number, required: true, min: -180, max: 180 },
    lastLocationAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    lossNotified: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const TripSession = model<ITripSession>('TripSession', tripSchema);
