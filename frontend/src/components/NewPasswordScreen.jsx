import { useState } from "react";
import { supabase } from "../supabaseClient.js";
import { authErrorMessage } from "../authMessages.js";
import { AuthLayout, AuthNotice, AuthSubmit } from "./auth/AuthLayout.jsx";

/** Shown after opening the "recover password" email link (Supabase PASSWORD_RECOVERY session). */
export default function NewPasswordScreen({ onDone }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (password.length < 6) { setError("La contraseña debe tener al menos 6 caracteres."); return; }
    if (password !== confirm) { setError("Las contraseñas no coinciden."); return; }
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) throw err;
      onDone?.();
    } catch (err) {
      setError(authErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      view="new-password"
      eyebrow="Recuperación"
      title="Nueva contraseña"
      lede="Elige una contraseña nueva para tu cuenta. Después entras directo a tus partidos."
    >
      {error && <AuthNotice tone="error">{error}</AuthNotice>}
      <form className="f5a-form auth-form" onSubmit={submit} noValidate>
        <label>
          Contraseña nueva
          <input autoComplete="new-password" type="password" placeholder="Mínimo 6 caracteres" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label>
          Repítela
          <input autoComplete="new-password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        <AuthSubmit busy={busy} busyLabel="Guardando…">Guardar y entrar</AuthSubmit>
      </form>
    </AuthLayout>
  );
}
