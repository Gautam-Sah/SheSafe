import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface ILocationHistory {
  emergencySessionId: Types.ObjectId;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  recordedAt: Date;
  /** Id created on the phone, so a retried upload is not stored twice. */
  clientPointId?: string;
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
    clientPointId: { type: String, maxlength: 64 },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        delete ret.clientPointId;
        return ret;
      },
    },
  },
);

locationSchema.index({ emergencySessionId: 1, recordedAt: 1 });
locationSchema.index(
  { emergencySessionId: 1, clientPointId: 1 },
  { unique: true, partialFilterExpression: { clientPointId: { $type: 'string' } } },
);

export const LocationHistory = model<ILocationHistory>('LocationHistory', locationSchema);
