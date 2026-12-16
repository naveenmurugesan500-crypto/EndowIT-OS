import { revalidatePath } from "next/cache";

export const ASSET_DOCS_BUCKET = "asset-documents";
export const MAX_ASSET_DOC_BYTES = 10 * 1024 * 1024;
export const ALLOWED_ASSET_DOC_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

/** Sanitize an asset document filename before storing under `<assetId>/...`. */
export function sanitizeAssetDocFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? "document";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_");
  return cleaned.slice(0, 80) || "document";
}

/** Revalidate all Asset & Equipment routes and Finance integration dashboards. */
export function revalidateAssetPaths(assetId?: string) {
  revalidatePath("/assets");
  revalidatePath("/assets/register");
  if (assetId) {
    revalidatePath(`/assets/${assetId}`);
  }
  revalidatePath("/assets/assignments");
  revalidatePath("/assets/transfers");
  revalidatePath("/assets/maintenance");
  revalidatePath("/assets/warranty");
  revalidatePath("/assets/reports");
  revalidatePath("/assets/settings");
  revalidatePath("/finance");
  revalidatePath("/finance/journals");
  revalidatePath("/finance/ledger");
  revalidatePath("/finance/banking");
  revalidatePath("/finance/reports");
  revalidatePath("/dashboard");
}
