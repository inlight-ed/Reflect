import { getGetPartnerReportQueryKey, useGetPartnerReport, type PartnerReport } from '@workspace/api-client-react';
import { isPartnerReport } from './sales-report';
import { DEMO_REPORT_KEY, useSession } from './session';

const BRAND_DEMO = { demo: 'BRAND' } as const;

/** The file uploaded in the demo: it stays in this tab. */
export function readDemoReport(): PartnerReport | null {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(DEMO_REPORT_KEY) ?? 'null') as unknown;
    return isPartnerReport(saved) ? saved : null;
  } catch {
    return null;
  }
}

/** The brand demo's example report, the same rows its campaign effect is measured by. */
export const useDemoPartnerReport = (enabled = true) => useGetPartnerReport(BRAND_DEMO, { query: { queryKey: getGetPartnerReportQueryKey(BRAND_DEMO), enabled } });

/** What to ask the API for: the brand demo names itself, a workspace needs nothing. */
export function useDemoParams(): typeof BRAND_DEMO | undefined {
  const { demo, demoKind } = useSession();
  return demo && demoKind === 'brand' ? BRAND_DEMO : undefined;
}
