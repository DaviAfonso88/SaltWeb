"use client";

import { useMemo, useRef, useState } from "react";

import { FichaNotice, GuardiansSection, HealthSection, useFicha } from "@/components/forms/FichaAcampamento";
import { changedKeys, focusFirstError, FormSection, Honeypot, PersonFields, SubmitRow, TextInput, useRegistration, type Person, type SubmitOutcome } from "@/components/forms/shared";
import { PrivacyNotice } from "@/components/forms/PrivacyNotice";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { PublicEvent } from "@/lib/events/queries";
import { missaoConfigSchema } from "@/lib/forms/missao";

type Props = { event: PublicEvent; onOutcome: (outcome: SubmitOutcome, person: Person) => void };

export function MissaoForm({ event, onOutcome }: Props) {
  const config = useMemo(() => missaoConfigSchema.parse(event.formConfig), [event.formConfig]);
  const reg = useRegistration(event);
  const [person, setPerson] = useState<Person>({ nome: "", telefone: "", email: "" });
  const [integral, setIntegral] = useState(false);
  const [periodos, setPeriodos] = useState<string[]>([]);
  const [dataNascimento, setDataNascimento] = useState("");
  const [website, setWebsite] = useState("");
  const ficha = useFicha(reg, config.ficha, dataNascimento);
  const formRef = useRef<HTMLFormElement>(null);
  // Passos numerados na ordem em que aparecem.
  const participationStep = ficha.minor ? 3 : 2;
  const healthStep = config.mostrarParticipacao ? participationStep + 1 : participationStep;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const answers = { dataNascimento, ...(config.mostrarParticipacao ? { tempoIntegral: integral, periodos: integral ? [] : periodos } : null) };
    const outcome = await reg.submit(person, answers, website, ficha.payload());
    if (outcome.kind === "invalid") setTimeout(() => focusFirstError(formRef.current), 50);
    onOutcome(outcome, person);
  }

  const err = reg.errors;
  const summary =
    integral ? "Participação em tempo integral." : periodos.length === 0 ? "Selecione ao menos um período." : periodos.length === 1 ? "1 período selecionado." : `${periodos.length} períodos selecionados.`;

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="relative grid gap-8 rounded-xl border border-line bg-white p-[clamp(24px,3.5vw,40px)]">
      <Honeypot value={website} onChange={setWebsite} />

      <FormSection step={1} title="Seus dados">
        <PersonFields
          person={person}
          onChange={(next) => {
            reg.clearErrors(...changedKeys(person, next));
            setPerson(next);
          }}
          errors={err}
          requiresEmail={false}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextInput
            name="dataNascimento"
            label="Data de nascimento"
            type="date"
            min="1900-01-01"
            max={ficha.today}
            autoComplete="bday"
            required
            value={dataNascimento}
            onChange={(v) => {
              reg.clearErrors("dataNascimento");
              setDataNascimento(v);
            }}
            errors={err.dataNascimento}
          />
        </div>
      </FormSection>

      {ficha.minor ? <GuardiansSection step={2} value={ficha.guardians} onChange={ficha.changeGuardians} errors={err} /> : null}

      {config.mostrarParticipacao ? (
        <FormSection step={participationStep} title="Participação">
          {config.permitirTempoIntegral ? (
            <div className="flex min-h-12 items-start gap-3 rounded-lg border border-line-strong bg-white p-3">
              <Switch
                id="integral"
                checked={integral}
                onCheckedChange={(checked) => {
                  reg.clearErrors("tempoIntegral", "periodos");
                  setIntegral(checked);
                }}
                className="mt-0.5"
              />
              <Label htmlFor="integral" className="grid cursor-pointer gap-0.5 text-sm font-normal">
                <span className="font-medium">Tempo integral</span>
                <span className="text-xs text-text-3">Participação completa, do começo ao fim.</span>
              </Label>
            </div>
          ) : null}

          {!integral ? (
            <fieldset className="grid gap-2 border-0 p-0">
              <legend className="mb-1 p-0 text-sm font-semibold">{config.permitirTempoIntegral ? "Ou escolha os períodos" : "Escolha os períodos"}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {config.periodos.map((p) => {
                  const id = `periodo-${p.id}`;
                  return (
                    <div key={p.id} className="flex min-h-12 items-center gap-3 rounded-lg border border-line-strong bg-white px-3">
                      <Checkbox
                        id={id}
                        checked={periodos.includes(p.id)}
                        onCheckedChange={(checked) => {
                          reg.clearErrors("tempoIntegral", "periodos");
                          setPeriodos((cur) => (checked ? [...cur, p.id] : cur.filter((x) => x !== p.id)));
                        }}
                      />
                      <Label htmlFor={id} className="flex-1 cursor-pointer text-sm font-normal">
                        {p.rotulo}
                      </Label>
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ) : null}

          <p role="status" aria-live="polite" className="text-sm text-text-2">
            {summary}
          </p>
          {err.tempoIntegral || err.periodos ? (
            <p role="alert" data-invalid="true" className="text-sm text-destructive">
              {(err.tempoIntegral ?? err.periodos)[0]}
            </p>
          ) : null}
        </FormSection>
      ) : null}

      <HealthSection step={healthStep} value={ficha.health} onChange={ficha.changeHealth} errors={err} ficha={config.ficha} model="missao" />

      <PrivacyNotice />
      <FichaNotice />
      <SubmitRow pending={reg.pending} error={reg.formError} />
    </form>
  );
}
