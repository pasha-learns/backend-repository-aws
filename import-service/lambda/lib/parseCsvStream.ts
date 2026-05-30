import type { Readable } from "node:stream";
import csv from "csv-parser";

export function pipeCsvRows(
  stream: Readable,
  onRow: (row: Record<string, string>) => void | Promise<void>
): Promise<void> {
  return new Promise((resolve, reject) => {
    const rows: Record<string, string>[] = [];
    stream
      .pipe(csv())
      .on("data", (row: Record<string, string>) => rows.push(row))
      .on("end", () => {
        (async () => {
          for (const row of rows) {
            await onRow(row);
          }
          resolve();
        })().catch(reject);
      })
      .on("error", reject);
  });
}
