import test from "node:test";
import assert from "node:assert/strict";
import {
  filterShipments,
  filterOperationalData,
  inPeriod,
  periodFilter,
} from "../src/domain/operational-filters.js";
test("un écran sans catalogue pendant le chargement ou le choix du réseau ne plante pas", () => {
  for (const data of [{}, {chooseManager:true}, {requests:[]}]) {
    const result=filterOperationalData(data,{});
    assert.deepEqual(result.catalogue.stock,[]);
    assert.deepEqual(result.catalogue.estimates,[]);
    assert.deepEqual(result.catalogue.shopEstimates,[]);
    assert.deepEqual(result.requests,[]);
  }
  assert.equal(filterOperationalData(null,{}),null);
});
test("les périodes respectent le calendrier camerounais et les bornes inclusives", () => {
  assert.deepEqual(periodFilter('today','2026-11-27'),{startDate:'2026-11-27',endDate:'2026-11-27'});
  assert.deepEqual(periodFilter("quarter", "2026-11-25"), {
    startDate: "2026-10-01",
    endDate: "2026-11-25",
  });
  assert.deepEqual(periodFilter("semester", "2026-11-25"), {
    startDate: "2026-07-01",
    endDate: "2026-11-25",
  });
  assert.equal(
    inPeriod("2026-10-31T23:30:00Z", {
      startDate: "2026-11-01",
      endDate: "2026-11-01",
    }),
    true,
  );
  assert.equal(inPeriod(null, { startDate: "2026-11-01" }), false);
  assert.equal(inPeriod("invalid", { endDate: "2026-11-25" }), false);
});
test("filtrer une expédition ne modifie ni le bon complet ni les quantités de réception à traiter", () => {
  const source = [
    {
      id: "S1",
      sentAt: "2026-11-05T10:00:00Z",
      warehouseId: "W1",
      recipientType: "am",
      recipientId: "A",
      lines: [
        { productId: "P", sent: 8 },
        { productId: "Q", sent: 3 },
      ],
    },
    {
      id: "S2",
      sentAt: "2026-10-01T10:00:00Z",
      warehouseId: "W2",
      recipientType: "shop",
      recipientId: "B",
      lines: [{ productId: "P", sent: 9 }],
    },
  ];
  const filtered = filterShipments(source, {
    startDate: "2026-11-01",
    product: "P",
    recipientId: "am:A",
    warehouseId: "W1",
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].lines.length, 1);
  assert.equal(source[0].lines.length, 2);
});
test("les mêmes filtres produit, AM et entrepôt alimentent tableaux et KPI sans changer le catalogue de saisie", () => {
  const data = {
    catalogue: {
      products: [{ id: "P" }, { id: "Q" }],
      stock: [
        { productId: "P", warehouseId: "W", quantity: 10 },
        { productId: "Q", warehouseId: "W", quantity: 20 },
      ],
      estimates: [
        { productId: "P", managerId: "A", estimatedNeed: 4 },
        { productId: "P", managerId: "B", estimatedNeed: 7 },
      ],
    },
    requests: [
      {
        id: "R",
        createdAt: "2026-11-01T12:00:00Z",
        managerId: "A",
        warehouseId: "W",
        lines: [
          { productId: "P", requested: 2 },
          { productId: "Q", requested: 3 },
        ],
      },
    ],
  };
  const result = filterOperationalData(data, {
    product: "P",
    amId: "A",
    warehouseId: "W",
    startDate: "2026-11-01",
  });
  assert.equal(result.requests[0].lines.length, 1);
  assert.equal(result.catalogue.stock.length, 1);
  assert.equal(result.catalogue.estimates.length, 1);
  assert.equal(data.requests[0].lines.length, 2);
  assert.equal(result.requests[0].fullRequest.lines.length, 2);
  assert.equal(result.catalogue.products.length, 2);
});
