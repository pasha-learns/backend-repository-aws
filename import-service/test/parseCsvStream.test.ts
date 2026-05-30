import { Readable } from "node:stream";
import { pipeCsvRows } from "../lambda/lib/parseCsvStream";

describe("pipeCsvRows", () => {
  test("invokes onRow for each parsed row", async () => {
    const rows: Record<string, string>[] = [];
    const stream = Readable.from(Buffer.from("a,b\n1,2\n3,4\n"));
    await pipeCsvRows(stream, (row) => {
      rows.push(row);
    });
    expect(rows).toEqual([
      { a: "1", b: "2" },
      { a: "3", b: "4" }
    ]);
  });
});
