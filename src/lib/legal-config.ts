// ============================================================
// GrindHub — Centralized Legal Controller Configuration
// Reads public operator identity env vars without inventing data.
// ============================================================

export interface LegalControllerConfig {
  controllerName: string;
  controllerAddress: string;
  controllerTaxId: string;
  controllerPec: string;
  privacyEmail: string;
  hostingRegionLabelEn: string;
  hostingRegionLabelIt: string;
}

function cleanEnv(value: string | undefined): string {
  return (value || '').trim();
}

export const LEGAL_CONFIG: LegalControllerConfig = {
  controllerName: cleanEnv(process.env.NEXT_PUBLIC_LEGAL_CONTROLLER_NAME),
  controllerAddress: cleanEnv(process.env.NEXT_PUBLIC_LEGAL_CONTROLLER_ADDRESS),
  controllerTaxId: cleanEnv(process.env.NEXT_PUBLIC_LEGAL_CONTROLLER_TAX_ID),
  controllerPec: cleanEnv(process.env.NEXT_PUBLIC_LEGAL_CONTROLLER_PEC),
  privacyEmail: cleanEnv(process.env.NEXT_PUBLIC_LEGAL_EMAIL) || 'privacy@grindhub.app',
  hostingRegionLabelEn: 'EU (AWS eu-west-1 Ireland & Vercel fra1 Frankfurt)',
  hostingRegionLabelIt: 'UE (AWS eu-west-1 Irlanda & Vercel fra1 Francoforte)',
};

export function hasConfiguredControllerIdentity(config: LegalControllerConfig = LEGAL_CONFIG): boolean {
  return Boolean(config.controllerName && config.controllerAddress);
}
