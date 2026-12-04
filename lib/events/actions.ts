"use server";

import { and, count, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, fromZodError, ok, type ActionResult } from "@/lib/action-result";
import { logAudit } from "@/lib/audit";
import { authorizeAction } from "@/lib/auth/guard";
import { expireTag, TAGS } from "@/lib/cache-tags";
import { getDb } from "@/lib/db";
import { eventExpenses, events, participants, registrations } from "@/lib/db/schema";
import { fromSaoPauloInput } from "@/lib/format";
import { getFestaAvailability } from "@/lib/forms/availability";
import { festaConfigSchema, MAX_UNITS } from "@/lib/forms/festa";
import { getFormModel } from "@/lib/forms/registry";
import { slugify } from "@/lib/text";

import { deleteImage, storeImage, validateImage } from "./images";
import { extractMapUrl } from "./map";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

/** Só http(s): evita `javascript:` e similares em links exibidos publicamente. */
const urlWithin = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "O link é longo demais.")
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || /^https?:\/\//i.test(v), "Use um link que comece com http:// ou https://.");

const optionalUrl = urlWithin(500);

/** Links de incorporar mapa são longos e costumam ser colados com o `<iframe>` em volta. */
const optionalMapUrl = z.preprocess((v) => (typeof v === "string" ? extractMapUrl(v) : v), urlWithin(2000));

const field = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
};

const eventSchema = z.object({
  title: z.string().trim().min(3, "Informe o título.").max(120),
  slug: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => (v ? slugify(v) : "")),
  summary: optionalText(300),
  description: optionalText(5000),
  startsAt: z.string().min(1, "Informe a data e a hora de início."),
  endsAt: z.string().optional(),
  locationName: optionalText(120),
  locationAddress: optionalText(250),
  locationMapUrl: optionalMapUrl,
  imageAlt: optionalText(200),
  category: optionalText(40),
  externalUrl: optionalUrl,
  externalLabel: optionalText(40),
  formModel: z.string().optional(),
  registrationClosesAt: z.string().optional(),
});

function toPublicationError(error: unknown): ActionResult {
  const code = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
  if (code === "23505") {
    return fail("Já existe um evento com este endereço (slug).", { fieldErrors: { slug: ["Endereço já usado."] } });
  }
  throw error;
}

