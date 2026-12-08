/* Supabase Auth returns English messages; users only ever see these Spanish versions. */
const RULES = [
  [/invalid login credentials/i, "Email o contraseña incorrectos."],
  [/email not confirmed/i, "Tu email no está confirmado. Revisa tu correo o pide que reenviemos la confirmación."],
  [/user already registered|already been registered/i, "Ya existe una cuenta con este email. Intenta entrar o recuperar tu contraseña."],
  // Límite de envío de correos del proyecto (no es culpa del usuario): no pedir más reintentos.
  [/email rate limit|over_email_send_rate_limit/i, "Ya enviamos varios correos de acceso en poco tiempo. Revisa tu bandeja de entrada y spam; si no llegó, espera unos minutos antes de intentarlo de nuevo."],
  [/for security purposes, you can only request this after/i, "Por seguridad, espera un minuto antes de pedir otro correo."],
  [/rate limit|too many requests/i, "Hiciste muchos intentos seguidos. Espera un minuto e intenta de nuevo."],
  [/email address .* is invalid|invalid email|unable to validate email/i, "Ese email no parece válido. Revísalo e intenta de nuevo."],
  [/password should be at least|password is too short/i, "La contraseña debe tener al menos 6 caracteres."],
  [/new password should be different/i, "La nueva contraseña tiene que ser distinta de la anterior."],
  [/weak password|password is known to be weak/i, "Esa contraseña es muy fácil de adivinar. Elige otra."],
  [/signups? not allowed|signup is disabled/i, "Por ahora no se pueden crear cuentas nuevas."],
  [/provider is not enabled|unsupported provider/i, "El acceso con Google no está habilitado en este entorno. Usa tu email y contraseña."],
  [/access_denied/i, "Se canceló el inicio de sesión con Google. Puedes intentarlo de nuevo o usar tu email."],
  [/auth session missing|session.*expired|refresh token/i, "Tu sesión venció. Vuelve a entrar."],
  [/failed to fetch|network|load failed/i, "No pudimos conectarnos. Revisa tu internet e intenta de nuevo."],
];

export function authErrorMessage(error) {
  const raw = String(error?.message || error || "").trim();
  if (!raw) return "Algo salió mal. Intenta de nuevo.";
  const hit = RULES.find(([re]) => re.test(raw));
  if (hit) return hit[1];
  // Unknown English text from the auth provider: do not show it raw.
  return /^[\x00-\x7F]+$/.test(raw) ? "No pudimos completar el acceso. Intenta de nuevo en un momento." : raw;
}

/** ?group=<id> from the current URL (invitation links), or null. */
export function invitedGroupId() {
  if (typeof window === "undefined") return null;
  const id = new URLSearchParams(window.location.search).get("group");
  return id && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}
