import { or, sql, type AnyColumn, type SQL } from "drizzle-orm";

import { normalizeKey, onlyDigits } from "@/lib/text";

const ACCENTED = "áàâãäéèêëíìîïóòôõöúùûüçñ";
const PLAIN = "aaaaaeeeeiiiiooooouuuucn";

const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

/**
 * Condição de busca: o texto aparece em alguma coluna de texto (sem diferenciar acento nem maiúscula) ou, se o que
 * foi digitado parece um telefone, os dígitos aparecem em alguma coluna de telefone, com ou sem máscara.
 */
export function searchWhere(query: string, textColumns: AnyColumn[], phoneColumns: AnyColumn[] = []): SQL {
  const pattern = `%${escapeLike(normalizeKey(query))}%`;
  const parts: SQL[] = textColumns.map((c) => sql`translate(lower(${c}), ${ACCENTED}, ${PLAIN}) like ${pattern}`);
  const digits = onlyDigits(query);
  if (digits.length >= 3 && /^[\d\s()+.-]+$/.test(query)) {
    for (const c of phoneColumns) parts.push(sql`regexp_replace(coalesce(${c}, ''), '[^0-9]', '', 'g') like ${`%${digits}%`}`);
  }
  return or(...parts) as SQL;
}
