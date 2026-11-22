import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export type EmergencyStatus = 'active' | 'resolved';

export interface IEmergencySession {
  userId: Types.ObjectId;
  status: EmergencyStatus;
  startedAt: Date;
  resolvedAt: Date | null;
  lastLatitude: number | null;
  lastLongitude: number | null;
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
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  },
);

sessionSchema.index({ userId: 1, status: 1 });
sessionSchema.index({ status: 1, startedAt: -1 });

export const EmergencySession = model<IEmergencySession>('EmergencySession', sessionSchema);
