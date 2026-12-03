export const EXPENSE_CATEGORIES = [
  "Alimentação",
  "Transporte",
  "Local e hospedagem",
  "Material",
  "Decoração",
  "Premiação",
  "Outros",
] as const;

export const NO_CATEGORY = "Sem categoria";

/** Abaixo do limite de 4,5 MB por requisição da hospedagem. */
export const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;
export const RECEIPT_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

export const receiptUrl = (expenseId: string) => `/api/painel/gastos/${expenseId}/comprovante`;
