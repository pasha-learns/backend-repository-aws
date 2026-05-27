import type { CreateProductInput } from "./productDb";

export interface ParsedCatalogItem {
  id?: string;
  data: CreateProductInput;
}

function parseNonNegativeInteger(
  value: unknown,
  fieldName: string,
  required: boolean
): { ok: true; value: number } | { ok: false; message: string } {
  if (value === undefined || value === null || value === "") {
    if (required) {
      return { ok: false, message: `${fieldName} is required` };
    }
    return { ok: true, value: 0 };
  }

  const num =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value.trim())
        : NaN;

  if (!Number.isInteger(num) || num < 0) {
    return {
      ok: false,
      message: `${fieldName} must be a non-negative integer`,
    };
  }

  return { ok: true, value: num };
}

export function parseCatalogItemMessage(
  body: string
):
  | { ok: true; item: ParsedCatalogItem }
  | { ok: false; message: string } {
  if (!body.trim()) {
    return { ok: false, message: "Message body is required" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body) as unknown;
  } catch {
    return { ok: false, message: "Invalid JSON body" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, message: "Body must be a JSON object" };
  }

  const o = parsed as Record<string, unknown>;

  let id: string | undefined;
  if (o.id !== undefined && o.id !== null && o.id !== "") {
    if (typeof o.id !== "string" && typeof o.id !== "number") {
      return { ok: false, message: "id must be a string or number when provided" };
    }
    const idText = String(o.id).trim();
    if (idText.length > 0) {
      id = idText;
    }
  }

  const title = o.title;
  if (typeof title !== "string" || title.trim().length === 0) {
    return {
      ok: false,
      message: "title is required and must be a non-empty string",
    };
  }

  let description = "";
  if (o.description !== undefined && o.description !== null && o.description !== "") {
    if (typeof o.description !== "string") {
      return { ok: false, message: "description must be a string when provided" };
    }
    description = o.description;
  }

  const priceResult = parseNonNegativeInteger(o.price, "price", true);
  if (!priceResult.ok) {
    return priceResult;
  }

  const countResult = parseNonNegativeInteger(o.count, "count", false);
  if (!countResult.ok) {
    return countResult;
  }

  return {
    ok: true,
    item: {
      id,
      data: {
        title: title.trim(),
        description,
        price: priceResult.value,
        count: countResult.value,
      },
    },
  };
}
