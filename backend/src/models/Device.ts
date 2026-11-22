import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export type SocketConnectionStatus = 'online' | 'offline';

export interface IDevice {
  userId: Types.ObjectId;
  deviceName: string;
  socketConnectionStatus: SocketConnectionStatus;
  lastConnectedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type DeviceDocument = HydratedDocument<IDevice>;

const deviceSchema = new Schema<IDevice>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    deviceName: { type: String, required: true, trim: true, maxlength: 120 },
    socketConnectionStatus: {
      type: String,
      required: true,
      enum: ['online', 'offline'],
      default: 'offline',
    },
    lastConnectedAt: { type: Date, default: null },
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

deviceSchema.index({ userId: 1, deviceName: 1 }, { unique: true });

export const Device = model<IDevice>('Device', deviceSchema);
