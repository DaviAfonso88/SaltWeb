import { z } from "zod";

import { calculateAge } from "@/lib/format";

import { birthDateField, birthDateProblem } from "./birth-date";
import { EMPTY_FICHA, fichaConfigSchema } from "./ficha-config";
import { defineModel, type Answers } from "./types";

export const missaoConfigSchema = z.object({
  /** Mostra a seção "Participação" no formulário; eventos antigos, sem o campo, continuam mostrando. */
  mostrarParticipacao: z.boolean().default(true),
  permitirTempoIntegral: z.boolean(),
  periodos: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(40).regex(/^[a-z0-9_-]+$/i, "Use só letras, números, - ou _."),
        rotulo: z.string().trim().min(1, "Informe o rótulo do período.").max(80),
      }),
    )
    .max(20)
    .refine((list) => new Set(list.map((p) => p.id)).size === list.length, "Há períodos com o mesmo identificador."),
  // Ficha de saúde editável por evento; eventos antigos (sem `ficha`) usam os textos padrão.
  ficha: fichaConfigSchema.prefault({}),
});

export type MissaoConfig = z.infer<typeof missaoConfigSchema>;

const buildAnswersSchema = (config: MissaoConfig) => {
  const ids = new Set(config.periodos.map((p) => p.id));
  return z
    .object({
      // A idade é calculada no servidor a partir da data de nascimento (que não fica nas respostas).
      dataNascimento: birthDateField,
      tempoIntegral: z.boolean().default(false),
      periodos: z.array(z.string()).max(20).default([]),
    })
    .superRefine((d, ctx) => {
      const birth = birthDateProblem(d.dataNascimento);
      if (birth) ctx.addIssue({ code: "custom", path: ["dataNascimento"], message: birth });
      if (!config.mostrarParticipacao) return;
      if (d.tempoIntegral && !config.permitirTempoIntegral) {
        ctx.addIssue({ code: "custom", path: ["tempoIntegral"], message: "Tempo integral não está disponível." });
      }
      if (d.periodos.some((p) => !ids.has(p))) {
        ctx.addIssue({ code: "custom", path: ["periodos"], message: "Período desconhecido." });
      }
      if (!d.tempoIntegral && d.periodos.length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["tempoIntegral"],
          message: "Selecione pelo menos um período de participação.",
        });
      }
    })
    // Sem a seção, nada de participação é gravado, mesmo que o navegador envie.
    .transform(({ tempoIntegral, periodos, ...d }) => ({
      ...d,
      ...(config.mostrarParticipacao ? { tempoIntegral, periodos } : null),
      idade: calculateAge(d.dataNascimento),
    }));
};

export const missaoModel = defineModel({
  id: "missao",
  label: "Projetos",
  description: "Ficha de saúde, responsável para menores de 18 anos e, se quiser, participação em tempo integral ou em períodos.",
  requiresEmail: false,
  configSchema: missaoConfigSchema,
  defaultConfig: () => ({ mostrarParticipacao: true, permitirTempoIntegral: true, periodos: [], ficha: EMPTY_FICHA }),
  answersSchema: buildAnswersSchema,
  price: () => null,
  columns: (config) => [
    { key: "idade", header: "Idade", value: (a) => String(a.idade ?? "") },
    ...(config.mostrarParticipacao
      ? [
          {
            key: "participacao",
            header: "Participação",
            value: (a: Answers) => {
              if (a.tempoIntegral) return "Tempo integral";
              const labels = new Map(config.periodos.map((p) => [p.id, p.rotulo]));
              return (Array.isArray(a.periodos) ? a.periodos : []).map((id) => labels.get(String(id)) ?? String(id)).join(", ");
            },
          },
        ]
      : []),
  ],
});
