import pg from "pg";
import { queryStock } from "./queries/stock-query.mjs";
import { loadStockContext } from "./queries/territory-context.mjs";
import { openSelectionStore } from "./analysis-selection.mjs";
import {
  querySelection,
  countSelectionKeys,
} from "./queries/analysis-selection.mjs";
import { readFileSync, statSync } from "node:fs";
import { parseEnv } from "node:util";
import {
  connection,
  parseConfig,
  settings,
} from "../../backend/scripts/bi/config.mjs";
import { createSnapshotCache, snapshotKey } from "./snapshot-cache.mjs";
import { reportDatabaseFailure } from "./database-diagnostics.mjs";
import { querySalesExport } from "./queries/sales-export.mjs";
import { createReadQueryCache } from "./read-query-cache.mjs";
import { SupplyError } from "./supply-store.mjs";
import { openPostgresSupplyStore } from "./supply-postgres.mjs";
import { createAuthService } from "./auth.mjs";
import { querySupplyRecipients } from "./queries/direct-supply.mjs";
import { registerDirectSupplyRoutes } from "./direct-supply-routes.mjs";
import { registerSupplyRoutes } from "./supply-routes.mjs";
import { registerSalesObjectiveRoutes } from "./sales-objectives-routes.mjs";
import { queryObjectiveParticipants, queryObjectiveSales, scopeObjectiveCatalogue, loadObjectiveContext } from "./queries/sales-objectives.mjs";
import { objectivesWorkbook } from "./objectives-workbook.mjs";
import { objectiveLedger, objectiveMonth, ledgerMonth, monthEnd, nextMonth } from "../shared/sales-objectives.js";
import {buildObjectivePlan} from '../shared/objective-planning.js';
import {hierarchyAudit} from './queries/hierarchy-audit.mjs';
import {validateAgentProfile} from './queries/agent-profiles.mjs';
import {registerProfileAnalyticsRoutes} from './profile-analytics-routes.mjs';
import { shopSupplyEstimates } from "./queries/supply-catalogue.mjs";
import { assertSupplyAction } from "./supply-access.mjs";
import {
  querySupplyProducts,
  supplyStock,
  supplyEstimates,
  querySupplyKits,
} from "./queries/supply-catalogue.mjs";

