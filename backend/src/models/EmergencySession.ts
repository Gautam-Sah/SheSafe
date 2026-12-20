import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export type EmergencyStatus = 'active' | 'resolved';

export interface IEmergencySession {
  userId: Types.ObjectId;
  status: EmergencyStatus;
  startedAt: Date;
  resolvedAt: Date | null;
  lastLatitude: number | null;
  lastLongitude: number | null;
  /** When the last location was recorded on the phone, not when it arrived. */
  lastLocationAt: Date | null;
  /** When the phone last contacted the server about this session. */
  lastSeenAt: Date | null;
  /** True once contacts were told the connection was lost; cleared on recovery. */
  lossNotified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type EmergencySessionDocument = HydratedDocument<IEmergencySession>;

const sessionSchema = new Schema<IEmergencySession>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: {
      type: String,
      required: true,
      enum: ['active', 'resolved'],
      default: 'active',
    },
    startedAt: { type: Date, required: true, default: Date.now },
    resolvedAt: { type: Date, default: null },
    lastLatitude: { type: Number, default: null, min: -90, max: 90 },
    lastLongitude: { type: Number, default: null, min: -180, max: 180 },
    lastLocationAt: { type: Date, default: null },
    lastSeenAt: { type: Date, default: null },
    lossNotified: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        delete ret.lossNotified;
        return ret;
      },
    },
  },
);

sessionSchema.index({ userId: 1, status: 1 });
sessionSchema.index({ status: 1, startedAt: -1 });

export const EmergencySession = model<IEmergencySession>('EmergencySession', sessionSchema);
