import type { Registration, RegistrationPayment } from "@/lib/db/schema";

export type Installment = RegistrationPayment["parcelas"][number];
export type Receipt = NonNullable<Installment["recebimentos"]>[number];
/** Quem recebeu, como e quando (AAAA-MM-DD). */
export type ReceiptInfo = Omit<Receipt, "valorCentavos">;

export const PAYMENT_METHODS = [
  { value: "pix", label: "Pix" },
  { value: "dinheiro", label: "Dinheiro" },
  { value: "cartao", label: "Cartão" },
  { value: "outro", label: "Outro" },
] as const;

export const methodLabel = (value: string | null) => PAYMENT_METHODS.find((m) => m.value === value)?.label ?? null;

export type PaymentKind = "pix" | "dinheiro" | "avista" | "carne" | "credito" | "unico";

export const PAYMENT_KIND_LABEL: Record<PaymentKind, string> = {
  pix: "À vista no Pix",
  dinheiro: "À vista em dinheiro",
  avista: "À vista",
  carne: "Carnê",
  credito: "Cartão de crédito",
  unico: "Valor único",
};

const KIND_ORDER: PaymentKind[] = ["pix", "dinheiro", "avista", "carne", "credito", "unico"];

export function paymentKind(payment: RegistrationPayment): PaymentKind {
  if (payment.plano === "carne") return "carne";
  if (payment.plano === "credito") return "credito";
  if (payment.plano === "avista") return payment.forma === "pix" ? "pix" : payment.forma === "dinheiro" ? "dinheiro" : "avista";
  // Festa (contribuição em valor) não tem plano.
  return "unico";
}

/**
 * Parcelas para dar baixa. Carnê e cartão gravam as parcelas na inscrição; pagamento à vista e
 * contribuição em valor não gravam nenhuma, então viram uma parcela única (gravada na primeira baixa).
 */
export function paymentInstallments(payment: RegistrationPayment | null | undefined): Installment[] {
  if (!payment || payment.valorFinalCentavos <= 0) return [];
  if (payment.parcelas.length) return payment.parcelas;
  return [{ rotulo: PAYMENT_KIND_LABEL[paymentKind(payment)].toLowerCase(), valorCentavos: payment.valorFinalCentavos, pago: false }];
}

/** Quanto da parcela já entrou. Quitada vale o valor inteiro (baixas antigas não guardam recebimentos). */
export function receivedCents(item: Installment): number {
  if (item.pago) return item.valorCentavos;
  return Math.min(item.recebimentos?.reduce((sum, r) => sum + r.valorCentavos, 0) ?? 0, item.valorCentavos);
}

function addReceipt(item: Installment, cents: number, info: ReceiptInfo): Installment {
  const settled = receivedCents(item) + cents >= item.valorCentavos;
  return {
    ...item,
    recebimentos: [...(item.recebimentos ?? []), { valorCentavos: cents, ...info }],
    pago: settled,
    pagoEm: settled ? new Date(`${info.em}T12:00:00-03:00`).toISOString() : undefined,
  };
}

/** Baixa do que falta na parcela. */
export const settleInstallment = (item: Installment, info: ReceiptInfo) => addReceipt(item, item.valorCentavos - receivedCents(item), info);

/** Estorno: a parcela volta a não ter recebido nada. O vencimento definido à mão continua. */
export const reopenInstallment = ({ rotulo, valorCentavos, vence }: Installment): Installment => ({
  rotulo,
  valorCentavos,
  pago: false,
  ...(vence ? { vence } : null),
});

/** Espalha um valor recebido pelas parcelas em aberto, da primeira para a última. `null` = passa do que falta. */
export function distributePayment(items: Installment[], cents: number, info: ReceiptInfo): Installment[] | null {
  let left = cents;
  const next = items.map((item) => {
    const part = Math.min(left, item.valorCentavos - receivedCents(item));
    if (part <= 0) return item;
    left -= part;
    return addReceipt(item, part, info);
  });
  return left > 0 ? null : next;
}

export type PaymentProgress = { totalCents: number; paidCents: number; installments: number; paidInstallments: number };

export function paymentProgress(payment: RegistrationPayment | null | undefined): PaymentProgress {
  const items = paymentInstallments(payment);
  let paidCents = 0;
  let paidInstallments = 0;
  for (const item of items) {
    paidCents += receivedCents(item);
    if (item.pago) paidInstallments += 1;
  }
  const totalCents = items.length ? (payment?.valorFinalCentavos ?? 0) : 0;
  return { totalCents, paidCents: Math.min(paidCents, totalCents), installments: items.length, paidInstallments };
}

