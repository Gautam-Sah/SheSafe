import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface IEmergencyContact {
  userId: Types.ObjectId;
  name: string;
  phone: string;
  priority: number;
  createdAt: Date;
  updatedAt: Date;
}

export type EmergencyContactDocument = HydratedDocument<IEmergencyContact>;

const contactSchema = new Schema<IEmergencyContact>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    phone: { type: String, required: true, trim: true },
    priority: { type: Number, required: true, min: 1, max: 5 },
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

contactSchema.index({ userId: 1, priority: 1 }, { unique: true });

export const EmergencyContact = model<IEmergencyContact>('EmergencyContact', contactSchema);