export function configuration(overrides = {}) {
  let existing = {},
    local = {};
  // Les accès distants restent côté serveur ; TARGET_DB_* concerne seulement l'import local.
  try {
    existing = parseConfig(
      readFileSync(new URL("../../backend/.env", import.meta.url), "utf8"),
    );
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  try {
    local = parseEnv(
      readFileSync(new URL("../.env.local", import.meta.url), "utf8"),
    );
  } catch {}
  const e = { ...existing, ...local, ...process.env, ...overrides };
  const url = e.UKIT_DATABASE_URL || e.SOURCE_DATABASE_URL;
  if (url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error("URL PostgreSQL distante invalide");
    }
    if (!["postgres:", "postgresql:"].includes(parsed.protocol))
      throw new Error("URL PostgreSQL distante invalide");
    Object.assign(e, {
      SOURCE_DB_HOST: parsed.hostname,
      SOURCE_DB_PORT: parsed.port || "5432",
      SOURCE_DB_DATABASE: decodeURIComponent(parsed.pathname.slice(1)),
      SOURCE_DB_USER: decodeURIComponent(parsed.username),
      SOURCE_DB_PASSWORD: decodeURIComponent(parsed.password),
      SOURCE_DB_SSLMODE:
        parsed.searchParams.get("sslmode") || e.SOURCE_DB_SSLMODE || "require",
    });
  }
  return {
    ...connection(e, "source"),
    max: 4,
    keepAlive: true,
    application_name: "ukit-dashboard",
    options:
      "-c default_transaction_read_only=on -c statement_timeout=30000 -c jit=off",
  };
}
export function createLocalDatabase({ selectionStore, supplyStore } = {}) {
  const selection = selectionStore || openSelectionStore();
  const pool = new pg.Pool(configuration());
  pool.on("error", (error) => reportDatabaseFailure("pool", error));
  pool.on("connect", (client) => client.on("error", () => {}));
  const ttl = Number(settings().UKIT_CACHE_TTL_SECONDS ?? 60);
  if (!Number.isFinite(ttl) || ttl < 0 || ttl > 3600)
    throw new Error("INVALID_CACHE_TTL");
  const cache = createSnapshotCache({ ttl: ttl * 1000 });
  const objectiveCache = createSnapshotCache({ttl:Math.min(ttl,60)*1000,maxEntries:12});
  // Le referentiel ne contient pas de selection utilisateur ; il reste en memoire.
  const contexts = createSnapshotCache({
    ttl: Math.min(ttl, 60) * 1000,
    maxEntries: 4,
    clone: false,
  });
  const queries = createReadQueryCache({
    ttl: Math.min(ttl, 60) * 1000,
    maxEntries: 100,
    maxBytes: 32 * 1024 * 1024,
  });
  let context;
  const contextProvider = (c, date, identity) =>
    contexts.get(JSON.stringify([context, date, identity.loaded]), () =>
      loadStockContext(c, date, selection.agents?.()||[]),
    );
  async function snapshot(params) {
    params = new URLSearchParams(params);
    // Ces ecrans utilisent exactement les memes agregats, sans courbes temporelles.
    if (
      params.get("view") === "map" ||
      (params.get("view") === "overview" && params.get("section") === "summary")
    ) {
      params.set("view", "stock");
      params.delete("section");
    }
    const rules = selection.read();
    const file = statSync(
      new URL("./Agents_Terrain_Uniformises.xlsx", import.meta.url),
    );
    const date = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Douala",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const reference = [file,...['Agents_Terrain_Uniformises_Corrige_V2.xlsx','Agents_Hierarchie_Terrain.xlsx'].map(name=>statSync(new URL('./'+name,import.meta.url)))].map(info=>`${info.mtimeMs}:${info.size}`).join('|'),
      current = JSON.stringify([rules.revision, reference, date]);
    if (context !== current) {
      cache.clear();
      contexts.clear();
      queries.clear();
      context = current;
    }
    const key = snapshotKey(params, {
      revision: rules.revision,
      reference,
      date,
    });
    return cache.get(key, () =>
      readSnapshot(new URLSearchParams(params), rules),
    );
  }
  async function readSnapshot(params, rules, { fresh = false } = {}) {
    const c = await pool.connect();
    try {
      await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const data = await queryStock(
        fresh ? c : queries.reader(c, context),
        params,
        rules,
        {
          contextProvider,
        },
      );
      if(['forecast','performance'].includes(params.get('view'))&&data.analysis){
        const targets=await requestStore().objectiveList();
        if(targets.length){
          const end=data.analysis.window.end,start=data.analysis.window.start;
          const earliest=targets.map(t=>t.month).sort()[0]+'-01';
          const planningContext=await objectiveContext(end);
          const catalogue=await objectiveCache.get('planning-catalogue:'+end+':'+rules.revision,()=>queryObjectiveParticipants(c,end,planningContext));
          const sales=earliest<=end?await objectiveCache.get(JSON.stringify(['planning-sales',earliest,end,rules.revision]),()=>queryObjectiveSales(c,{selection:rules,start:earliest,end,context:planningContext})):[];
          data.objectivePlan=buildObjectivePlan({targets,participants:catalogue.participants,sales,start,end,filters:Object.fromEntries(params)});
        }else data.objectivePlan={applicable:true,rows:[],reason:'Aucun objectif réel enregistré par le commercial.'};
      }
      await c.query("COMMIT");
      return data;
    } catch (error) {
      await c.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      c.release();
    }
  }
  async function administration(params) {
    if(params.get('view')==='hierarchy')return {revision:selection.read().revision,rows:hierarchyAudit(await objectiveContext(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Douala',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())))};
    const c = await pool.connect();
    try {
      await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const data = await querySelection(c, params, selection.read(),selection.agents?.()||[]);
      await c.query("COMMIT");
      return data;
    } catch (error) {
      await c.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      c.release();
    }
  }
  async function saveSelection(body) {
    if(['save-agent','restore-agent'].includes(body?.action)){
      const current=await administration(new URLSearchParams({view:'hierarchy'}));
      const profile=validateAgentProfile(body,current.rows);
      const result=selection.saveAgent({...body,profile});
      cache.clear();contexts.clear();queries.clear();objectiveCache.clear();context=undefined;
      return result;
    }
    if (
      !body ||
      !["asset", "product"].includes(body.kind) ||
      !Array.isArray(body.keys) ||
      body.keys.length < 1 ||
      body.keys.length > 5000 ||
      body.keys.some(
        (key) => typeof key !== "string" || !key.trim() || key.length > 200,
      ) ||
      ![true, false, null].includes(body.included) ||
      typeof (body.reason ?? "") !== "string" ||
      (body.reason?.length || 0) > 500
    )
      throw new Error("INVALID_SELECTION");
    if (body.included !== null) {
      const count = await countSelectionKeys(pool, body.kind, body.keys);
      if (count !== new Set(body.keys).size)
        throw new Error("INVALID_UNKNOWN_EQUIPMENT");
    }
    const result = selection.save(body);
    cache.clear();
    queries.clear();
    return result;
  }
  async function exportSales(params) {
    const rules = selection.read();
    if (
      params.has("revision") &&
      Number(params.get("revision")) !== rules.revision
    )
      throw new Error("EXPORT_STALE_SELECTION");
    const c = await pool.connect();
    try {
      await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const data =
        params.get("exportDetails") === "true"
          ? params.get("adminExport") === "true"
            ? await querySelection(c, params, rules,selection.agents?.()||[])
            : await queryStock(c, params, rules, { contextProvider })
          : await querySalesExport(c, params, rules,selection.agents?.()||[]);
      if (data.total > 1048575) throw new Error("EXPORT_TOO_LARGE");
      if (
        params.has("expectedCount") &&
        (!Number.isSafeInteger(Number(params.get("expectedCount"))) ||
          Number(params.get("expectedCount")) < 0)
      )
        throw new Error("INVALID_COUNT");
      if (
        selection.read().revision !== rules.revision ||
        (params.has("expectedCount") &&
          Number(params.get("expectedCount")) !== data.total)
      )
        throw new Error("EXPORT_STALE_SELECTION");
      await c.query("COMMIT");
      return data;
    } catch (error) {
      await c.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      c.release();
    }
  }
  let requests = supplyStore;
  const requestStore = () => (requests ||= openPostgresSupplyStore());
  async function supplyCatalogue(fresh = false) {
    const params = new URLSearchParams({
      role: "dg",
      view: "stock",
      status: "INSTOCK",
      level: "holderId",
      holderKind: "central",
    });
    const rules = selection.read();
    const stock = fresh
      ? await readSnapshot(params, rules, { fresh: true })
      : await snapshot(params);
    const catalogue = {
      ...supplyStock(stock),
      products: await querySupplyProducts(pool, rules),
      selectionRevision: rules.revision,
    };
    if (selection.read().revision !== rules.revision)
      throw new SupplyError(
        "Le périmètre des produits a changé. Actualisez.",
        409,
      );
    return catalogue;
  }
  async function supplyWorkspace() {
    if (requestStore().directList) await syncDirect();
    const catalogue = await supplyCatalogue();
    const forecast = await snapshot(
      new URLSearchParams({
        role: "dg",
        view: "forecast",
        level: "amId",
        days: "90",
      }),
    );
    if (forecast.selection.revision !== catalogue.selectionRevision)
      throw new SupplyError(
        "Les produits retenus ont changé. Actualisez.",
        409,
      );
    Object.assign(
      catalogue,
      supplyEstimates(forecast.analysis, catalogue.areaManagers,forecast.objectivePlan),
    );
    const shipped = (await requestStore().list()).filter((r) =>
      ["SHIPPED", "RECEIVED", "DISPUTED", "RESOLVED"].includes(r.status),
    );
    if (shipped.length) {
      const candidates = await querySupplyKits(
        pool,
        selection.read(),
        [...new Set(shipped.map((r) => r.warehouseId))],
        [...new Set(shipped.flatMap((r) => r.lines.map((l) => l.productId)))],
      );
      await requestStore().reconcileSource(
        candidates,
        shipped.map((r) => r.id),
      );
    }
    return {
      catalogue,
      reservations: await requestStore().reservations(),
      requests: await requestStore().list(),
      inbounds: await requestStore().inbounds(),
      shipments: requestStore().directList
        ? await requestStore().directList()
        : [],
    };
  }
  async function supplyKitOptions(id) {
    const r = (await requestStore().list()).find((r) => r.id === id);
    if (!r) throw new SupplyError("Demande introuvable.", 404);
    const candidates = await querySupplyKits(
      pool,
      selection.read(),
      [r.warehouseId],
      r.lines.map((l) => l.productId),
    );
    const allocated = await requestStore().allocatedSerials();
    return {
      kits: candidates.filter(
        (k) =>
          !allocated.some(
            (a) => a.serialNumber === k.serialNumber && a.requestId !== id,
          ),
      ),
    };
  }
  async function areaManagerWorkspace(
    managerId,
    { kits = false, filters = {} } = {},
  ) {
    for (const key of ["startDate", "endDate"])
      if (
        filters[key] &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(filters[key]) ||
          !Number.isFinite(Date.parse(filters[key])) ||
          new Date(filters[key]).toISOString().slice(0, 10) !== filters[key])
      )
        throw new SupplyError("Période invalide.", 400);
    if (
      filters.startDate &&
      filters.endDate &&
      filters.startDate > filters.endDate
    )
      throw new SupplyError("La fin de période doit suivre le début.", 400);
    const catalogue = await supplyCatalogue();
    if (!managerId)
      return { areaManagers: catalogue.areaManagers, chooseManager: true };
    const manager = catalogue.areaManagers.find((m) => m.id === managerId);
    if (!manager) throw new SupplyError("Area manager inconnu.", 404);
    const end =
      filters.endDate ||
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Douala",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
    const start =
      filters.startDate ||
      new Date(Date.parse(end) - 89 * 86400000).toISOString().slice(0, 10);
    const params = new URLSearchParams({
      role: "dg",
      view: "analytics",
      level: "holderId",
      amId: managerId,
      startDate: start,
      endDate: end,
    });
    for (const key of ["startDate", "endDate", "product", "shopId", "holderId", "dileId"])
      if (filters[key]) params.set(key, filters[key]);
    if (kits) {
      params.set("exportDetails", "true");
      params.set("status", "INSTOCK");
      const result = await snapshot(params);
      return {
        kits: result.rows.filter(
          (r) => r.status === "INSTOCK" && r.areaManagerNumber === managerId,
        ),
      };
    }
    const scoped = await snapshot(params);
    if (scoped.selection.revision !== catalogue.selectionRevision)
      throw new SupplyError("Le périmètre a changé. Actualisez.", 409);
    return {
      manager,
      stockSnapshot: scoped,
      stockFilters: Object.fromEntries(
        [...params].filter(([key]) =>
          [
            "amId",
            "product",
            "shopId",
            "holderId",
            "dileId",
            "startDate",
            "endDate",
          ].includes(key),
        ),
      ),
      areaManagers: catalogue.areaManagers,
      shipments: requestStore().directList
        ? await requestStore().directList({ type: "am", id: managerId })
        : [],
      catalogue: {
        products: catalogue.products,
        diles:(await objectiveCatalogue()).participants.filter(p=>p.kind==='dile'&&p.managerId===managerId).map(p=>({id:p.id,name:p.name})),
        areaManagers: [manager],
        warehouses: [],
        stock: [],
        ...supplyEstimates(scoped.analysis, [manager]),
        shopEstimates: shopSupplyEstimates(
          scoped.analysis,
          scoped.options.shops || [],
        ),
      },
      requests: (await requestStore().list()).filter(
        (r) => r.managerId === managerId,
      ),
      reservations: [],
      inbounds: [],
      metrics: scoped.metrics,
      products: scoped.products,
      holders: scoped.territories.rows,
      analysis: scoped.analysis,
    };
  }
  async function supplyAction(body, role, managerId) {
    const existingRequests = await requestStore().list();
    assertSupplyAction({ list: () => existingRequests }, body, role, managerId);
    if (role === "am") {
      const catalogue = await supplyCatalogue();
      if (!catalogue.areaManagers.some((m) => m.id === managerId))
        throw new SupplyError("Area manager inconnu.", 404);
      if (body.action === "create")
        return requestStore().create(body, catalogue, { proposed: true });
      if (body.action === "update")
        return requestStore().update(body, catalogue);
    }
    if (["transmit", "reject-proposal"].includes(body.action))
      return requestStore().transmit(body);
    if (body.action === "cancel") return requestStore().cancel(body, role);
    if (body.action === "prepare" || body.action === "dispatch") {
      const candidates = (await supplyKitOptions(body.id)).kits;
      return requestStore()[body.action](body, candidates);
    }
    if (body.action === "receive") return requestStore().receive(body);
    if (body.action === "resolve") return requestStore().resolve(body);
    if (
      ["plan-inbound", "arrive-inbound", "cancel-inbound"].includes(body.action)
    )
      return requestStore().inbound(
        body,
        body.action === "plan-inbound" ? await supplyCatalogue() : {},
      );
    return requestStore().review(
      body,
      body.action === "approve" ? await supplyCatalogue(true) : {},
    );
  }
  async function recipientChoices() {
    return { areaManagers: await querySupplyRecipients(pool) };
  }
  async function syncDirect() {
    const shipments = await requestStore().directList();
    if (!shipments.length) return;
    const candidates = await querySupplyKits(
      pool,
      selection.read(),
      [...new Set(shipments.map((s) => s.warehouseId))],
      [...new Set(shipments.flatMap((s) => s.lines.map((l) => l.productId)))],
    );
    await requestStore().directReconcile(
      candidates,
      shipments.map((s) => s.id),
    );
  }
  async function directWorkspace({ sender, scope, admin }) {
    if (sender) {
      await syncDirect();
      const catalogue = await supplyCatalogue();
      return {
        catalogue: {
          ...catalogue,
          recipients: await querySupplyRecipients(pool),
        },
        shipments: await requestStore().directList(),
        requests: (await requestStore().list()).filter(
          (r) => r.status === "APPROVED",
        ),
        reservations: await requestStore().reservations(),
      };
    }
    const recipients = admin ? await querySupplyRecipients(pool) : [];
    if (
      admin &&
      scope.id &&
      !recipients.some((r) => r.id === scope.id && r.type === scope.type)
    )
      throw new SupplyError("Destinataire inconnu.", 400);
    return {
      recipients,
      shipments: scope.id ? await requestStore().directList(scope) : [],
    };
  }
  async function directAction(body, { sender, scope }) {
    if (sender) {
      await syncDirect();
      const catalogue = {
        ...(await supplyCatalogue(true)),
        recipients: await querySupplyRecipients(pool),
      };
      const productIds = Array.isArray(body.lines)
        ? body.lines.map((l) => l.productId)
        : [];
      const candidates = await querySupplyKits(
        pool,
        selection.read(),
        [body.warehouseId],
        productIds,
      );
      return requestStore().directSend(body, catalogue, candidates);
    }
    return requestStore().directReceive(body, scope);
  }
  async function objectiveCatalogue(){
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Douala',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    return objectiveCache.get('catalogue:'+today+':'+selection.read().revision,async()=>queryObjectiveParticipants(null,today,await objectiveContext(today)));
  }
  function objectiveContext(date){return contexts.get('objectives-network:'+date+':'+selection.read().revision,()=>objectiveRead(client=>loadObjectiveContext(client,date,selection.agents?.()||[])));}
  async function objectiveRead(read){
    const client=await pool.connect();
    try{await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');const data=await read(client);await client.query('COMMIT');return data;}
    catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
    finally{client.release();}
  }
  async function salesObjectivesWorkspace(params,managerId=null){
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Douala',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const month=params.get('month')||'';if(month&&!objectiveMonth(month))throw new SupplyError('Choisissez un mois valide.');
    const periodStart=params.get('startDate')||'',periodEnd=params.get('endDate')||today;
    if(periodStart||params.get('endDate')){
      for(const date of [periodStart||periodEnd,periodEnd])if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw new SupplyError('Date invalide.');
      if(periodStart>periodEnd||periodEnd>today)throw new SupplyError('Période invalide.');
    }
    const fullCatalogue=await objectiveCatalogue();
    if(managerId==='')return {chooseManager:true,areaManagers:fullCatalogue.participants.filter(p=>p.kind==='am').map(p=>({id:p.id,name:p.name})),participants:[],zones:[],rows:[],targets:[],history:[]};
    if(managerId&&!fullCatalogue.participants.some(p=>p.kind==='am'&&p.id===managerId))throw new SupplyError('Réseau AM introuvable.',403);
    const catalogue=scopeObjectiveCatalogue(fullCatalogue,managerId);
    const participants=catalogue.participants;
    const allowed=row=>!managerId||participants.some(p=>p.kind===row.kind&&p.id===row.participantId&&p.zone===row.zone);
    if(params.get('view')==='template')return {...catalogue,...await objectivesWorkbook(catalogue.participants)};
    const targets=(await requestStore().objectiveList()).filter(allowed);
    const last=params.get('endDate')?periodEnd.slice(0,7):month||[today.slice(0,7),...targets.map(t=>t.month)].sort().at(-1);
    let start=targets.filter(t=>t.month<=last).map(t=>t.month).sort()[0]||null;
    let sales=[];
    const objectiveSelection=selection.read();
    if(start||managerId){
      const end=params.get('endDate')?periodEnd:last<today.slice(0,7)?monthEnd(last):today;
      const salesStart=managerId&&!month&&!periodStart?null:(start?start+'-01':(periodStart||month+'-01'));
      if(!salesStart||salesStart<=end)sales=await objectiveCache.get(JSON.stringify(['actual',salesStart,end,objectiveSelection.revision]),async()=>{const context=await objectiveContext(end);return objectiveRead(client=>queryObjectiveSales(client,{selection:objectiveSelection,start:salesStart,end,context}));});
    }
    sales=sales.filter(row=>ledgerMonth(row.month)&&allowed(row));
    if(managerId)start=[...targets.map(t=>t.month),...sales.map(s=>s.month),month||today.slice(0,7)].sort()[0];
    const ledgerTargets=[...targets];
    if(managerId){
      const manager=participants.find(p=>p.kind==='am'&&p.id===managerId),grouped=new Map();
      for(const t of targets.filter(t=>t.kind==='dile')){const key=JSON.stringify([t.zone,t.month]);if(!grouped.has(key))grouped.set(key,{zone:t.zone,month:t.month,quantity:0});grouped.get(key).quantity+=t.quantity;}
      for(const t of grouped.values())if(!targets.some(r=>r.kind==='am'&&r.month===t.month&&r.zone===t.zone))ledgerTargets.push({...t,kind:'am',participantId:managerId,participantName:manager.name,derived:true,trackingOnly:true});
    }
    if(managerId&&start)for(const p of participants)if(!targets.some(t=>t.participantId===p.id&&t.kind===p.kind&&t.zone===p.zone))ledgerTargets.push({kind:p.kind,participantId:p.id,participantName:p.name,zone:p.zone,month:start,quantity:0,trackingOnly:true});
    const rows=[];
    if(start)for(let cursor=periodStart?periodStart.slice(0,7):month||start;cursor<=last;cursor=nextMonth(cursor))rows.push(...objectiveLedger(ledgerTargets,sales,cursor,today.slice(0,7)));
    if(periodStart){
      const periodSales=await objectiveCache.get(JSON.stringify(['period-sales',periodStart,periodEnd,objectiveSelection.revision]),async()=>{const context=await objectiveContext(periodEnd);return objectiveRead(client=>queryObjectiveSales(client,{selection:objectiveSelection,start:periodStart,end:periodEnd,context}));});
      const totals=new Map(periodSales.filter(allowed).map(r=>[JSON.stringify([r.kind,r.participantId,r.zone,r.month]),r.quantity]));
      for(const row of rows){row.monthSold=row.sold;row.sold=totals.get(JSON.stringify([row.kind,row.participantId,row.zone,row.month]))||0;}
    }
    const history=managerId?[]:await requestStore().objectiveHistory();
    return {...catalogue,month,today,managerId,period:{start:periodStart,end:periodEnd},rows,targets,history,source:'raw_upowa_schema.crm_contracts',selectionRevision:objectiveSelection.revision};
  }
  async function salesObjectivesAction(body){
    if(body.action==='delete'){const result=await requestStore().objectiveDelete(body);cache.clear();return result;}
    if(body.action==='import'){
      const catalogue=await objectiveCatalogue();
      if(!Array.isArray(body.entries)||!body.entries.length||body.entries.length>1000)throw new SupplyError('Importez entre 1 et 1 000 objectifs.');
      const entries=body.entries.map(entry=>{
        const matches=catalogue.participants.filter(p=>p.id===String(entry.agentId||'').trim());
        if(matches.length!==1||!matches[0].zone)throw new SupplyError('Agent inconnu, ambigu ou sans zone : '+String(entry.agentId||''));
        const p=matches[0];return {participantId:p.id,kind:p.kind,zone:entry.zone||p.zone,arrondissement:entry.arrondissement||p.arrondissement||'',month:entry.month,quantity:entry.quantity,cashTarget:entry.cashTarget,sourceQuantity:entry.sourceQuantity,source:'Import Excel par identifiant agent'};
      });
      const result=await requestStore().objectiveSave({...body,entries,reason:'Import Excel par identifiant agent'},catalogue);cache.clear();return result;
    }
    const result=await requestStore().objectiveSave(body,await objectiveCatalogue());cache.clear();return result;
  }
  let closing;
  return {
    snapshot,
    administration,
    saveSelection,
    exportSales,
    supplyWorkspace,
    supplyAction,
    recipientChoices,
    directWorkspace,
    directAction,
    supplyKitOptions,
    areaManagerWorkspace,
    salesObjectivesWorkspace, salesObjectivesAction,
    health: async () => {
      await pool.query("SELECT 1");
      await requestStore().objectiveList();
    },
    close: () =>
      (closing ||= (async () => {
        cache.clear();
        contexts.clear();
        queries.clear();
        await pool.end();
        await requests?.close();
        selection.close();
      })()),
  };
}
export function registerDatabaseRoutes(server, database) {
  registerProfileAnalyticsRoutes(server,database);
  registerSalesObjectiveRoutes(server,database);
  registerDirectSupplyRoutes(server, database);
  registerSupplyRoutes(server, database);
  server.middlewares.use("/api/sales-export", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (req.method !== "GET") {
      res.statusCode = 405;
      res.end('{"error":"Méthode non autorisée."}');
      return;
    }
    try {
      res.end(
        JSON.stringify(
          await database.exportSales(
            new URL(req.url, "http://localhost").searchParams,
          ),
        ),
      );
    } catch (error) {
      res.statusCode =
        error.message === "EXPORT_STALE_SELECTION"
          ? 409
          : error.message === "EXPORT_TOO_LARGE"
            ? 422
            : error.message.startsWith("INVALID_")
              ? 400
              : 503;
      if (res.statusCode === 503) reportDatabaseFailure("sales_export", error);
      res.end(
        JSON.stringify({
          error:
            res.statusCode === 409
              ? "La sélection ou les ventes ont changé. Actualisez les indicateurs puis relancez le téléchargement."
              : res.statusCode === 422
                ? "Cette sélection dépasse la capacité d’une feuille Excel. Choisissez une période plus courte."
                : res.statusCode === 400
                  ? "Période ou filtre invalide."
                  : "Téléchargement indisponible. Réessayez.",
        }),
      );
    }
  });
  server.middlewares.use("/api/analysis-selection", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    try {
      if (req.method === "GET") {
        res.end(
          JSON.stringify(
            await database.administration(
              new URL(req.url, "http://localhost").searchParams,
            ),
          ),
        );
        return;
      }
      if (req.method !== "POST") {
        res.statusCode = 405;
        res.end('{"error":"Méthode non autorisée"}');
        return;
      }
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) {
        res.statusCode = 403;
        res.end('{"error":"Origine non autorisée"}');
        return;
      }
      if (!req.headers["content-type"]?.includes("application/json"))
        throw new Error("INVALID_CONTENT_TYPE");
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 1000000) throw new Error("INVALID_SIZE");
      }
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        throw new Error("INVALID_BODY");
      }
      if(['save-agent','restore-agent'].includes(body?.action))body.actor=req.auth?.user?.name||'Administrateur';
      res.end(JSON.stringify(await database.saveSelection(body)));
    } catch (error) {
      if(error.message==='INVALID_STALE_HIERARCHY'){
        res.statusCode=409;res.end(JSON.stringify({error:'Le référentiel a changé. Rechargez la page avant d’enregistrer.'}));return;
      }
      if(error.message.startsWith('INVALID_AGENT')){
        res.statusCode=400;res.end(JSON.stringify({error:'Vérifiez le nom, le rôle et les responsables : ils doivent exister et ne pas créer de boucle hiérarchique.'}));return;
      }
      res.statusCode = error.message.startsWith("INVALID_") ? 400 : 503;
      res.end(
        JSON.stringify({
          error:
            res.statusCode === 400
              ? "Sélection ou filtre invalide."
              : "Enregistrement ou lecture indisponible.",
        }),
      );
    }
  });
  server.middlewares.use("/api/local-stock", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (req.method !== "GET") {
      res.statusCode = 405;
      res.end('{"error":"Méthode non autorisée"}');
      return;
    }
    try {
      res.end(
        JSON.stringify(
          await database.snapshot(
            new URL(req.url, "http://localhost").searchParams,
          ),
        ),
      );
    } catch (error) {
      res.statusCode = error.message.startsWith("INVALID_") ? 400 : 503;
      const failure =
        res.statusCode === 503
          ? reportDatabaseFailure("snapshot", error)
          : null;
      res.end(
        JSON.stringify({
          error:
            res.statusCode === 400
              ? "Filtre ou page invalide."
              : "Connexion à PostgreSQL distant indisponible.",
          ...(failure ? { code: failure.code } : {}),
        }),
      );
    }
  });
}
export function localDatabasePlugin() {
  let database;
  const auth = createAuthService();
  function configure(server) {
    database ||= createLocalDatabase();
    server.middlewares.use(async (req, res, next) => {
      req.userManagerChoices = () =>
        database.recipientChoices
          ? database.recipientChoices()
          : database.areaManagerWorkspace();
      if (!(await auth.handle(req, res))) next();
    });
    registerDatabaseRoutes(server, database);
    server.httpServer?.once("close", async () => {
      await database.close();
      await auth.close();
    });
  }
  return {
    name: "ukit-local-database",
    configureServer: configure,
    configurePreviewServer: configure,
    closeBundle: async () => {
      await database?.close();
      await auth.close();
    },
  };
}
