/**
 * Mensagens de erro do dominio de autenticacao.
 *
 * Convergencia (onda erros-5): extracao de detalhes e os sinais genericos de
 * limite de tentativas e de servico indisponivel vivem no nucleo
 * @/shared/utils/friendlyError. Este arquivo mantem apenas os predicados
 * especificos de auth (ex.: limite de envio de e-mail) e as mensagens
 * especificas do dominio; erro desconhecido do provedor nunca chega cru
 * a tela — cai no fallback ou na mensagem amigavel do nucleo.
 */
import {
  getErrorDetails,
  getFriendlyErrorMessage,
  isRateLimitError,
  isServiceUnavailableError,
} from "@/shared/utils/friendlyError";

export function isAuthRateLimitError(error: unknown): boolean {
  if (isRateLimitError(error)) return true;

  const { message, code } = getErrorDetails(error);
  const signal = `${code} ${message}`;
  return (
    /over[_\s-]*email[_\s-]*send[_\s-]*rate[_\s-]*limit/i.test(signal) ||
    /over[_\s-]*email[_\s-]*rate[_\s-]*limit/i.test(signal)
  );
}

/**
 * Identifies failures where the Auth gateway/service did not complete the
 * request. These errors are operational and must not be presented as bad
 * credentials. Delegates to the shared core signal.
 */
export function isAuthServiceUnavailableError(error: unknown): boolean {
  return isServiceUnavailableError(error);
}

export function isEmailNotConfirmedError(error: unknown): boolean {
  const { message, code } = getErrorDetails(error);
  const signal = `${code} ${message}`;
  return /email[_\s-]*not[_\s-]*confirmed/i.test(signal);
}

export function isRecoverySessionDisposalError(error: unknown): boolean {
  return getErrorDetails(error).code === "RECOVERY_SESSION_DISPOSAL_FAILED";
}

/**
 * A senha já foi alterada, mas a revogação das outras sessões falhou.
 * Sucesso parcial: a UI não pode dizer que a troca falhou nem que está
 * tudo encerrado — precisa orientar a revogação manual em Segurança.
 */
export function isPasswordChangedSessionRevokeError(error: unknown): boolean {
  return (
    getErrorDetails(error).code === "PASSWORD_CHANGED_SESSION_REVOKE_FAILED"
  );
}

export function getAuthErrorMessage(
  error: unknown,
  fallback = "Não foi possível concluir a operação. Tente novamente.",
): string {
  if (!error || typeof error !== "object") {
    return fallback;
  }

  const { message: errorMessage } = getErrorDetails(error);

  // O provedor responde 5xx quando não consegue entregar o e-mail do Auth.
  if (/error sending .*(?:e-?mail|otp)/i.test(errorMessage)) {
    return "Não conseguimos enviar o e-mail agora. O problema é nosso, não do seu e-mail. Tente de novo mais tarde.";
  }

  if (isAuthServiceUnavailableError(error)) {
    return "O serviço de acesso está temporariamente indisponível. Tente novamente em instantes.";
  }

  if (
    /invalid login credentials/i.test(errorMessage) ||
    /user not found/i.test(errorMessage) ||
    /invalid email/i.test(errorMessage)
  ) {
    return "E-mail, usuário ou senha incorretos.";
  }

  if (isEmailNotConfirmedError(error)) {
    return "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.";
  }

  if (isAuthRateLimitError(error)) {
    return "Muitas tentativas. Aguarde um pouco antes de tentar novamente.";
  }

  if (/user already registered/i.test(errorMessage)) {
    return "Este e-mail já está cadastrado. Tente fazer login ou recuperar sua senha.";
  }

  if (
    /same password/i.test(errorMessage) ||
    /different from the old password/i.test(errorMessage)
  ) {
    return "Escolha uma senha diferente da atual.";
  }

  if (
    /weak[_\s-]*password/i.test(errorMessage) ||
    /password should be at least/i.test(errorMessage) ||
    /password is too weak/i.test(errorMessage)
  ) {
    return "Senha muito fraca. Use uma senha mais longa, com letras e números.";
  }

  if (
    /token has expired/i.test(errorMessage) ||
    /otp[_\s-]*expired/i.test(errorMessage) ||
    /expired.*(?:token|link|code)/i.test(errorMessage)
  ) {
    return "O código ou link expirou. Solicite um novo e tente novamente.";
  }

  if (
    /invalid.*(?:token|otp|code)/i.test(errorMessage) ||
    /token.*invalid/i.test(errorMessage)
  ) {
    return "Código inválido. Confira o código recebido e tente novamente.";
  }

  if (/auth session missing|session.*(?:missing|not found)|refresh token.*(?:invalid|not found)/i.test(errorMessage)) {
    return "Sua sessão expirou. Faça login novamente.";
  }

  if (/signups? (?:are )?disabled|signup.*disabled/i.test(errorMessage)) {
    return "Novos cadastros estão temporariamente indisponíveis.";
  }

  if (/unable to validate email|email address.*invalid format/i.test(errorMessage)) {
    return "Confira o e-mail informado e tente novamente.";
  }

  if (/captcha/i.test(errorMessage)) {
    return "Não foi possível validar a verificação de segurança. Tente novamente.";
  }

  if (/user.*banned|banned.*user/i.test(errorMessage)) {
    return "Esta conta está suspensa. Fale com o suporte para mais informações.";
  }

  // Technical database/provider internals never reach a toast.
  if (
    /duplicate key|violates .*constraint|relation .* does not exist|column .* does not exist|pgrst|postgrest|permission denied for/i.test(
      errorMessage,
    )
  ) {
    return fallback;
  }

  // Fora das mensagens especificas de auth, quem decide e o nucleo:
  // mensagem PT-BR do proprio codigo e preservada; ingles desconhecido
  // do provedor cai no fallback, nunca chega cru a tela.
  return getFriendlyErrorMessage(error, fallback);
}
