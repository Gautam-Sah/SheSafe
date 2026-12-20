import { Schema, model } from 'mongoose';

/**
 * One person's connectivity report for one map square. The id is a one-way code that
 * differs per square, so reports cannot be linked to an account or to each other.
 */
export interface IZoneReport {
  _id: string;
  y: number;
  x: number;
  offlineOn: Date | null;
  onlineOn: Date | null;
  expiresAt: Date;
}

const zoneReportSchema = new Schema<IZoneReport>(
  {
    _id: { type: String, required: true },
    y: { type: Number, required: true },
    x: { type: Number, required: true },
    offlineOn: { type: Date },
    onlineOn: { type: Date },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

zoneReportSchema.index({ y: 1, x: 1 });
zoneReportSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ZoneReport = model<IZoneReport>('ZoneReport', zoneReportSchema);
