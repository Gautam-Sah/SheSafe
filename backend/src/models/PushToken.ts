import { Schema, model, type Types } from 'mongoose';

/** Where to send alerts for a signed-in phone. A phone belongs to one account at a time. */
export interface IPushToken {
  token: string;
  userId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const pushTokenSchema = new Schema<IPushToken>(
  {
    token: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  { timestamps: true },
);

export const PushToken = model<IPushToken>('PushToken', pushTokenSchema);
