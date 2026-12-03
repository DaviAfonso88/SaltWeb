import { formatCurrency, formatDay } from "@/lib/format";
import { PIX_BENEFICIARY, PIX_KEY_DISPLAY } from "@/lib/pix";
import { whatsappGreetingUrl } from "@/lib/text";

type Registration = { phone: string; name: string; number: number; eventTitle: string };

/** Conversa com quem se inscreveu, já dizendo de qual evento é; o envio é manual. */
export const registrationWhatsappUrl = ({ phone, name, number, eventTitle }: Registration) =>
  whatsappGreetingUrl(phone, name, `É sobre a sua inscrição em *${eventTitle}* (nº ${number}).`);

/** Lembrete de pagamento vencido, com a chave Pix. */
export const chargeWhatsappUrl = ({ phone, name, number, eventTitle, cents, since }: Registration & { cents: number; since: string }) =>
  whatsappGreetingUrl(
    phone,
    name,
    `Passando para lembrar da sua inscrição em *${eventTitle}* (nº ${number}): há ${formatCurrency(cents)} em aberto, vencido desde ${formatDay(since)}. ` +
      `Pix (CNPJ): ${PIX_KEY_DISPLAY}, ${PIX_BENEFICIARY}. Se você já pagou, é só mandar o comprovante. Obrigado!`,
  );