/** Tem valor a pagar e já pagou tudo. */
export function isSettled(payment: RegistrationPayment | null | undefined): boolean {
  const { totalCents, paidCents } = paymentProgress(payment);
  return totalCents > 0 && paidCents >= totalCents;
}

/** Texto curto para a lista de inscrições: "Carnê 2/6", "À vista no Pix · pago". */
export function paymentStatusLabel(payment: RegistrationPayment | null | undefined): string | null {
  const progress = paymentProgress(payment);
  if (!payment || !progress.installments) return null;
  const kind = PAYMENT_KIND_LABEL[paymentKind(payment)];
  if (progress.installments > 1) return `${kind} ${progress.paidInstallments}/${progress.installments}`;
  return `${kind} · ${progress.paidInstallments ? "pago" : progress.paidCents ? "parcial" : "em aberto"}`;
}

export type Reprice = { ok: true; payment: RegistrationPayment | null } | { ok: false; paidCents: number };

/**
 * Pagamento depois que a equipe muda a contribuição (Festa: valor único). O que já foi recebido
 * fica marcado e a diferença vira um complemento em aberto. Baixar o valor para menos do que já
 * entrou não é aceito: primeiro se reabre o pagamento (e se trata o reembolso).
 */
export function repricePayment(current: RegistrationPayment | null, price: Omit<RegistrationPayment, "parcelas"> | null): Reprice {
  const total = price?.valorFinalCentavos ?? 0;
  // Mesmo valor: nada a recalcular (vencimentos e recebimentos continuam).
  if (current && total === current.valorFinalCentavos) return { ok: true, payment: current };
  const received = paymentInstallments(current).filter((p) => receivedCents(p) > 0);
  const paidCents = received.reduce((sum, p) => sum + receivedCents(p), 0);

  if (!current || !paidCents) {
    return { ok: true, payment: price && total ? { ...price, parcelas: [] } : null };
  }
  if (!price || total < paidCents) return { ok: false, paidCents };

  // O que já entrou fica quitado no valor recebido; a diferença vira complemento.
  const paid = received.map((p) =>
    p.pago ? p : { ...p, valorCentavos: receivedCents(p), pago: true, pagoEm: new Date().toISOString() },
  );
  const rest = total - paidCents;
  const parcelas = rest ? [...paid, { rotulo: "complemento", valorCentavos: rest, pago: false }] : paid;
  return { ok: true, payment: { ...price, parcelas } };
}

export type PaymentKindTotals = {
  kind: PaymentKind;
  label: string;
  registrations: number;
  expectedCents: number;
  receivedCents: number;
};

export type EventPaymentSummary = {
  /** Soma dos valores das inscrições não canceladas. */
  expectedCents: number;
  /** Tudo o que já entrou (parcelas quitadas e pagamentos parciais) nas inscrições não canceladas. */
  receivedCents: number;
  pendingCents: number;
  /** Inscrições não canceladas que têm valor a pagar. */
  registrations: number;
  settled: number;
  byKind: PaymentKindTotals[];
  /** Já pago em inscrições que depois foram canceladas (fica fora dos totais: pode ter havido reembolso). */
  cancelledPaidCents: number;
  cancelledPaidRegistrations: number;
};

export function summarizePayments(rows: Pick<Registration, "status" | "payment">[]): EventPaymentSummary {
  const summary: EventPaymentSummary = {
    expectedCents: 0,
    receivedCents: 0,
    pendingCents: 0,
    registrations: 0,
    settled: 0,
    byKind: [],
    cancelledPaidCents: 0,
    cancelledPaidRegistrations: 0,
  };
  const byKind = new Map<PaymentKind, PaymentKindTotals>();

  for (const row of rows) {
    if (!row.payment) continue;
    const progress = paymentProgress(row.payment);
    if (!progress.totalCents) continue;

    if (row.status === "cancelled") {
      if (progress.paidCents) {
        summary.cancelledPaidCents += progress.paidCents;
        summary.cancelledPaidRegistrations += 1;
      }
      continue;
    }

    summary.expectedCents += progress.totalCents;
    summary.receivedCents += progress.paidCents;
    summary.registrations += 1;
    if (progress.paidCents >= progress.totalCents) summary.settled += 1;

    const kind = paymentKind(row.payment);
    const totals = byKind.get(kind) ?? { kind, label: PAYMENT_KIND_LABEL[kind], registrations: 0, expectedCents: 0, receivedCents: 0 };
    totals.registrations += 1;
    totals.expectedCents += progress.totalCents;
    totals.receivedCents += progress.paidCents;
    byKind.set(kind, totals);
  }

  summary.pendingCents = summary.expectedCents - summary.receivedCents;
  summary.byKind = KIND_ORDER.flatMap((k) => byKind.get(k) ?? []);
  return summary;
}