export async function saveEvent(
  _prev: ActionResult<{ id: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  const auth = await authorizeAction("eventos.gerenciar");
  if (!auth.ok) return auth.result;

  const parsed = eventSchema.safeParse({
    title: field(formData, "title"),
    slug: field(formData, "slug"),
    summary: field(formData, "summary"),
    description: field(formData, "description"),
    startsAt: field(formData, "startsAt"),
    endsAt: field(formData, "endsAt"),
    locationName: field(formData, "locationName"),
    locationAddress: field(formData, "locationAddress"),
    locationMapUrl: field(formData, "locationMapUrl"),
    imageAlt: field(formData, "imageAlt"),
    category: field(formData, "category"),
    externalUrl: field(formData, "externalUrl"),
    externalLabel: field(formData, "externalLabel"),
    formModel: field(formData, "formModel"),
    registrationClosesAt: field(formData, "registrationClosesAt"),
  });
  if (!parsed.success) return fromZodError(parsed.error);
  const data = parsed.data;

  const id = field(formData, "id") || null;
  const version = Number(field(formData, "version") ?? 0);
  const featured = formData.get("featured") === "on";
  const registrationOpen = formData.get("registrationOpen") === "on";
  const removeImage = formData.get("removeImage") === "on";

  const startsAt = fromSaoPauloInput(data.startsAt);
  if (!startsAt) return fail("Data de início inválida.", { fieldErrors: { startsAt: ["Data inválida."] } });
  const endsAt = data.endsAt ? fromSaoPauloInput(data.endsAt) : null;
  if (data.endsAt && !endsAt) return fail("Data de término inválida.", { fieldErrors: { endsAt: ["Data inválida."] } });
  if (endsAt && endsAt < startsAt) {
    return fail("O término deve ser depois do início.", { fieldErrors: { endsAt: ["Deve ser depois do início."] } });
  }
  const closesAt = data.registrationClosesAt ? fromSaoPauloInput(data.registrationClosesAt) : null;
  if (data.registrationClosesAt && !closesAt) {
    return fail("Data de encerramento inválida.", { fieldErrors: { registrationClosesAt: ["Data inválida."] } });
  }

  // Modelo + parâmetros.
  const model = data.formModel ? getFormModel(data.formModel) : null;
  if (data.formModel && !model) return fail("Modelo de formulário desconhecido.", { fieldErrors: { formModel: ["Modelo inválido."] } });
  let formConfig: Record<string, unknown> = {};
  if (model) {
    let raw: unknown = {};
    try {
      raw = JSON.parse(field(formData, "formConfig") || "{}");
    } catch {
      return fail("Parâmetros do formulário inválidos.", { fieldErrors: { formConfig: ["Parâmetros inválidos."] } });
    }
    const config = model.parseConfig(raw);
    if (!config.success) {
      return fail(config.error.issues[0]?.message ?? "Parâmetros inválidos.", {
        fieldErrors: { formConfig: config.error.issues.map((i) => i.message) },
      });
    }
    formConfig = config.data;
  }
  if (registrationOpen && !model) {
    return fail("Escolha um modelo de formulário antes de abrir as inscrições.", {
      fieldErrors: { formModel: ["Escolha um modelo."] },
    });
  }

  // Imagem nova (validada fora da transação).
  const upload = formData.get("image");
  let newImage: Awaited<ReturnType<typeof validateImage>> | null = null;
  if (upload instanceof File && upload.size > 0) {
    newImage = await validateImage(upload);
    if (!newImage.ok) return fail(newImage.error, { fieldErrors: { image: [newImage.error] } });
  }

  const slug = data.slug || slugify(data.title);
  if (!slug) return fail("Não foi possível gerar o endereço do evento.", { fieldErrors: { slug: ["Informe um endereço."] } });

  const db = getDb();
  try {
    const result = await db.transaction(async (tx): Promise<ActionResult<{ id: string }>> => {
      const [current] = id ? await tx.select().from(events).where(eq(events.id, id)).limit(1) : [];
      if (id && !current) return fail("Evento não encontrado.");
      if (current && current.version !== version) {
        return fail("Este evento foi alterado por outra pessoa. Recarregue a página e refaça a edição.", { conflict: true });
      }

      if (current && (current.formModel ?? null) !== (model?.id ?? null)) {
        const [{ total }] = await tx.select({ total: count() }).from(registrations).where(eq(registrations.eventId, current.id));
        if (total > 0) return fail("O modelo não pode mudar depois da primeira inscrição.", { fieldErrors: { formModel: ["Modelo bloqueado."] } });
      }

      let imageId = current?.imageId ?? null;
      const oldImageId = imageId;
      if (newImage?.ok) imageId = await storeImage(tx, newImage.image);
      else if (removeImage) imageId = null;
      if (imageId && !data.imageAlt) {
        return fail("Descreva a imagem (texto alternativo).", { fieldErrors: { imageAlt: ["Obrigatório quando há imagem."] } });
      }

      if (featured) {
        await tx.update(events).set({ featured: false }).where(current ? and(eq(events.featured, true), ne(events.id, current.id)) : eq(events.featured, true));
      }

      const values = {
        slug,
        title: data.title,
        summary: data.summary,
        description: data.description,
        startsAt,
        endsAt,
        locationName: data.locationName,
        locationAddress: data.locationAddress,
        locationMapUrl: data.locationMapUrl,
        imageId,
        imageAlt: imageId ? data.imageAlt : null,
        category: data.category,
        featured,
        externalUrl: data.externalUrl,
        externalLabel: data.externalLabel,
        formModel: model?.id ?? null,
        formConfig,
        registrationOpen,
        registrationClosesAt: closesAt,
      };

      let savedId: string;
      if (current) {
        const [row] = await tx
          .update(events)
          .set({ ...values, version: current.version + 1, updatedAt: new Date() })
          .where(and(eq(events.id, current.id), eq(events.version, current.version)))
          .returning({ id: events.id });
        if (!row) return fail("Este evento foi alterado por outra pessoa. Recarregue a página.", { conflict: true });
        savedId = row.id;
      } else {
        const [row] = await tx
          .insert(events)
          .values({ ...values, createdBy: auth.user.id })
          .returning({ id: events.id });
        savedId = row.id;
      }

      if (oldImageId && oldImageId !== imageId) await deleteImage(tx, oldImageId);
      return ok({ id: savedId }, id ? "Evento salvo." : "Evento criado.");
    });

    if (result.ok && result.data) {
      await logAudit({
        actor: auth.user,
        action: id ? "event.update" : "event.create",
        entityType: "event",
        entityId: result.data.id,
        summary: `${id ? "Evento atualizado" : "Evento criado"}: ${data.title}`,
        metadata: { formModel: model?.id ?? null, registrationOpen },
      });
      expireTag(TAGS.eventos);
      revalidatePath("/painel/eventos");
      revalidatePath("/eventos");
      revalidatePath("/");
    }
    return result;
  } catch (error) {
    return toPublicationError(error) as ActionResult<{ id: string }>;
  }
}

export async function setEventPublication(
  eventId: string,
  publication: "draft" | "published" | "archived",
): Promise<ActionResult> {
  const auth = await authorizeAction("eventos.gerenciar");
  if (!auth.ok) return auth.result;
  if (!z.enum(["draft", "published", "archived"]).safeParse(publication).success) return fail("Situação inválida.");

  const db = getDb();
  const [event] = await db.select({ title: events.title, featured: events.featured }).from(events).where(eq(events.id, eventId)).limit(1);
  if (!event) return fail("Evento não encontrado.");

  // Destaque e inscrições abertas não são zerados ao arquivar/despublicar: o site e a API de inscrição só
  // enxergam eventos publicados, e ao publicar de novo o evento volta como estava.
  await db.transaction(async (tx) => {
    // Só um evento fica em destaque por vez: ao republicar um destacado, ele assume o destaque.
    if (publication === "published" && event.featured) {
      await tx.update(events).set({ featured: false }).where(and(eq(events.featured, true), ne(events.id, eventId)));
    }
    await tx.update(events).set({ publication, updatedAt: new Date() }).where(eq(events.id, eventId));
  });

  await logAudit({
    actor: auth.user,
    action: "event.publication",
    entityType: "event",
    entityId: eventId,
    summary: `Evento "${event.title}" → ${publication}`,
  });
  expireTag(TAGS.eventos);
  revalidatePath("/painel/eventos");
  revalidatePath("/eventos");
  revalidatePath("/");
  return ok(undefined, publication === "published" ? "Evento publicado." : publication === "archived" ? "Evento arquivado." : "Evento voltou a rascunho.");
}

export async function setRegistrationOpen(eventId: string, open: boolean): Promise<ActionResult> {
  const auth = await authorizeAction("eventos.gerenciar");
  if (!auth.ok) return auth.result;

  const db = getDb();
  const [event] = await db
    .select({ title: events.title, slug: events.slug, formModel: events.formModel, registrationClosesAt: events.registrationClosesAt })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) return fail("Evento não encontrado.");
  if (open && !event.formModel) return fail("Escolha um modelo de formulário antes de abrir as inscrições.");
  if (open && event.registrationClosesAt && event.registrationClosesAt <= new Date()) {
    return fail("O prazo de encerramento automático já passou. Mude a data em Configurar para abrir de novo.");
  }

  // A versão sobe para uma edição do evento aberta em outra aba não desfazer esta mudança.
  await db
    .update(events)
    .set({ registrationOpen: open, version: sql`${events.version} + 1`, updatedAt: new Date() })
    .where(eq(events.id, eventId));
  await logAudit({
    actor: auth.user,
    action: open ? "event.registration_open" : "event.registration_close",
    entityType: "event",
    entityId: eventId,
    summary: `Inscrições ${open ? "abertas" : "encerradas"}: ${event.title}`,
  });
  expireTag(TAGS.eventos);
  revalidatePath("/painel", "layout");
  revalidatePath(`/eventos/${event.slug}`);
  return ok(undefined, open ? "Inscrições abertas." : "Inscrições encerradas.");
}

