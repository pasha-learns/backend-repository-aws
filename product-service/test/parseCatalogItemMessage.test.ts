import { parseCatalogItemMessage } from "../lambda/lib/parseCatalogItemMessage";

describe("parseCatalogItemMessage", () => {
  test("parses valid catalog item with id and count", () => {
    const result = parseCatalogItemMessage(
      JSON.stringify({
        id: "1",
        title: "Test Product",
        price: 100,
        count: 5
      })
    );

    expect(result).toEqual({
      ok: true,
      item: {
        id: "1",
        data: {
          title: "Test Product",
          description: "",
          price: 100,
          count: 5
        }
      }
    });
  });

  test("parses string numeric fields from CSV import", () => {
    const result = parseCatalogItemMessage(
      JSON.stringify({
        id: "2",
        title: "Second Item",
        price: "250",
        count: "12"
      })
    );

    expect(result).toEqual({
      ok: true,
      item: {
        id: "2",
        data: {
          title: "Second Item",
          description: "",
          price: 250,
          count: 12
        }
      }
    });
  });

  test("defaults count to 0 when omitted", () => {
    const result = parseCatalogItemMessage(
      JSON.stringify({
        title: "No Count",
        price: 10
      })
    );

    expect(result).toEqual({
      ok: true,
      item: {
        id: undefined,
        data: {
          title: "No Count",
          description: "",
          price: 10,
          count: 0
        }
      }
    });
  });

  test("rejects invalid JSON", () => {
    expect(parseCatalogItemMessage("not-json")).toEqual({
      ok: false,
      message: "Invalid JSON body"
    });
  });

  test("rejects missing title", () => {
    expect(parseCatalogItemMessage(JSON.stringify({ price: 10 }))).toEqual({
      ok: false,
      message: "title is required and must be a non-empty string"
    });
  });

  test("rejects negative price", () => {
    expect(
      parseCatalogItemMessage(
        JSON.stringify({ title: "Bad", price: -1, count: 1 })
      )
    ).toEqual({
      ok: false,
      message: "price must be a non-negative integer"
    });
  });
});
