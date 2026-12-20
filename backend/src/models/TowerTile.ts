import { Schema, model } from 'mongoose';

/** Public cell tower coverage for a tile of 100 x 100 map squares, one bit per square. */
export interface ITowerTile {
  _id: string;
  ty: number;
  tx: number;
  /** Squares reached by at least one known tower. */
  covered: Buffer;
  /** Blocks of 10 x 10 squares with a tower within 30 km, so the area has usable data. */
  near: Buffer;
  importId: string;
}

const towerTileSchema = new Schema<ITowerTile>(
  {
    _id: { type: String, required: true },
    ty: { type: Number, required: true },
    tx: { type: Number, required: true },
    covered: { type: Buffer, required: true },
    near: { type: Buffer, required: true },
    importId: { type: String, required: true, index: true },
  },
  { versionKey: false },
);

towerTileSchema.index({ ty: 1, tx: 1 });

export const TowerTile = model<ITowerTile>('TowerTile', towerTileSchema);
