import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedCatalogUrl, catalogKindFromPath, catalogUrlFromFields, catalogUrlFromText } from "./driveLinks.ts";

test("catalog paths are recognized and stored objects are not", () => {
  assert.equal(catalogKindFromPath("job/drive-link/abc"), "drive");
  assert.equal(catalogKindFromPath("drive-link/qbo-bill"), "drive");
  assert.equal(catalogKindFromPath("job/onedrive-link/abc"), "onedrive");
  assert.equal(catalogKindFromPath("onedrive-link/file"), "onedrive");
  assert.equal(catalogKindFromPath("job/plans/sheet.pdf"), null);
});

test("only https Drive, Docs, 1drv, and SharePoint hosts are accepted", () => {
  assert.equal(allowedCatalogUrl("https://drive.google.com/file/d/abc/view"), "https://drive.google.com/file/d/abc/view");
  assert.equal(allowedCatalogUrl("https://docs.google.com/document/d/abc"), "https://docs.google.com/document/d/abc");
  assert.equal(allowedCatalogUrl("https://1drv.ms/b/s!abc"), "https://1drv.ms/b/s!abc");
  assert.ok(allowedCatalogUrl("https://rosenex.sharepoint.com/sites/ops/file.pdf"));
  assert.equal(allowedCatalogUrl("http://drive.google.com/file/d/abc"), null);
  assert.equal(allowedCatalogUrl("https://evil.example/drive.google.com"), null);
  assert.equal(allowedCatalogUrl("javascript:alert(1)"), null);
});

test("the URL is taken from the catalog marker or another allowed https link", () => {
  assert.equal(
    catalogUrlFromText("Invoice scan. Open in Drive: https://drive.google.com/file/d/abc/view", "drive"),
    "https://drive.google.com/file/d/abc/view",
  );
  assert.equal(
    catalogUrlFromFields("onedrive", [null, "Open in OneDrive: https://1drv.ms/b/s!xyz"]),
    "https://1drv.ms/b/s!xyz",
  );
  assert.equal(catalogUrlFromText("Open in Drive: https://evil.example/x", "drive"), null);
});
