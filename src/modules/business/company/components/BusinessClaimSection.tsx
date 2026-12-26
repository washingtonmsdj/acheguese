import { useId, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";

import { BUSINESS_CLAIM_MESSAGE_LIMITS } from "@/core/business/constants/businessClaimLimits";
import { BusinessClaimService } from "@/core/business/services/BusinessClaimService";

interface BusinessClaimSectionProps {
  businessId: string;
  businessName: string;
  isAuthenticated: boolean;
  loginHref: string;
}

/**
 * Empresa que entrou pelo levantamento do bairro e ainda não tem responsável:
 * a página diz de onde vieram os dados e o dono pede para assumir. O pedido
 * não dá acesso; a equipe confere antes de passar a página adiante.
 */
export function BusinessClaimSection({
  businessId,
  businessName,
  isAuthenticated,
  loginHref,
}: BusinessClaimSectionProps) {
  const messageId = useId();
  const hintId = useId();
  const [formOpen, setFormOpen] = useState(false);
  const [message, setMessage] = useState("");

  const claim = useMutation({
    mutationFn: () => BusinessClaimService.requestClaim({ businessId, message }),
  });

  const trimmedLength = message.trim().length;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (trimmedLength < BUSINESS_CLAIM_MESSAGE_LIMITS.min || claim.isPending) return;
    claim.mutate();
  };

  return (
    <section className="bd-section bd-claim" aria-labelledby={`${messageId}-title`}>
      <h2 id={`${messageId}-title`}>É dono daqui?</h2>
      {claim.isSuccess ? (
        <p className="bd-about" role="status">
          {claim.data.created
            ? "Pedido enviado. Conferimos cada um antes de passar a página para o dono."
            : "Você já tinha um pedido em análise. Juntamos esta mensagem a ele."}
        </p>
      ) : (
        <>
          <p className="bd-about">
            Os dados de {businessName} vieram de um levantamento no bairro. Assuma a
            página para pôr fotos, horários e WhatsApp.
          </p>
          {!isAuthenticated ? (
            <Link className="bd-secondary" to={loginHref}>Entrar para assumir</Link>
          ) : formOpen ? (
            <form onSubmit={submit}>
              <label htmlFor={messageId}>Como podemos confirmar que é você?</label>
              <textarea
                id={messageId}
                value={message}
                rows={3}
                maxLength={BUSINESS_CLAIM_MESSAGE_LIMITS.max}
                aria-describedby={hintId}
                onChange={(event) => setMessage(event.target.value)}
              />
              <p id={hintId}>
                Conte seu papel na empresa e o melhor horário para ligarmos no telefone
                dela. Não mande documento por aqui.
              </p>
              {claim.isError ? (
                <p role="alert">Não deu para enviar o pedido. Tente de novo em instantes.</p>
              ) : null}
              <button
                className="bd-order-button"
                type="submit"
                disabled={trimmedLength < BUSINESS_CLAIM_MESSAGE_LIMITS.min || claim.isPending}
              >
                {claim.isPending ? "Enviando…" : "Enviar pedido"}
              </button>
            </form>
          ) : (
            <button className="bd-secondary" type="button" onClick={() => setFormOpen(true)}>
              Assumir esta página
            </button>
          )}
          <p className="bd-claim-contact">
            Algo errado ou prefere não aparecer? <Link to="/contato">Fale com a gente</Link>.
          </p>
        </>
      )}
    </section>
  );
}
