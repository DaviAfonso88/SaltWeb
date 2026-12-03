import { eq } from "drizzle-orm";
import { z } from "zod";

import { authorizeRoute } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { expenseReceipts } from "@/lib/db/schema";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeRoute("gastos.ver");
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return new Response(null, { status: 404 });

  const [receipt] = await getDb().select().from(expenseReceipts).where(eq(expenseReceipts.expenseId, id)).limit(1);
  if (!receipt) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(receipt.data), {
    headers: {
      "Content-Type": receipt.mime,
      // O nome pode ter acento: vai codificado.
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(receipt.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
