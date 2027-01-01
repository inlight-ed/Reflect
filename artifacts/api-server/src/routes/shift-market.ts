import { Router, type IRouter, type Request, type Response } from "express";
import {
  AddBrandCardBody,
  AskAssistantBody,
  GetBrandCardsResponse,
  GetBrandSignalsResponse,
  ImportBrandPricesBody,
  RemoveBrandCardParams,
  GetCardAnalysisQueryParams,
  GetCompetitorsQueryParams,
  GetCompetitorsResponse,
  ReplacePartnerReportBody,
} from "@workspace/api-zod";
import {
  getAdvertising,
  getAttention,
  getContent,
  getDashboard,
  getDemoCardAnalysis,
  getBrandDemoMedia,
  getExternalMedia,
  getIntegrations,
  getProducts,
  parseCampaign,
  testKaspiConnection,
} from "../lib/shift-market";
import { CampaignValidationError } from "../lib/campaign-store";
import { userCardAnalysis } from "../lib/cards";
import { callMcpTool } from "../lib/integrations/mcp";
import { connectionViews } from "../lib/integrations/service";
import { getIntegration } from "../lib/integrations/store";
import { getCompetitorAnalysis, mcpRedstatConnector } from "../lib/redstat";
import { askAssistant } from "../lib/assistant";
import { createUserCampaign, parseCompare, parsePeriod, userAdvertising, userAttention, userDashboard, userExternalMedia, userProducts } from "../lib/workspace";
import { rateLimit } from "../middlewares/rate-limit";
import { getDemoCompetitors } from "../lib/demo-competitors";
import { BrandCardError, addBrandCard, brandSignals, demoBrandCards, demoBrandSignals, importBrandPrices, listBrandCards, removeBrandCard } from "../lib/brand";
import { demoPartnerReport } from "../lib/demo-partner-report";
import { PartnerReportError, clearPartnerReport, getPartnerReport, replacePartnerReport } from "../lib/partner-report";
import { requireWorkspace } from "../lib/workspaces";

const router: IRouter = Router();

const writeLimit = rateLimit({ name: "write", windowMs: 60 * 60_000, max: 60 });
const askLimit = rateLimit({ name: "ask", windowMs: 60_000, max: 10, shared: true });
// Caps model spend: at most 150 questions a day from one address.
const askDailyLimit = rateLimit({ name: "ask-day", windowMs: 24 * 60 * 60_000, max: 150, shared: true });
const marketLimit = rateLimit({ name: "market", windowMs: 60_000, max: 20 });

router.get("/shift-market/dashboard", async (req, res) => {
  res.json(req.workspace ? await userDashboard(req.workspace.id, parsePeriod(req.query.period), parseCompare(req.query.compare)) : getDashboard());
});

router.get("/shift-market/advertising", async (req, res) => {
  res.json(req.workspace ? await userAdvertising(req.workspace.id, parsePeriod(req.query.period), parseCompare(req.query.compare)) : getAdvertising());
});

router.get("/shift-market/attention", async (req, res) => {
  res.json(req.workspace ? await userAttention(req.workspace.id, parsePeriod(req.query.period), parseCompare(req.query.compare)) : getAttention());
});

router.get("/shift-market/products", async (req, res) => {
  res.json(req.workspace ? await userProducts(req.workspace.id, parsePeriod(req.query.period), parseCompare(req.query.compare)) : getProducts());
});

/** A guest looking at the brand demo; a signed-in person always gets their workspace. */
const isBrandDemo = (req: Request) => !req.user && !req.workspace && req.query.demo === "BRAND";

router.get("/shift-market/external-media", async (req, res) => {
  res.json(req.workspace ? await userExternalMedia(req.workspace.id, req.workspace.kind === "BRAND") : isBrandDemo(req) ? getBrandDemoMedia() : await getExternalMedia());
});

router.post("/shift-market/external-media/campaigns", writeLimit, async (req, res) => {
  if (!req.workspace) {
    res.status(401).json({ error: "UNAUTHORIZED" });
    return;
  }
  if (req.workspace.role === "VIEWER") {
    res.status(403).json({ error: "READ_ONLY" });
    return;
  }
  try {
    res.status(201).json(await createUserCampaign(req.workspace.id, parseCampaign(req.body)));
  } catch (error) {
    if (error instanceof CampaignValidationError || (error instanceof Error && (error.name === "ZodError" || error.message === "LIMIT"))) {
      res.status(400).json({ error: "INVALID_CAMPAIGN" });
      return;
    }
    throw error;
  }
});

router.get("/shift-market/competitors", marketLimit, async (req, res): Promise<void> => {
  const querySku = req.query.kaspiSku;
  if (typeof querySku !== "string") {
    res.status(400).json({ error: "INVALID_KASPI_SKU" });
    return;
  }
  const parsed = GetCompetitorsQueryParams.safeParse({ kaspiSku: querySku.trim() });
  if (!parsed.success) {
    res.status(400).json({ error: "INVALID_KASPI_SKU" });
    return;
  }
  if (req.workspace) {
    const redstat = await getIntegration(req.workspace.id, "REDSTAT_MCP");
    if (redstat?.url) {
      const connector = mcpRedstatConnector((tool, args) => callMcpTool(redstat.url!, redstat.secret, tool, args), redstat.url);
      res.json(GetCompetitorsResponse.parse(await getCompetitorAnalysis(parsed.data.kaspiSku, connector)));
      return;
    }
    const data = await getCompetitorAnalysis(parsed.data.kaspiSku);
    res.json(GetCompetitorsResponse.parse({ ...data, detail: "connector.redstat.connect_in_settings" }));
    return;
  }
  // Demo without sign-in: one card with several sellers, marked as demo; any other code goes to the connector as before.
  res.json(GetCompetitorsResponse.parse(getDemoCompetitors(parsed.data.kaspiSku) ?? await getCompetitorAnalysis(parsed.data.kaspiSku)));
});

