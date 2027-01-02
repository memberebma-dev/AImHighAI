/**
 * Submits all URLs from public/sitemap.xml (https://www.aimhighai.io) to
 * IndexNow using the verification key in public/5adce6e9beff605fc144c5b5b358d05b.txt.
 * Usage: node --experimental-strip-types scripts/indexnow.ts [--dry-run]
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const CANONICAL_HOST = "www.aimhighai.io";
const KEY_FILE = "5adce6e9beff605fc144c5b5b358d05b.txt";
const root = process.cwd();
const key = readFileSync(resolve(root, "public", KEY_FILE), "utf8").trim();
const sitemap = readFileSync(resolve(root, "public", "sitemap.xml"), "utf8");

const urlList = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1].trim()).filter(Boolean);
if (!key || urlList.length === 0) {
  console.error("Missing IndexNow key or sitemap URLs.");
  process.exit(1);
}

const host = new URL(urlList[0]).host || CANONICAL_HOST;
const payload = {
  host,
  key,
  keyLocation: `https://${host}/${KEY_FILE}`,
  urlList,
};

if (process.argv.includes("--dry-run")) {
  console.log(JSON.stringify(payload, null, 2));
  process.exit(0);
}

const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify(payload),
});
const text = await res.text().catch(() => "");
console.log(`IndexNow status=${res.status} host=${host} urls=${urlList.length}${text ? ` body=${text}` : ""}`);
if (!res.ok) process.exit(1);
