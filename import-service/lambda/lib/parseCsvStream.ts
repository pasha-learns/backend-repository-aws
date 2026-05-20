import type { Readable } from "node:stream";
import csv from "csv-parser";

export function pipeCsvRows(stream: Readable, logLine: (line: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    stream
      .pipe(csv())
      .on("data", (row: Record<string, string>) => {
        logLine(JSON.stringify(row));
      })
      .on("end", () => resolve())
      .on("error", reject);
  });
}
