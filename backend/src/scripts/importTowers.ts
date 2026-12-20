/* eslint-disable no-console */
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { env } from '../config/env.js';
import { CoverageBuilder, parseTowerRow, saveCoverage } from '../modules/zones/towers.js';

/**
 * Usage: npm run import:towers -- 404.csv.gz 405.csv.gz
 * Pass every country file in one run: each run replaces the previous coverage.
 */
async function readFile(file: string, builder: CoverageBuilder, countries: Set<number>) {
  const source = createReadStream(file);
  const input = file.endsWith('.gz') ? source.pipe(createGunzip()) : source;
  // pipe() does not forward errors, so a missing file would otherwise go unreported.
  const failed = new Promise<never>((_resolve, reject) => {
    source.on('error', reject);
    input.on('error', reject);
  });
  const read = (async () => {
    for await (const line of createInterface({ input, crlfDelay: Infinity })) {
      const row = parseTowerRow(line);
      if (row && countries.has(row.mcc)) builder.addTower(row.latitude, row.longitude, row.range);
    }
  })();
  await Promise.race([read, failed]);
}

async function main() {
  const files = process.argv.slice(2);
  if (files.length === 0) throw new Error('Pass one or more OpenCelliD .csv or .csv.gz files');
  const countries = new Set(env.TOWER_MCCS.split(',').map(Number));
  const builder = new CoverageBuilder();

  for (const file of files) {
    await readFile(file, builder, countries);
    console.log(`${file}: ${builder.towers} towers so far`);
  }

  await connectDatabase();
  const tiles = await saveCoverage(builder);
  console.log(`Saved ${tiles} coverage tiles from ${builder.towers} towers`);
  await disconnectDatabase();
}

main().catch((error) => {
  console.error('Import failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