const restockSchema = z.object({
  eventId: z.string().uuid(),
  item: z.string().min(1).max(60),
  operacao: z.enum(["acrescentar", "retirar"]),
  unidades: z
    .number({ message: "Informe quantas unidades." })
    .int("Use um número inteiro.")
    .min(1, "Informe ao menos 1 unidade.")
    .max(MAX_UNITS, `No máximo ${MAX_UNITS} por vez.`),
});

/**
 * Acrescenta ou retira unidades de um item da Confraternização. O que resta continua sendo calculado
 * das inscrições, então a baixa automática segue valendo para as próximas. Só dá para retirar o que
 * ninguém escolheu.
 */
export async function restockFestaItem(input: z.input<typeof restockSchema>): Promise<ActionResult> {
  const auth = await authorizeAction("eventos.gerenciar");
  if (!auth.ok) return auth.result;

  const parsed = restockSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  const { eventId, item, operacao, unidades } = parsed.data;
  const removing = operacao === "retirar";

  const db = getDb();
  const result = await db.transaction(async (tx): Promise<ActionResult<{ title: string; slug: string; from: number; to: number }>> => {
    // Mesma trava das inscrições: o estoque não muda no meio de uma conferência de vagas.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${eventId}))`);
    const [event] = await tx.select().from(events).where(eq(events.id, eventId)).limit(1).for("update");
    if (!event || event.formModel !== "festa") return fail("Evento de confraternização não encontrado.");
    const config = festaConfigSchema.safeParse(event.formConfig);
    if (!config.success) return fail("O formulário do evento está inválido. Abra o evento e salve novamente.");
    const current = config.data.itens.find((i) => i.nome === item);
    if (!current) return fail("Este item não está mais no formulário do evento. Recarregue a página.");

    if (removing) {
      // Conferido dentro da trava: uma inscrição que acabou de entrar já conta.
      const availability = await getFestaAvailability(eventId, event.formConfig, tx);
      const free = availability.itens.find((i) => i.nome === item)?.restante ?? 0;
      if (unidades > free) {
        const message = free
          ? `Só dá para retirar até ${free}: o restante já foi escolhido.`
          : "Não há unidades livres para retirar: todas já foram escolhidas.";
        return fail(message, { fieldErrors: { unidades: [message] } });
      }
    }

    const to = current.quantidade + (removing ? -unidades : unidades);
    const itens = config.data.itens.map((i) => (i.nome === item ? { ...i, quantidade: to } : i));
    // A versão sobe para uma edição do evento aberta em outra aba não desfazer a mudança.
    await tx
      .update(events)
      .set({ formConfig: { ...event.formConfig, itens }, version: event.version + 1, updatedAt: new Date() })
      .where(eq(events.id, eventId));
    return ok({ title: event.title, slug: event.slug, from: current.quantidade, to });
  });
  if (!result.ok) return result;

  const { title, slug, from, to } = result.data!;
  await logAudit({
    actor: auth.user,
    action: removing ? "event.stock_reduce" : "event.restock",
    entityType: "event",
    entityId: eventId,
    summary: `Estoque ${removing ? "reduzido" : "reabastecido"} em "${title}": ${item} de ${from} para ${to}`,
    metadata: { item, [removing ? "removed" : "added"]: unidades, from, to },
  });
  expireTag(TAGS.eventos);
  revalidatePath("/painel");
  revalidatePath("/painel/estoque");
  revalidatePath("/painel/eventos");
  revalidatePath(`/eventos/${slug}`);
  return ok(undefined, `${item}: total agora é ${to}.`);
}

