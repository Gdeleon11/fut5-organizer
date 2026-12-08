import { useEffect, useState } from "react";
import { fetchAuthProviderSettings, hasSupabaseConfig, supabase } from "../supabaseClient.js";
import { api } from "../api.js";
import { authErrorMessage, invitedGroupId } from "../authMessages.js";
import { classNames } from "../utils.js";
import { track } from "../analytics.js";
import { Megaphone, Shirt } from "lucide-react";
import { AuthLayout, AuthNotice, AuthSubmit } from "../components/auth/AuthLayout.jsx";
import { getOnboardingIntent, setOnboardingIntent } from "../onboardingIntent.js";

function initialMode() {
  if (typeof window === "undefined") return "login";
  const params = new URLSearchParams(window.location.search);
  if (params.get("modo") === "registro" || invitedGroupId()) return "signup";
  return "login";
}

export default function AuthScreen({ onMockLogin }) {
  const [mode, setMode] = useState(initialMode); // "login" | "signup" | "reset"
  const [invite, setInvite] = useState(null); // { name } | { invalid: true }
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [googleAvailable, setGoogleAvailable] = useState(false);
  // Recorrido elegido al registrarse: una invitación siempre es de jugador.
  const [intent, setIntent] = useState(() => getOnboardingIntent() || "organizer");
  const isSignup = mode === "signup";
  const isReset = mode === "reset";

  // Check whether Google OAuth is actually enabled in the active Supabase project
  // before rendering the Google CTA (avoids raw 400 "provider is not enabled").
  useEffect(() => {
    if (!hasSupabaseConfig) return undefined;
    let alive = true;
    fetchAuthProviderSettings().then((settings) => {
      if (alive) setGoogleAvailable(Boolean(settings?.google));
    });
    return () => { alive = false; };
  }, []);

  // Surface OAuth callback errors inside the app instead of failing silently.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const search = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams((window.location.hash || "").replace(/^#/, ""));
    const rawErr =
      search.get("error_description") ||
      search.get("error") ||
      hashParams.get("error_description") ||
      hashParams.get("error");
    if (!rawErr) return;
    setError(authErrorMessage(rawErr));
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("error");
    cleanUrl.searchParams.delete("error_code");
    cleanUrl.searchParams.delete("error_description");
    if (hashParams.has("error") || hashParams.has("error_description")) {
      cleanUrl.hash = "";
    }
    window.history.replaceState({}, "", cleanUrl.toString());
  }, []);

  // Invitation links (?group=…): say which group invited you before you create the account.
  useEffect(() => {
    const groupId = invitedGroupId();
    if (!groupId) return;
    try { window.sessionStorage.setItem("f5_invited_group_id", groupId); } catch {}
    if (!hasSupabaseConfig) return;
    api.searchGroups(groupId)
      .then((rows) => {
        const g = (rows || []).find((r) => r.id === groupId);
        setInvite(g ? { name: g.name || "un grupo de fútbol" } : { invalid: true });
      })
      // Signed-out visitors cannot look the group up (the search requires a session): show the
      // invitation without the name; an invalid link is explained right after signing in.
      .catch(() => setInvite({ generic: true }));
  }, []);

  async function requestReset(event) {
    event.preventDefault();
    setNotice(""); setError("");
    if (!email.trim()) { setError("Escribe el email de tu cuenta."); return; }
    setSubmitting(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/login`,
      });
      if (resetError) throw resetError;
      // Same message whether or not the email has an account (no account discovery).
      setNotice("Si ese email tiene una cuenta, te enviamos un enlace para crear una contraseña nueva. Revisa tu correo (y la carpeta de spam).");
    } catch (authError) {
      setError(authErrorMessage(authError));
    } finally {
      setSubmitting(false);
    }
  }

  function currentRedirectUrl() {
    if (typeof window === "undefined") return undefined;
    const redirectUrl = new URL(window.location.href);
    redirectUrl.hash = "";
    // Preserve organizer/player intent across email confirmation or OAuth on another device.
    if (isSignup && !invite && intent && !redirectUrl.searchParams.get("perfil")) {
      redirectUrl.searchParams.set("perfil", intent);
    }
    return redirectUrl.toString();
  }

  async function signInWithGoogle() {
    setNotice("");
    setError("");
    if (!googleAvailable) {
      setError(authErrorMessage("provider is not enabled"));
      return;
    }
    setSubmitting(true);
    if (isSignup) setOnboardingIntent(intent);

    try {
      const { error: googleError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: currentRedirectUrl(), // preserve /proof, ?group=, ?match= and ?perfil= params
          queryParams: {
            prompt: "select_account",
          },
        },
      });

      if (googleError) throw googleError;
    } catch (authError) {
      setError(authErrorMessage(authError));
      setSubmitting(false);
    }
  }

  async function resendConfirmationEmail() {
    if (!email.trim()) {
      setError("Escribe tu email para reenviar la confirmación.");
      return;
    }

    setResendingEmail(true);
    setError("");
    setNotice("");

    try {
      const { error: resendError } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
      });

      if (resendError) throw resendError;

      setNotice("Te reenviamos el email de confirmación. Revisa tu correo.");
    } catch (authError) {
      setError(authErrorMessage(authError));
    } finally {
      setResendingEmail(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setNotice("");
    setError("");

    if (!email.trim()) {
      setError("El email es obligatorio.");
      return;
    }

    if (password.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    setSubmitting(true);

    try {
      if (isSignup) {
        setOnboardingIntent(intent);
        const { data, error: signupError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: currentRedirectUrl(),
          },
        });

        if (signupError) throw signupError;

        // Check if email confirmation is required
        if (data?.user?.identities?.length === 0) {
          setError("Ya existe una cuenta con este email. Intenta iniciar sesión.");
        } else if (data?.user?.confirmed_at || data?.user?.email_confirmed_at) {
          track(
            "signup_complete",
            { has_invite: Boolean(invite), mode: "auto_confirmed", user_intent: intent },
            { dedupe: data?.user?.id ? `user:${data.user.id}` : "milestone" },
          );
          setNotice("Cuenta creada. Ya puedes empezar a usar F5 Manager.");
        } else {
          // Email confirmation still pending: record signup requested, NOT signup_complete.
          // signup_complete fires once the user confirms and signs in (deduplicated per user).
          track(
            "signup_start",
            { step: "email_requested", has_invite: Boolean(invite), mode: "email_confirm", user_intent: intent },
            { dedupe: "session" },
          );
          setNotice(
            "Cuenta creada. Revisa tu correo y confirma tu email. Si no lo encuentras, revisa spam o pide que lo reenviemos.",
          );
        }
      } else {
        const { error: loginError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (loginError) {
          if (loginError.message.includes("Email not confirmed")) {
            setError(
              "Tu email no está confirmado. Revisa tu correo o pide que reenviemos la confirmación.",
            );
          } else {
            throw loginError;
          }
        }
      }
    } catch (authError) {
      setError(authErrorMessage(authError));
    } finally {
      setSubmitting(false);
    }
  }

  const demoOnly = !hasSupabaseConfig;
  const title = import.meta.env.DEV && demoOnly
    ? "Modo demo"
    : isReset ? "Recupera tu acceso" : isSignup ? "Crea tu cuenta" : "Inicia sesión";
  const eyebrow = isReset ? "Contraseña" : isSignup ? (intent === "player" ? "Jugador · gratis" : "Organizador") : "Bienvenido de vuelta";
  const lede = isReset
    ? "Te enviaremos un enlace a tu correo para crear una contraseña nueva."
    : isSignup
      ? (invite
        ? null
        : intent === "player"
          ? "Gratis para siempre: confirma tu asistencia, mira los equipos y sigue tus estadísticas."
          : "Arma tu grupo en minutos: partidos, confirmaciones, equipos y cobros en un solo lugar.")
      : "Entra para confirmar asistencia, ver los equipos y organizar tu grupo.";

  function switchMode(next) {
    setMode(next);
    setNotice("");
    setError("");
  }

  return (
    <AuthLayout view={isReset ? "reset" : isSignup ? "signup" : "login"} eyebrow={eyebrow} title={title} lede={lede}>
      {invite?.name && (
        <AuthNotice tone="success" className="auth-invite">
          <span>Te invitaron a <b>«{invite.name}»</b>. Crea tu cuenta (o entra si ya tienes una) y quedas dentro del grupo; el organizador te activa para jugar. Para jugadores es gratis.</span>
        </AuthNotice>
      )}
      {invite?.generic && (
        <AuthNotice tone="success" className="auth-invite">
          Te invitaron a un grupo de F5 Manager. Crea tu cuenta (o entra si ya tienes una) y quedas dentro del grupo; el organizador te activa para jugar. Para jugadores es gratis.
        </AuthNotice>
      )}
      {invite?.invalid && (
        <AuthNotice tone="error" className="auth-invite">
          Este enlace de invitación no es válido o el grupo ya no existe. Pide al organizador un enlace nuevo. Igual puedes crear tu cuenta.
        </AuthNotice>
      )}

      {demoOnly ? (
        <>
          <AuthNotice tone="info">
            <b>Base de datos desconectada.</b>{" "}
            {import.meta.env.DEV ? "Puedes explorar la aplicación con datos locales." : "El inicio de sesión no está disponible en este momento. Intenta de nuevo en unos minutos."}
          </AuthNotice>
          {import.meta.env.DEV && onMockLogin && (
            <AuthSubmit type="button" onClick={onMockLogin}>Iniciar demostración local</AuthSubmit>
          )}
        </>
      ) : (
        <>
          {!isReset && (
            <div className="f5a-tabs" role="group" aria-label="Elegir acción">
              <button className={classNames(!isSignup && "is-active")} type="button" aria-pressed={!isSignup} onClick={() => switchMode("login")}>
                Entrar
              </button>
              <button className={classNames(isSignup && "is-active")} type="button" aria-pressed={isSignup} onClick={() => switchMode("signup")}>
                Crear cuenta
              </button>
            </div>
          )}

          {isSignup && !invite && (
            <fieldset className="f5a-roles">
              <legend>¿Cómo vas a usar F5 Manager?</legend>
              <label className="f5a-role" data-intent="player">
                <input type="radio" name="f5-intent" value="player" checked={intent === "player"} onChange={() => setIntent("player")} />
                <span className="f5a-role-title"><Shirt size={18} aria-hidden="true" /> Voy a jugar</span>
                <span className="f5a-role-tag">Gratis</span>
                <span className="f5a-role-desc">Me sumo a un grupo con una invitación.</span>
              </label>
              <label className="f5a-role" data-intent="organizer">
                <input type="radio" name="f5-intent" value="organizer" checked={intent === "organizer"} onChange={() => setIntent("organizer")} />
                <span className="f5a-role-title"><Megaphone size={18} aria-hidden="true" /> Organizo un grupo</span>
                <span className="f5a-role-desc">Partidos, equipos, cobros y estadísticas.</span>
              </label>
            </fieldset>
          )}

          {error && <AuthNotice tone="error">{error}</AuthNotice>}
          {notice && <AuthNotice tone="success">{notice}</AuthNotice>}

          {isReset ? (
            <form className="f5a-form auth-form" onSubmit={requestReset} noValidate>
              <label>
                Email
                <input autoComplete="email" inputMode="email" type="email" placeholder="tu@email.com" value={email} onChange={(event) => setEmail(event.target.value)} />
              </label>
              <AuthSubmit busy={submitting} busyLabel="Enviando enlace…">Enviarme el enlace</AuthSubmit>
              <button type="button" className="f5a-link" onClick={() => switchMode("login")}>Volver a iniciar sesión</button>
            </form>
          ) : (
            <>
              {googleAvailable && (
                <>
                  <AuthSubmit type="button" variant="google" busy={false} disabled={submitting} onClick={signInWithGoogle}>
                    <GoogleMark /> Continuar con Google
                  </AuthSubmit>

                  <div className="f5a-divider"><span>o con tu email</span></div>
                </>
              )}

              <form className="f5a-form auth-form" onSubmit={submit} noValidate>
                <label>
                  Email
                  <input
                    autoComplete="email"
                    inputMode="email"
                    type="email"
                    placeholder="tu@email.com"
                    value={email}
                    aria-invalid={error && !email.trim() ? "true" : undefined}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                <label>
                  Contraseña
                  <input
                    autoComplete={isSignup ? "new-password" : "current-password"}
                    type="password"
                    placeholder={isSignup ? "Mínimo 6 caracteres" : "Tu contraseña"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </label>
                <AuthSubmit busy={submitting} busyLabel={isSignup ? "Creando tu cuenta…" : "Entrando…"}>
                  {isSignup ? "Crear mi cuenta" : "Entrar"}
                </AuthSubmit>
                {!isSignup && (
                  <button type="button" className="f5a-link" onClick={() => switchMode("reset")}>
                    ¿Olvidaste tu contraseña?
                  </button>
                )}
              </form>

              {mode === "login" && (
                <button className="f5a-link is-muted resend-button" disabled={resendingEmail} type="button" onClick={resendConfirmationEmail}>
                  {resendingEmail ? "Reenviando…" : "¿No te llegó el email de confirmación? Reenviar"}
                </button>
              )}

              {isSignup && (
                <p className="f5a-legal">
                  Al crear tu cuenta aceptas los <a href="/terminos" target="_blank" rel="noopener">Términos</a> y la <a href="/privacidad" target="_blank" rel="noopener">Política de privacidad</a>.
                </p>
              )}
            </>
          )}

          {import.meta.env.DEV && onMockLogin && (
            <div className="f5a-dev">
              Entorno local detectado
              <AuthSubmit type="button" variant="ghost" onClick={onMockLogin}>Entrar en modo demo</AuthSubmit>
            </div>
          )}
        </>
      )}
    </AuthLayout>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
