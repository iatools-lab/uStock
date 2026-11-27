import {profileAnalyticsMenus} from '../../shared/profile-analytics.js';
export const supplyMenus = {
  am: [
    { id: "dashboard", label: "Résumé", tabs: [] },
    { id: "objectifs", label: "Ventes et objectifs", tabs: [] },
    {
      id: "",
      label: "Mon stock",
      tabs: [
        ["products", "Par produit"],
        ["holders", "Par détenteur"],
      ],
    },
    {
      id: "besoins",
      label: "Mes demandes",
      tabs: [
        ["current", "En cours"],
        ["propose", "Besoins estimés"],
        ["history", "Historique"],
      ],
    },
    {
      id: "livraisons",
      label: "Mes réceptions",
      tabs: [],
    },
    { id: "signature", label: "Ma signature", tabs: [] },
  ],
  commercial: [
    { id: "dashboard", label: "Résumé", tabs: [] },
    { id: "objectifs", label: "Objectifs de vente", tabs: [] },
    {
      id: "",
      label: "Demandes de stock",
      tabs: [
        ["verify", "À vérifier"],
        ["current", "En cours"],
        ["processed", "Traitées"],
        ["history", "Historique"],
      ],
    },
    {
      id: "stock",
      label: "Stock national",
      tabs: [],
    },
    ...profileAnalyticsMenus.commercial.map(([id,label])=>({id,label,tabs:[]})),
    {
      id: "livraisons",
      label: "Livraisons et réceptions",
      tabs: [
        ["expected", "Attendues"],
        ["confirm", "En transit"],
        ["received", "Réceptionnées"],
      ],
    },
  ],
  supply: [
    { id: "dashboard", label: "R\u00e9sum\u00e9", tabs: [] },
    {
      id: "",
      label: "Demandes",
      tabs: [
        ["pending", "\u00c0 traiter"],
        ["approved", "Valid\u00e9es"],
        ["rejected", "Refus\u00e9es"],
        ["all", "Toutes"],
      ],
    },
    { id: "approvisionnement", label: "Approvisionnements", tabs: [] },
    { id: "stock", label: "Stock disponible", tabs: [] },
    ...profileAnalyticsMenus.supply.map(([id,label])=>({id,label,tabs:[]})),
    { id: "signature", label: "Ma signature", tabs: [] },
  ],
};
export const profileMenuOrder={
 am:['dashboard','objectifs','','besoins','livraisons','signature'],
 commercial:['dashboard','objectifs','performance','analytique','stock','carte','previsions','','livraisons'],
 supply:['dashboard','stock','carte','previsions','','approvisionnement','signature'],
};
for(const role of Object.keys(profileMenuOrder))supplyMenus[role].sort((a,b)=>profileMenuOrder[role].indexOf(a.id)-profileMenuOrder[role].indexOf(b.id));
export function supplyMenuPath(role,id){return id|| (role==='am'?'stock':'demandes');}
export function supplyMenuId(role,path){path=path.replace(/^\/+|\/+$/g,'');return path===(role==='am'?'stock':'demandes')?'':path;}
export const supplyStates = {
  PROPOSED: "À vérifier par le commercial",
  UPDATED: "Proposition modifiée",
  SUBMITTED: "À traiter",
  APPROVED: "Validée",
  PREPARED: "Prête",
  SHIPPED: "Expédiée",
  RECEIVED: "Réceptionnée",
  DISPUTED: "Avec écart",
  RESOLVED: "Écart résolu",
  REJECTED: "Refusée",
  CANCELLED: "Annulée",
};
export function requestsForTab(requests, role, page, tab) {
  if (role === "am") {
    const statuses =
      page === "besoins"
        ? {
            propose: ["PROPOSED"],
            current: [
              "PROPOSED",
              "SUBMITTED",
              "APPROVED",
              "PREPARED",
              "SHIPPED",
              "DISPUTED",
            ],
            history: ["RECEIVED", "RESOLVED", "REJECTED", "CANCELLED"],
          }[tab]
        : page === "livraisons"
          ? {
              expected: ["APPROVED", "PREPARED"],
              confirm: ["SHIPPED"],
              received: ["RECEIVED", "DISPUTED", "RESOLVED"],
            }[tab]
          : null;
    return statuses
      ? requests.filter((r) => statuses.includes(r.status))
      : requests;
  }
  const groups =
    role === "commercial"
      ? {
          "": {
            verify: ["PROPOSED"],
            current: [
              "SUBMITTED",
              "APPROVED",
              "PREPARED",
              "SHIPPED",
              "DISPUTED",
            ],
            processed: ["RECEIVED", "RESOLVED", "REJECTED", "CANCELLED"],
          },
          livraisons: {
            expected: ["APPROVED", "PREPARED"],
            confirm: ["SHIPPED"],
            received: ["RECEIVED", "DISPUTED", "RESOLVED"],
          },
        }
      : {
          "": {
            pending: ["SUBMITTED"],
            approved: [
              "APPROVED",
              "PREPARED",
              "SHIPPED",
              "RECEIVED",
              "DISPUTED",
              "RESOLVED",
            ],
            rejected: ["REJECTED"],
          },
          preparation: {
            prepare: ["APPROVED"],
            ready: ["PREPARED"],
            shipped: ["SHIPPED", "RECEIVED", "DISPUTED", "RESOLVED"],
          },
          livraisons: {
            transit: ["SHIPPED"],
            delivered: ["RECEIVED", "RESOLVED"],
            issues: ["DISPUTED"],
          },
        };
  const statuses = groups[page]?.[tab];
  return statuses
    ? requests.filter((r) => statuses.includes(r.status))
    : requests;
}
