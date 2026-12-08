import test from "node:test";
import assert from "node:assert/strict";
import { socialMetadataHtml } from "../server/app-html.ts";

const html =
  '<meta property="og:image" content="/foody-share.png"><meta name="twitter:image" content="/foody-share.png"><meta property="og:url" content="/">';

test("social metadata uses an absolute origin and never includes query or fragment secrets", () => {
  const result = socialMetadataHtml(
    html,
    "https://foody.example",
    "/share?private=ignored#secret",
  );
  assert.equal(
    (result.match(/https:\/\/foody.example\/foody-share.png/g) ?? []).length,
    2,
  );
  assert.ok(
    result.includes('property="og:url" content="https://foody.example/share"'),
  );
  assert.ok(!result.includes("ignored") && !result.includes("secret"));
  assert.ok(
    socialMetadataHtml(
      html,
      "https://foody.example",
      "//elsewhere.example/path",
    ).includes('content="https://foody.example/path"'),
  );
});

test("social metadata rejects unsafe public origins", () => {
  for (const origin of [
    "javascript:alert(1)",
    "https://user:password@foody.example",
    "https://foody.example/path",
    "https://foody.example/?secret=value",
  ])
    assert.throws(() => socialMetadataHtml(html, origin, "/"));
});