/** RedStat for this workspace, or null when it is not connected. */
async function workspaceRedstat(workspaceId: string) {
  const redstat = await getIntegration(workspaceId, "REDSTAT_MCP");
  return redstat?.url ? mcpRedstatConnector((tool, args) => callMcpTool(redstat.url!, redstat.secret, tool, args), redstat.url) : null;
}

/** Brand cards and the partners' report change only in a BRAND workspace, and never by a viewer. */
function brandWriter(req: Request, res: Response) {
  if (!req.workspace) {
    res.status(401).json({ error: "UNAUTHORIZED" });
    return false;
  }
  if (req.workspace.kind !== "BRAND" || req.workspace.role === "VIEWER") {
    res.status(403).json({ error: req.workspace.role === "VIEWER" ? "READ_ONLY" : "NOT_BRAND" });
    return false;
  }
  return true;
}

router.get("/shift-market/brand-cards", async (req, res) => {
  // The brand demo shows its one example card; a store or an agency has none.
  res.json(GetBrandCardsResponse.parse(!req.workspace ? demoBrandCards() : req.workspace.kind === "BRAND" ? await listBrandCards(req.workspace.id) : []));
});

router.post("/shift-market/brand-cards", writeLimit, async (req, res): Promise<void> => {
  if (!brandWriter(req, res)) return;
  const parsed = AddBrandCardBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "INVALID_KASPI_SKU" });
    return;
  }
  try {
    const { kaspiSku, name, rrp, clearRrp } = parsed.data;
    res.json(await addBrandCard(req.workspace!.id, kaspiSku, { ...(name !== undefined ? { name } : {}), ...(clearRrp ? { rrp: null } : rrp !== undefined ? { rrp } : {}) }));
  } catch (error) {
    if (error instanceof BrandCardError) {
      res.status(400).json({ error: error.code });
      return;
    }
    throw error;
  }
});

router.post("/shift-market/brand-cards/import", writeLimit, async (req, res): Promise<void> => {
  if (!brandWriter(req, res)) return;
  const parsed = ImportBrandPricesBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "INVALID_PRICE_LIST" });
    return;
  }
  try {
    res.json(await importBrandPrices(req.workspace!.id, parsed.data.rows));
  } catch (error) {
    if (error instanceof BrandCardError) {
      res.status(400).json({ error: error.code });
      return;
    }
    throw error;
  }
});

router.delete("/shift-market/brand-cards/:kaspiSku", writeLimit, async (req, res): Promise<void> => {
  if (!brandWriter(req, res)) return;
  const parsed = RemoveBrandCardParams.safeParse(req.params);
  if (parsed.success) await removeBrandCard(req.workspace!.id, parsed.data.kaspiSku);
  res.status(204).end();
});

router.get("/shift-market/brand-signals", marketLimit, async (req, res) => {
  if (!req.workspace) {
    res.json(GetBrandSignalsResponse.parse(demoBrandSignals()));
    return;
  }
  if (req.workspace.kind !== "BRAND") {
    res.json(GetBrandSignalsResponse.parse({ mode: "USER", connected: false, cards: [], unchecked: 0 }));
    return;
  }
  res.json(GetBrandSignalsResponse.parse(await brandSignals(req.workspace.id, await workspaceRedstat(req.workspace.id))));
});

router.get("/shift-market/partner-report", (req, res, next) => {
  if (isBrandDemo(req)) {
    res.json({ report: demoPartnerReport() });
    return;
  }
  requireWorkspace(req, res, next);
}, async (req, res) => {
  res.json({ report: await getPartnerReport(req.workspace!.id) });
});

router.put("/shift-market/partner-report", writeLimit, async (req, res): Promise<void> => {
  if (!brandWriter(req, res)) return;
  const parsed = ReplacePartnerReportBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "INVALID_REPORT" });
    return;
  }
  try {
    res.json(await replacePartnerReport(req.workspace!.id, parsed.data));
  } catch (error) {
    if (error instanceof PartnerReportError) {
      res.status(400).json({ error: "INVALID_REPORT" });
      return;
    }
    throw error;
  }
});

router.delete("/shift-market/partner-report", writeLimit, async (req, res): Promise<void> => {
  if (!brandWriter(req, res)) return;
  await clearPartnerReport(req.workspace!.id);
  res.status(204).end();
});

router.get("/shift-market/content", (_req, res) => {
  res.json(getContent());
});

router.get("/content/analysis", marketLimit, async (req, res) => {
  const parsed = GetCardAnalysisQueryParams.safeParse(req.query);
  const sku = parsed.success ? parsed.data.sku : undefined;
  res.json(req.workspace ? await userCardAnalysis(req.workspace.id, sku) : getDemoCardAnalysis());
});

router.post("/shift-market/ask", askLimit, askDailyLimit, async (req, res): Promise<void> => {
  const parsed = AskAssistantBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "INVALID_QUESTION" });
    return;
  }
  res.json(await askAssistant(parsed.data.question.trim(), parsed.data.locale, req.workspace?.id));
});

router.get("/shift-market/integrations", async (req, res) => {
  const base = getIntegrations();
  res.json(req.workspace ? { ...base, connections: await connectionViews(req.workspace.id) } : base);
});

router.post("/shift-market/integrations/kaspi/test", writeLimit, (req, res) => {
  try {
    res.json(testKaspiConnection(req.body));
  } catch {
    res.status(400).json({ error: "INVALID_CONNECTOR_INPUT" });
  }
});

export default router;
