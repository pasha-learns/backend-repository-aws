import { Readable } from "node:stream";
import { pipeCsvRows } from "../lambda/lib/parseCsvStream";

describe("pipeCsvRows", () => {
  test("invokes logLine for each parsed row", async () => {
    const lines: string[] = [];
    const stream = Readable.from(Buffer.from("a,b\n1,2\n3,4\n"));
    await pipeCsvRows(stream, (line) => lines.push(line));
    expect(lines).toEqual([JSON.stringify({ a: "1", b: "2" }), JSON.stringify({ a: "3", b: "4" })]);
  });
});
