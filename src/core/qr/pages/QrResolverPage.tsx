/**
 * QR RESOLVER PAGE — Página de resolução de QR Code
 *
 * Rota: /q/:token
 *
 * Responsabilidades:
 * 1. Resolver token para URL
 * 2. Registrar scan
 * 3. Redirecionar para destino
 *
 * Fail-closed declarado: erro de leitura do servidor não é "QR Code
 * inválido" — só ausência/inatividade provadas declaram invalidade;
 * leitura indisponível oferece retry real e nenhum destino é presumido
 * até o servidor responder.
 */
import { logger } from "@/shared/utils/logger";
import { Helmet } from "react-helmet-async";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { QrCodeService, type QrResolveErrorKind } from "../QrCodeService";
import { Loader2 } from "lucide-react";
import {
  getAllowedRedirectOriginsFromEnv,
  navigateToSafeRedirect,
  resolveSafeRedirectUrl,
} from "@/shared/utils/safeRedirect";

const QR_REDIRECT_ORIGINS = getAllowedRedirectOriginsFromEnv(
  "VITE_ALLOWED_QR_REDIRECT_ORIGINS",
);

// Onda SEO 14: /q/:token é redirecionador transitório com token na URL —
// nunca indexável e sem identidade própria (antes herdava a da raiz).
function QrResolverNoIndex() {
  return (
    <Helmet>
      <title>Redirecionando | Achegue-se</title>
      <meta name="robots" content="noindex, nofollow" />
    </Helmet>
  );
}

type QrResolverErrorKind = QrResolveErrorKind | "blocked";

interface QrResolverError {
  kind: QrResolverErrorKind;
  message: string;
}

const HOME_LINK_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-md px-4 text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

export function QrResolverPage() {
  const { token } = useParams<{ token: string }>();
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [error, setError] = useState<QrResolverError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!token) {
      setError({ kind: "not_found", message: "Token não informado" });
      return;
    }

    let cancelled = false;

    async function resolve() {
      try {
        const result = await QrCodeService.resolveToken(token!);
        if (cancelled) return;

        if (result.error || !result.data) {
          setError({
            kind: result.errorKind ?? "unavailable",
            message:
              result.error ??
              "Ainda não conseguimos verificar este QR Code",
          });
          return;
        }

        const destinationUrl = resolveSafeRedirectUrl(result.data, {
          allowedOrigins: QR_REDIRECT_ORIGINS,
          allowRelative: true,
          context: "qr-resolver",
        });

        if (!destinationUrl) {
          setError({
            kind: "blocked",
            message: "Destino do QR Code bloqueado por segurança",
          });
          return;
        }

        // Registrar scan não bloqueia o redirect: o destino já foi
        // provado pela resolução; falha aqui só perde a métrica.
        const qrResult = await QrCodeService.getByToken(token!);
        if (cancelled) return;

        if (qrResult.data) {
          const deviceType = QrCodeService.detectDeviceType(
            navigator.userAgent,
          );

          QrCodeService.recordScan({
            qr_code_id: qrResult.data.id,
            device_type: deviceType,
            user_agent: navigator.userAgent,
            referrer: document.referrer || null,
            resolved_url: destinationUrl,
          }).catch((err) => {
            logger.error("Erro ao registrar scan:", err);
          });
        }

        setError(null);
        setResolvedUrl(destinationUrl);
      } catch (err) {
        if (cancelled) return;
        logger.error("Erro ao resolver QR Code:", err);
        setError({
          kind: "unavailable",
          message: "Ainda não conseguimos verificar este QR Code",
        });
      } finally {
        if (!cancelled) setRetrying(false);
      }
    }

    resolve();
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  useEffect(() => {
    if (!resolvedUrl) return;

    const redirected = navigateToSafeRedirect(resolvedUrl, {
      allowedOrigins: QR_REDIRECT_ORIGINS,
      allowRelative: true,
      context: "qr-resolver",
    });

    if (!redirected) {
      setResolvedUrl(null);
      setError({
        kind: "blocked",
        message: "Destino do QR Code bloqueado por segurança",
      });
    }
  }, [resolvedUrl]);

  if (error) {
    const unavailable = error.kind === "unavailable";
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <QrResolverNoIndex />
        <div role="alert" className="max-w-md text-center">
          <h1 className="mb-2 text-2xl font-bold text-foreground">
            {unavailable
              ? "Ainda não conseguimos verificar este QR Code"
              : error.kind === "blocked"
                ? "Destino bloqueado por segurança"
                : "QR Code inválido"}
          </h1>
          <p id="qr-resolver-error-hint" className="mb-4 text-muted-foreground">
            {unavailable
              ? "Não presuma que ele é inválido: a leitura falhou e nenhum destino foi confirmado."
              : error.message}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {unavailable ? (
              <button
                type="button"
                disabled={retrying}
                aria-busy={retrying}
                aria-describedby="qr-resolver-error-hint"
                onClick={() => {
                  setRetrying(true);
                  setAttempt((value) => value + 1);
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60"
              >
                {retrying ? "Verificando novamente…" : "Tentar verificar de novo"}
              </button>
            ) : null}
            <a href="/" className={HOME_LINK_CLASS}>
              Voltar para página inicial
            </a>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main
      role="status"
      aria-busy="true"
      className="flex min-h-screen items-center justify-center bg-background px-4"
    >
      <QrResolverNoIndex />
      <div className="text-center">
        <Loader2
          aria-hidden="true"
          className="mx-auto mb-4 h-8 w-8 animate-spin text-primary motion-reduce:animate-none"
        />
        <p className="text-muted-foreground">
          Verificando este QR Code… não presuma o destino até o servidor
          responder.
        </p>
      </div>
    </main>
  );
}
