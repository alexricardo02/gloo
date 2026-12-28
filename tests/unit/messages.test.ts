import { describe, it, expect } from "vitest";
import de from "@/messages/de.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import fr from "@/messages/fr.json";
import it_ from "@/messages/it.json";

type Leaves = Record<string, unknown>;

/** "a.b.0.c" -> value. Arrays are walked too, so their length is compared through their keys. */
function flatten(value: unknown, path = "", out: Leaves = {}): Leaves {
  if (value !== null && typeof value === "object") {
    if (Array.isArray(value)) out[`${path}.length`] = value.length;
    for (const [key, child] of Object.entries(value)) flatten(child, path ? `${path}.${key}` : key, out);
  } else {
    out[path] = value;
  }
  return out;
}

/** ICU argument names and rich-text tags of a message. */
const placeholders = (message: unknown) =>
  [...String(message).matchAll(/\{\s*(\w+)|<\/?\w+\s*\/?>/g)].map((m) => m[1] ?? m[0]).sort();

const english = flatten(en);

describe.each(Object.entries({ de, es, fr, it: it_ }))("messages/%s.json matches en.json", (_locale, messages) => {
  const translated = flatten(messages);
  const shared = Object.keys(english).filter((key) => key in translated);

  it("has the same keys and array lengths", () => {
    expect(Object.keys(english).filter((key) => !(key in translated))).toEqual([]);
    expect(Object.keys(translated).filter((key) => !(key in english))).toEqual([]);
    for (const key of shared.filter((k) => k.endsWith(".length"))) expect([key, translated[key]]).toEqual([key, english[key]]);
  });

  it("has the same placeholders and rich-text tags", () => {
    for (const key of shared) expect([key, placeholders(translated[key])]).toEqual([key, placeholders(english[key])]);
  });

  it("has the same type values in the games", () => {
    for (const key of shared.filter((k) => k.endsWith(".type"))) expect([key, translated[key]]).toEqual([key, english[key]]);
  });
});

it.each(Object.entries({ de, en, es, fr, it: it_ }))("messages/%s.json has no empty value", (_locale, messages) => {
  const empty = Object.entries(flatten(messages)).filter(([, v]) => typeof v === "string" && v.trim() === "");
  expect(empty.map(([key]) => key)).toEqual([]);
});
