import {recentFirst} from './recent-first.js';
export const operationalFilterKeys = [
  "dileId",
  "startDate",
  "endDate",
  "product",
  "amId",
  "warehouseId",
  "shopId",
  "holderId",
  "recipientType",
  "recipientId",
];
export const operationalToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Douala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export function periodFilter(kind, today = operationalToday()) {
  if(kind==='today')return {startDate:today,endDate:today};
  if (kind === "all") return { startDate: "", endDate: "" };
  const year = today.slice(0, 4),
    month = Number(today.slice(5, 7));
  const first =
    kind === "month"
      ? month
      : kind === "quarter"
        ? Math.floor((month - 1) / 3) * 3 + 1
        : kind === "semester"
          ? Math.floor((month - 1) / 6) * 6 + 1
          : 1;
  return {
    startDate: `${year}-${String(first).padStart(2, "0")}-01`,
    endDate: today,
  };
}
export function inPeriod(value, filters) {
  if (!filters.startDate && !filters.endDate) return true;
  if (!value) return false;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(String(value)) &&
    !Number.isFinite(Date.parse(value))
  )
    return false;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
    ? String(value)
    : new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Douala",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(value));
  return (
    (!filters.startDate || date >= filters.startDate) &&
    (!filters.endDate || date <= filters.endDate)
  );
}
export function filterShipments(rows, filters) {
  return rows
    .filter(
      (s) =>
        inPeriod(s.sentAt, filters) &&
        (!filters.amId ||
          (s.recipientType === "am" && s.recipientId === filters.amId)) &&
        (!filters.warehouseId || s.warehouseId === filters.warehouseId) &&
        (!filters.recipientType || s.recipientType === filters.recipientType) &&
        (!filters.recipientId ||
          `${s.recipientType}:${s.recipientId}` === filters.recipientId),
    )
    .map((s) => ({
      ...s,
      lines: s.lines.filter(
        (l) => !filters.product || l.productId === filters.product,
      ),
    }))
    .filter((s) => s.lines.length);
}
export function filterOperationalData(data, filters) {
  if (!data) return data;
  const product = (r) =>
    !filters.product || (r.productId || r.productReference) === filters.product;
  const manager = (r) => !filters.amId || r.managerId === filters.amId;
  const warehouse = (r) =>
    !filters.warehouseId || r.warehouseId === filters.warehouseId;
  const requests = (data.requests || [])
    .filter((r) => manager(r) && warehouse(r) && inPeriod(r.createdAt, filters))
    .map((r) => ({ ...r, fullRequest: r, lines: r.lines.filter(product) }))
    .filter((r) => r.lines.length);
  return {
    ...data,
    activePeriod: Boolean(filters.startDate || filters.endDate),
    requests:recentFirst(requests),
    shipments: recentFirst(filterShipments(data.shipments || [], filters)),
    holders: (data.holders || []).filter(product),
    reservations: (data.reservations || []).filter(
      (r) => product(r) && warehouse(r),
    ),
    catalogue: {
      ...data.catalogue,
      stock: (data.catalogue?.stock || []).filter(
        (r) => product(r) && warehouse(r),
      ),
      estimates: (data.catalogue?.estimates || []).filter(
        (r) => product(r) && manager(r),
      ),
      shopEstimates: (data.catalogue?.shopEstimates || []).filter(
        (r) => product(r) && (!filters.shopId || r.shopId === filters.shopId),
      ),
    },
  };
}