export async function deleteEvent(eventId: string): Promise<ActionResult> {
  const auth = await authorizeAction("eventos.gerenciar");
  if (!auth.ok) return auth.result;

  const db = getDb();
  const result = await db.transaction(async (tx): Promise<ActionResult<string>> => {
    const [event] = await tx
      .select({ title: events.title, imageId: events.imageId })
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1);
    if (!event) return fail("Evento não encontrado.");

    const [[reg], [part], [spent]] = await Promise.all([
      tx.select({ total: count() }).from(registrations).where(eq(registrations.eventId, eventId)),
      tx.select({ total: count() }).from(participants).where(eq(participants.eventId, eventId)),
      tx.select({ total: count() }).from(eventExpenses).where(eq(eventExpenses.eventId, eventId)),
    ]);
    if (reg.total > 0 || part.total > 0 || spent.total > 0) {
      return fail("Este evento tem inscrições, participantes ou gastos. Arquive-o em vez de excluir.");
    }

    await tx.delete(events).where(eq(events.id, eventId));
    if (event.imageId) await deleteImage(tx, event.imageId);
    return ok(event.title);
  });
  if (!result.ok) return result;

  await logAudit({
    actor: auth.user,
    action: "event.delete",
    entityType: "event",
    entityId: eventId,
    summary: `Evento excluído: ${String(result.data)}`,
  });
  expireTag(TAGS.eventos);
  revalidatePath("/painel/eventos");
  revalidatePath("/eventos");
  return ok(undefined, "Evento excluído.");
}
