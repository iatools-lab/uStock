import readXlsxFile from "read-excel-file/node";
import { stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const normalize = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/&/g, " ET ")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
const clean = (value) =>
  ["NULL", "N A", "NONE", ""].includes(normalize(value))
    ? null
    : String(value).trim();
const unique = (rows, field) => {
  const values = [...new Set(rows.map((row) => row[field]).filter(Boolean))];
  return values.length === 1 ? values[0] : null;
};
const aliases = {
  AFANLOUM: "AFAMLOUM",
  TOUBOUROU: "TOUBORO",
  AKOM2: "AKOM II",
  "AKOM 2": "AKOM II",
  "NGAMBE TIKAR": "NGAMBE TIKAR",
};
let cached;
let agentWorkbook;
let legacyHierarchy;
let fullHierarchy;
let workbookCache, workbookPending;
async function readWorkbook(file, mtime) {
  if (workbookCache?.mtime === mtime) return workbookCache.book;
  if (workbookPending?.mtime === mtime) return workbookPending.promise;
  const promise = readXlsxFile(fileURLToPath(file))
    .then((book) => {
      workbookCache = { mtime, book };
      return book;
    })
    .finally(() => {
      if (workbookPending?.promise === promise) workbookPending = null;
    });
  workbookPending = { mtime, promise };
  return promise;
}
export async function loadAgentAssignments() {
  const file = new URL("../Agents_Terrain_Uniformises.xlsx", import.meta.url),
    info = await stat(file);
  const legacyFile=new URL('../Agents_Terrain_Uniformises_Corrige_V2.xlsx',import.meta.url),legacyInfo=await stat(legacyFile);
  const hierarchyFile=new URL('../Agents_Hierarchie_Terrain.xlsx',import.meta.url),hierarchyInfo=await stat(hierarchyFile);
  const identity=`${info.mtimeMs}:${legacyInfo.mtimeMs}:${hierarchyInfo.mtimeMs}`;
  if (agentWorkbook?.mtime === identity) return agentWorkbook.assignments;
  const book = await readWorkbook(file, info.mtimeMs);
  if(legacyHierarchy?.mtime!==legacyInfo.mtimeMs)legacyHierarchy={mtime:legacyInfo.mtimeMs,book:await readXlsxFile(fileURLToPath(legacyFile))};
  if(fullHierarchy?.mtime!==hierarchyInfo.mtimeMs)fullHierarchy={mtime:hierarchyInfo.mtimeMs,book:await readXlsxFile(fileURLToPath(hierarchyFile))};
  const assignments = parseAgentAssignments(book,legacyHierarchy.book,fullHierarchy.book);
  agentWorkbook = { mtime: identity, assignments };
  return assignments;
}
export function parseAgentAssignments(book,legacyBook=[],hierarchyBook=[]) {
  const data = book.find((sheet) => sheet.sheet === "Agents_uniformises")?.data;
  if (!data || normalize(data[0]?.[0]) !== "AGENT NUMBER")
    throw new Error("INVALID_AGENT_MAPPING");
  const grouped = new Map();
  for (const row of data.slice(1)) {
    const id = clean(row[0]);
    if (!id) continue;
    const list = grouped.get(id) || [];
    list.push(row);
    grouped.set(id, list);
  }
  const assignments = new Map();
  for (const [id, list] of grouped) {
    // Les doublons contradictoires ne sont jamais départagés par l'ordre du fichier.
    const fields = [3, 4, 5, 6].map((index) => {
      const values = [
        ...new Set(list.map((r) => clean(r[index])).filter(Boolean)),
      ];
      return values.length === 1 ? values[0] : null;
    });
    const names = [...new Set(list.map((r) => clean(r[1])).filter(Boolean))],
      roles = [...new Set(list.map((r) => clean(r[2])).filter(Boolean))];
    assignments.set(id, {
      zone: fields[0],
      region: fields[1],
      department: fields[2],
      arrondissement: fields[3],
      identity: {
        name: names.length === 1 ? names[0] : null,
        role: roles.length === 1 ? roles[0] : null,
      },
    });
  }
  const conflicts = new Set(
    (book.find((s) => s.sheet === "Conflits_a_verifier")?.data || [])
      .slice(1)
      .filter((row) => normalize(row[1]).includes("CONFLIT DE NOM"))
      .map((row) => clean(row[0])),
  );
  const hierarchy = new Map();
  const mbaLinks=new Map();
  const dileLinks = new Map();
  for (const row of (
    book.find((s) => s.sheet === "Informations_complementaires")?.data || []
  ).slice(1)) {
    const id = clean(row[0]),
      manager = clean(row[5]);
    const dile = clean(row[4]);
    const mba=clean(row[3]);if(id&&mba&&!conflicts.has(id)){const links=mbaLinks.get(id)||new Set();links.add(mba);mbaLinks.set(id,links);}
    if (id && dile && !conflicts.has(id)) {
      const links = dileLinks.get(id) || new Set();
      links.add(dile);
      dileLinks.set(id, links);
    }
    if (!id || !manager || conflicts.has(id)) continue;
    const list = hierarchy.get(id) || new Set();
    list.add(manager);
    hierarchy.set(id, list);
  }
  for (const [id, list] of hierarchy)
    if (assignments.has(id) && list.size === 1)
      assignments.get(id).managerId = [...list][0];
  for (const [id, list] of dileLinks)
    if (assignments.has(id) && list.size === 1)
      assignments.get(id).dileId = [...list][0];
  for(const [id,list] of mbaLinks)if(assignments.has(id)&&list.size===1)assignments.get(id).mbaId=[...list][0];
  const old=legacyBook.find(s=>s.sheet==='Controle_qualite')?.data||[];
  if(normalize(old[0]?.[4])==='DILE SOURCE'&&normalize(old[0]?.[5])==='AREA MANAGER SOURCE'){
    const grouped=new Map();
    for(const row of old.slice(1)){const id=clean(row[1]);if(!id||conflicts.has(id)||!assignments.has(id))continue;if(!grouped.has(id))grouped.set(id,{dile:new Set(),manager:new Set()});const g=grouped.get(id);if(clean(row[4]))g.dile.add(clean(row[4]));if(clean(row[5]))g.manager.add(clean(row[5]));}
    for(const [id,g] of grouped){const a=assignments.get(id);if(!dileLinks.has(id)&&g.dile.size===1)a.dileId=[...g.dile][0];if(!hierarchy.has(id)&&g.manager.size===1)a.managerId=[...g.manager][0];}
  }
  const source=hierarchyBook.find(s=>s.sheet==='Hierarchie')?.data||[];
  if(source.length&&normalize(source[0]?.[0])!=='AGENT NUMBER')throw new Error('INVALID_AGENT_HIERARCHY');
  const declared=new Map();
  for(const row of source.slice(1)){const id=clean(row[0]);if(!id||conflicts.has(id))continue;if(!declared.has(id))declared.set(id,[]);declared.get(id).push(row);}
  for(const [id,list] of declared){
    if(!assignments.has(id))assignments.set(id,{identity:{name:unique(list.map(r=>({value:clean(r[1])})),'value'),role:unique(list.map(r=>({value:clean(r[2])})),'value')}});
    const a=assignments.get(id);
    for(const [index,field,latest] of [[3,'mbaId',mbaLinks],[4,'dileId',dileLinks],[5,'managerId',hierarchy]]){
      if(latest.has(id))continue;const values=[...new Set(list.map(r=>clean(r[index])).filter(Boolean))];
      if(values.length===1)a[field]=values[0];else if(values.length>1)a[field]=null;
    }
  }
  return assignments;
}
export async function loadTerritories() {
  const file = new URL("../Agents_Terrain_Uniformises.xlsx", import.meta.url);
  const info = await stat(file);
  if (cached?.mtime === info.mtimeMs) return cached.rows;
  const workbook = await readWorkbook(file, info.mtimeMs);
  const data = workbook.find(
    (sheet) => sheet.sheet === "Referentiel_localites",
  )?.data;
  if (!data) throw new Error("INVALID_MAPPING");
  if (normalize(data[0]?.[3]) !== "ARRONDISSEMENT")
    throw new Error("INVALID_MAPPING");
  const rows = data
    .slice(1)
    .filter((row) => row[1] && row[2] && row[3] && row[4])
    .map(([country, region, department, arrondissement, zone]) => ({
      country,
      region,
      department,
      arrondissement,
      zone,
    }));
  cached = { mtime: info.mtimeMs, rows };
  return rows;
}
export function locateAgent(agent, rows) {
  const role = normalize(agent.role),
    placeAccount = ["ADMINISTRATOR", "POINT RELAIS", "SAV"].includes(role);
  let candidates = [],
    method = "unmapped";
  const matchPlace = (value) => {
    const key = aliases[normalize(value)] || normalize(value);
    if (!key) return [];
    const exact = rows.filter((row) => {
      const full = normalize(row.arrondissement),
        base = normalize(row.arrondissement.replace(/\([^)]*\)/g, ""));
      return (
        full === key ||
        base === key ||
        normalize(row.arrondissement.match(/\(([^)]+)\)/)?.[1]) === key
      );
    });
    if (exact.length) return exact;
    // Un nom de ville peut désigner plusieurs arrondissements : seuls les parents communs sont retenus.
    return rows.filter(
      (row) =>
        normalize(row.arrondissement.replace(/\([^)]*\)/g, "")).replace(
          /\s+(?:I|II|III|IV|V|VI|VII|VIII|IX|X|\d+)$/,
          "",
        ) === key,
    );
  };
  for (const [value, evidence] of [
    [clean(agent.location_arrondissement), "arrondissement"],
    [clean(agent.location_commune), "commune"],
    [clean(agent.location_zone), "locality"],
    [clean(agent.location_village), "village"],
  ]) {
    candidates = matchPlace(value);
    if (!candidates.length && value) {
      const parts = String(value)
        .split(/[\n+;,]+/)
        .map((part) => part.trim())
        .filter(Boolean);
      if (parts.length > 1) {
        const matches = parts.map(matchPlace);
        if (matches.every((list) => list.length))
          candidates = [...new Set(matches.flat())];
      }
    }
    if (candidates.length) {
      method = evidence;
      break;
    }
  }
  if (!candidates.length && placeAccount) {
    let name = clean(agent.agent_name);
    if (name) {
      name = normalize(name)
        .replace(
          /^(?:BOUTIQUE\s+)?(?:POINT\s+)?(?:RELAIS?|ENTREPOT|SOUS ENTREPOT)\s+/,
          "",
        )
        .replace(/^BOUTIQUE\s+/, "")
        .replace(/\s+RELAIS?$/, "");
      candidates = matchPlace(name);
      // Ville explicite dans le nom d'un compte de lieu, sans attribuer un arrondissement arbitraire.
      if (!candidates.length)
        for (const city of [
          "DOUALA",
          "YAOUNDE",
          "BAFOUSSAM",
          "BERTOUA",
          "GAROUA",
          "NGAOUNDERE",
          "MAROUA",
        ]) {
          if (new RegExp(`(?:^| )${city}(?: |$)`).test(name)) {
            candidates = matchPlace(city);
            if (candidates.length) break;
          }
        }
      if (candidates.length) method = "place_name";
    }
  }
  const district = normalize(clean(agent.location_district)).replace(
    /\s+\d+$/,
    "",
  );
  if (!candidates.length && district) {
    candidates = rows.filter((row) => normalize(row.department) === district);
    if (candidates.length) method = "department";
  }
  const rawRegion = normalize(clean(agent.location_region)).replace(
    /\s+\d+$/,
    "",
  );
  if (!candidates.length && rawRegion) {
    candidates = rows.filter((row) => normalize(row.region) === rawRegion);
    if (candidates.length) method = "region";
  }
  const declaredZone = rows.some(
    (row) => normalize(row.zone) === normalize(agent.entity_name),
  )
    ? rows.find((row) => normalize(row.zone) === normalize(agent.entity_name))
        .zone
    : null;
  const mappedZone = unique(candidates, "zone");
  // Une zone déclarée ne sert pas à choisir entre plusieurs arrondissements homonymes.
  const zone =
    mappedZone ||
    (candidates.length === 0 ||
    candidates.some((row) => row.zone === declaredZone)
      ? declaredZone
      : null);
  const zoneRows = candidates.length
    ? candidates
    : zone
      ? rows.filter((row) => row.zone === zone)
      : [];
  return {
    region: unique(zoneRows, "region"),
    department: unique(candidates, "department"),
    arrondissement: unique(candidates, "arrondissement"),
    zone,
    method: method === "unmapped" && zone ? "entity_zone" : method,
    conflict: Boolean(
      declaredZone &&
      candidates.length &&
      !candidates.some((row) => row.zone === declaredZone),
    ),
    holderKind:
      role === "ADMINISTRATOR"
        ? "central"
        : role === "AREA MANAGER"
          ? "am"
          : role === "POINT RELAIS"
            ? "shop"
            : ["BA+", "BA", "MBA", "FACO"].includes(role)
              ? "agent"
              : role === "SAV"
                ? "sav"
                : "unknown",
  };
}
const mappingCache = new WeakMap();
export function attachManagers(mapped) {
  const byId = new Map(mapped.map((agent) => [agent.agent_number, agent]));
  const managers = new Map();
  for (const agent of mapped.filter(
    (a) => a.holderKind === "am" && a.zone && a.is_active !== false,
  )) {
    const list = managers.get(agent.zone) || [];
    list.push(agent);
    managers.set(agent.zone, list);
  }
  for (const agent of mapped) {
    const explicit = byId.get(agent.declaredAmId);
    agent.amId =
      agent.holderKind === "am"
        ? agent.agent_number
        : explicit?.holderKind === "am"
          ? explicit.agent_number
          : managers.get(agent.zone)?.length === 1
            ? managers.get(agent.zone)[0].agent_number
            : null;
  }
  return mapped;
}
export function enrichAgentNetwork(agents, links) {
  const byId = new Map(agents.map((a) => [a.agent_number, a])),
    sources = new Map();
  for (const link of links) {
    const source = byId.get(link.source_id),
      agent = byId.get(link.holder_id);
    if (
      !source ||
      !agent ||
      source.holderKind === "central" ||
      agent.holderKind === "central" ||
      source.agent_number === agent.agent_number
    )
      continue;
    if (!["POINT RELAIS", "AREA MANAGER"].includes(normalize(link.source_role)))
      continue;
    const values = sources.get(agent.agent_number) || [];
    values.push(source);
    sources.set(agent.agent_number, values);
  }
  // Un historique partagé entre plusieurs territoires ne crée pas d'affectation.
  const updates = [];
  for (const [id, network] of sources) {
    const agent = byId.get(id);
    const coherent = network.every((source) =>
      ["zone", "region"].every(
        (field) =>
          !agent[field] ||
          !source[field] ||
          normalize(agent[field]) === normalize(source[field]),
      ),
    );
    if (!coherent) continue;
    const fields = {};
    for (const field of ["zone", "region"]) {
      const value = network.every((source) => source[field])
        ? unique(network, field)
        : null;
      if (!agent[field] && value) fields[field] = value;
    }
    if (Object.keys(fields).length) updates.push({ agent, fields });
  }
  for (const { agent, fields } of updates)
    Object.assign(agent, fields, { method: "historical_distribution_network" });
  return attachManagers(agents);
}
export function mapAgents(agents, rows, assignments = new Map()) {
  const canonicalIndexes = new Map(
    ["zone", "region", "department", "arrondissement"].map((field) => {
      const index = new Map();
      for (const row of rows) {
        const key = normalize(row[field]);
        if (!index.has(key)) index.set(key, new Set());
        index.get(key).add(row[field]);
      }
      return [field, index];
    }),
  );
  const known = new Set(agents.map((a) => a.agent_number));
  agents = [
    ...agents,
    ...[...assignments]
      .filter(([id]) => !known.has(id))
      .map(([id, assignment]) => ({
        agent_number: id,
        agent_name: assignment.identity?.name,
        role: assignment.identity?.role,
        in_crm: false,
        team: "[]",
        referenceOnly: true,
      })),
  ];
  let cache = mappingCache.get(rows);
  if (!cache) {
    cache = new Map();
    mappingCache.set(rows, cache);
  }
  const mapped = agents.map((agent) => {
    const key = JSON.stringify([
      agent.role,
      agent.location_arrondissement,
      agent.location_commune,
      agent.location_village,
      agent.location_zone,
      agent.location_district,
      agent.location_region,
      agent.entity_name,
      ["ADMINISTRATOR", "POINT RELAIS", "SAV"].includes(normalize(agent.role))
        ? agent.agent_name
        : null,
    ]);
    let location = cache.get(key);
    if (!location) {
      location = locateAgent(agent, rows);
      cache.set(key, location);
    }
    const assigned = assignments.get(agent.agent_number);
    if (!assigned) return { ...agent, ...location };
    const canonical = (value, field) => {
      if (!value) return null;
      const matches = canonicalIndexes.get(field).get(normalize(value));
      return matches?.size === 1 ? [...matches][0] : value;
    };
    const declared = Object.fromEntries(
      ["zone", "region", "department", "arrondissement"]
        .filter((field) => assigned[field])
        .map((field) => [field, canonical(assigned[field], field)]),
    );
    const inferredKey = JSON.stringify([
      "assigned",
      agent.role,
      assigned.arrondissement,
      assigned.department,
      assigned.region,
      assigned.zone,
      ["ADMINISTRATOR", "POINT RELAIS", "SAV"].includes(normalize(agent.role))
        ? agent.agent_name
        : null,
    ]);
    let inferred = cache.get(inferredKey);
    if (!inferred) {
      inferred = locateAgent(
        {
          ...agent,
          location_arrondissement: assigned.arrondissement || null,
          location_commune: null,
          location_zone: null,
          location_village: null,
          location_district: assigned.department || null,
          location_region: assigned.region || null,
          entity_name: assigned.zone || null,
        },
        rows,
      );
      cache.set(inferredKey, inferred);
    }
    const geo = { ...location };
    for (const field of ["region", "department", "arrondissement", "zone"])
      if (inferred[field]) geo[field] = inferred[field];
    const conflict =
      location.conflict ||
      Object.entries(declared).some(
        ([field, value]) =>
          location[field] && normalize(location[field]) !== normalize(value),
      );
    return {
      ...agent,
      ...geo,
      ...declared,
      declaredAmId: assigned.managerId || null,
      dileId: assigned.dileId || null,
      mbaId: assigned.mbaId || null,
      method: Object.keys(declared).length ? "agent_workbook" : location.method,
      conflict: Boolean(conflict),
    };
  });
  const byId = new Map(mapped.map((agent) => [agent.agent_number, agent]));
  const shopLinks = new Map();
  for (const shop of mapped.filter((agent) => agent.holderKind === "shop")) {
    let members = [];
    try {
      members = JSON.parse(shop.team || "[]");
    } catch {}
    if (!Array.isArray(members)) continue;
    for (const member of members) {
      const id = String(member?.agent_number ?? member?.name ?? "");
      if (byId.has(id)) {
        const links = shopLinks.get(id) || [];
        links.push(shop);
        shopLinks.set(id, links);
      }
    }
  }
  for (const agent of mapped) {
    const linked = shopLinks.get(agent.agent_number) || [];
    if (!linked.length) continue;
    for (const field of ["region", "department", "arrondissement", "zone"])
      if (!agent[field]) agent[field] = unique(linked, field);
    if (linked.length === 1) agent.linkedShopId = linked[0].agent_number;
    if (agent.method === "unmapped") agent.method = "crm_team";
  }
  for (const agent of mapped) {
    agent.shopId =
      agent.holderKind === "shop"
        ? agent.agent_number
        : agent.linkedShopId || null;
  }
  return attachManagers(mapped);
}
