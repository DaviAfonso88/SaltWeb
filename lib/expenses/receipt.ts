import { sniffImage } from "@/lib/events/images";

import { MAX_RECEIPT_BYTES } from "./options";

export type Receipt = { fileName: string; mime: string; size: number; data: Buffer };

const isPdf = (bytes: Uint8Array) => String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";

/** Foto ou PDF, conferido pelos bytes iniciais (o tipo e o nome que o navegador declara não valem). */
export async function readReceipt(file: File): Promise<{ ok: true; receipt: Receipt } | { ok: false; error: string }> {
  if (file.size > MAX_RECEIPT_BYTES) return { ok: false, error: "O comprovante deve ter no máximo 4 MB." };
  const data = Buffer.from(await file.arrayBuffer());
  const mime = sniffImage(data) ?? (isPdf(data) ? "application/pdf" : null);
  if (!mime) return { ok: false, error: "Use uma foto (JPG, PNG ou WebP) ou um PDF." };
  const extension = mime === "application/pdf" ? "pdf" : mime.split("/")[1].replace("jpeg", "jpg");
  const base = file.name.replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 60);
  return { ok: true, receipt: { fileName: `${base || "comprovante"}.${extension}`, mime, size: data.length, data } };
}
