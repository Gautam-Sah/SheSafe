import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface ILocationHistory {
  emergencySessionId: Types.ObjectId;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  recordedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type LocationHistoryDocument = HydratedDocument<ILocationHistory>;

const locationSchema = new Schema<ILocationHistory>(
  {
    emergencySessionId: {
      type: Schema.Types.ObjectId,
      ref: 'EmergencySession',
      required: true,
      index: true,
    },
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    accuracy: { type: Number, default: null, min: 0 },
    recordedAt: { type: Date, required: true, default: Date.now },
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

locationSchema.index({ emergencySessionId: 1, recordedAt: 1 });

export const LocationHistory = model<ILocationHistory>('LocationHistory', locationSchema);
