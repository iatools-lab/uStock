import test from "node:test";
import assert from "node:assert/strict";
import { shopSupplyEstimates } from "../server/queries/supply-catalogue.mjs";
import { buildAnalysis } from "../server/queries/analytics.mjs";

test("les besoins de deux boutiques ne se compensent pas et seules les lignes positives sont conservées", () => {
  const rows = [
    {
      month: "2026-11",
      product: "P",
      productName: "Kit",
      status: "DEPLOYED",
      quantity: 90,
      amId: "AM",
      zone: "Zone 1",
      shopId: "A",
    },
    {
      month: "2026-11",
      product: "P",
      productName: "Kit",
      status: "INSTOCK",
      quantity: 1000,
      amId: "AM",
      zone: "Zone 1",
      shopId: "A",
    },
    {
      month: "2026-11",
      product: "P",
      productName: "Kit",
      status: "DEPLOYED",
      quantity: 90,
      amId: "AM",
      zone: "Zone 1",
      shopId: "B",
    },
    {
      month: "2026-11",
      product: "P",
      productName: "Kit",
      status: "INSTOCK",
      quantity: 4,
      amId: "AM",
      zone: "Zone 1",
      shopId: "B",
    },
    {
      month: "2026-11",
      product: "P",
      productName: "Kit",
      status: "DEPLOYED",
      quantity: 900,
      amId: "AM",
      zone: "Zone 1",
      shopId: null,
    },
  ];
  const analysis = buildAnalysis(rows, {
    start: "2026-09-01",
    end: "2026-11-29",
    days: 90,
    granularity: "month",
  });
  const needs = shopSupplyEstimates(analysis, [
    { value: "A", label: "Boutique A" },
    { value: "B", label: "Point relais B" },
  ]);
  assert.equal(needs.length, 1);
  assert.equal(needs[0].shopId, "B");
  assert.equal(needs[0].stock, 4);
  assert.equal(needs[0].estimatedNeed, 100);
});
