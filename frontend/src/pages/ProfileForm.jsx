import { useEffect, useState } from "react";
import Avatar from "../components/Avatar.jsx";
import PlayerBadge from "../components/PlayerBadge.jsx";
import { AuthLayout, AuthNotice, AuthSubmit } from "../components/auth/AuthLayout.jsx";
import { POSITION_OPTIONS, emptyProfileForm } from "../constants.js";
import { getOnboardingIntent } from "../onboardingIntent.js";
import { positionLabel } from "../utils.js";

export default function ProfileForm({ initialProfile, mode, onSave, onSignOut, onDeleteAccount, ratingMap }) {
  const [form, setForm] = useState({
    ...emptyProfileForm,
    full_name: initialProfile?.full_name || "",
    nickname: initialProfile?.nickname || "",
    phone: initialProfile?.phone || "",
    preferred_position: initialProfile?.preferred_position || "Flexible",
  });
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(
    initialProfile?.avatar_url || "",
  );
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isComplete = mode === "complete";
  const isPlayerIntent = isComplete && getOnboardingIntent() === "player";

  useEffect(() => {
    setAvatarPreview(initialProfile?.avatar_url || "");
  }, [initialProfile?.avatar_url]);

  useEffect(() => {
    return () => {
      if (avatarPreview.startsWith("blob:")) {
        URL.revokeObjectURL(avatarPreview);
      }
    };
  }, [avatarPreview]);

  function updateForm(patch) {
    setForm((current) => ({ ...current, ...patch }));
  }

  function updateAvatar(event) {
    const file = event.target.files?.[0] || null;

    setAvatarFile(file);
    setAvatarPreview((current) => {
      if (current.startsWith("blob:")) URL.revokeObjectURL(current);
      return file ? URL.createObjectURL(file) : initialProfile?.avatar_url || "";
    });
  }

  async function submit(event) {
    event.preventDefault();
    setFormError("");

    if (!form.full_name.trim()) {
      setFormError("Escribe tu nombre para continuar.");
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          full_name: form.full_name.trim(),
          nickname: form.nickname.trim() || null,
          phone: form.phone.trim() || null,
          preferred_position: form.preferred_position || "Flexible",
        },
        avatarFile,
      );
    } catch (err) {
      setFormError(err?.message || "No se pudo guardar tu perfil. Intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  if (isComplete) {
    return (
      <AuthLayout
        view="profile"
        eyebrow="Primer ingreso"
        title="¿Cómo te llamas?"
        lede="Solo necesitamos tu nombre para entrar. Foto, apodo, teléfono y posición puedes agregarlos después desde tu perfil."
        points={
          isPlayerIntent
            ? [
                "Confirma asistencia en un toque",
                "Consulta equipos, cancha y horario",
                "Gratis para jugadores, siempre",
              ]
            : [
                "Crea tu grupo en menos de un minuto",
                "Comparte el enlace por WhatsApp con tus jugadores",
                "Organiza partidos, equipos y cobros en un solo lugar",
              ]
        }
      >
        {formError && <AuthNotice tone="error">{formError}</AuthNotice>}
        <form className="f5a-form auth-form" onSubmit={submit} noValidate>
          <label>
            Nombre completo
            <input
              autoComplete="name"
              autoFocus
              placeholder="Ej. Carlos Mendoza"
              value={form.full_name}
              onChange={(event) => updateForm({ full_name: event.target.value })}
            />
          </label>

          <details className="f5a-optional">
            <summary>Agregar datos opcionales ahora (foto, apodo, teléfono, posición)</summary>
            <div className="f5a-optional-body">
              <label className="f5a-avatar-row">
                <Avatar
                  profile={{ ...initialProfile, avatar_url: avatarPreview }}
                  size="lg"
                />
                <span className="f5a-avatar-meta">
                  <strong>Foto de perfil</strong>
                  <small>Puedes subirla ahora o cambiarla después.</small>
                  <input accept="image/*" type="file" onChange={updateAvatar} />
                </span>
              </label>
              <label>
                Apodo (opcional)
                <input
                  placeholder="Ej. Carlitos"
                  value={form.nickname}
                  onChange={(event) => updateForm({ nickname: event.target.value })}
                />
              </label>
              <label>
                Teléfono (opcional)
                <input
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder="Ej. +502 5555-5555"
                  value={form.phone}
                  onChange={(event) => updateForm({ phone: event.target.value })}
                />
              </label>
              <label>
                Posición preferida (opcional)
                <select
                  value={form.preferred_position}
                  onChange={(event) =>
                    updateForm({ preferred_position: event.target.value })
                  }
                >
                  {POSITION_OPTIONS.map((position) => (
                    <option key={position} value={position}>
                      {positionLabel(position)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </details>

          <div className="f5a-actions-row">
            <AuthSubmit busy={saving} busyLabel="Guardando…">
              {isPlayerIntent ? "Continuar" : "Continuar a mi grupo"}
            </AuthSubmit>
            {onSignOut && (
              <button className="f5a-link is-muted" type="button" onClick={onSignOut}>
                Cerrar sesión
              </button>
            )}
          </div>
        </form>
      </AuthLayout>
    );
  }

  return (
    <section className="panel auth-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Mi perfil</p>
          <h1>Editar perfil</h1>
        </div>
      </div>
      <form className="form-grid auth-form" onSubmit={submit} noValidate>
        {formError && <p className="form-message" role="alert">{formError}</p>}
        <label className="avatar-upload">
          <Avatar
            profile={{ ...initialProfile, avatar_url: avatarPreview }}
            size="lg"
          />
          <span>
            Foto de perfil
            <small>Solo tú puedes cambiar tu foto.</small>
            <input accept="image/*" type="file" onChange={updateAvatar} />
          </span>
        </label>
        {ratingMap && (
          <div className="profile-badge-row">
            <PlayerBadge rating={ratingMap.get(initialProfile?.id)} />
          </div>
        )}
        <label>
          Nombre completo
          <input
            value={form.full_name}
            onChange={(event) => updateForm({ full_name: event.target.value })}
          />
        </label>
        <label>
          Apodo (opcional)
          <input
            placeholder="Opcional"
            value={form.nickname}
            onChange={(event) => updateForm({ nickname: event.target.value })}
          />
        </label>
        <label>
          Teléfono (opcional)
          <input
            autoComplete="tel"
            inputMode="tel"
            placeholder="Opcional"
            value={form.phone}
            onChange={(event) => updateForm({ phone: event.target.value })}
          />
        </label>
        <label>
          Posición preferida
          <select
            value={form.preferred_position}
            onChange={(event) =>
              updateForm({ preferred_position: event.target.value })
            }
          >
            {POSITION_OPTIONS.map((position) => (
              <option key={position} value={position}>
                {positionLabel(position)}
              </option>
            ))}
          </select>
        </label>
        <button className="md-btn md-btn-accent" type="submit" disabled={saving}>
          {saving ? "Guardando…" : "Guardar perfil"}
        </button>
        {onSignOut && (
          <button className="md-btn md-btn-ghost" type="button" onClick={onSignOut}>
            Cerrar sesión
          </button>
        )}
      </form>

      {onDeleteAccount && (
        <div className="danger-zone">
          <p className="eyebrow" style={{ color: "var(--red)" }}>Zona de peligro</p>
          {!confirmDelete ? (
            <button
              className="secondary-button remove-btn"
              type="button"
              onClick={() => setConfirmDelete(true)}
            >
              Eliminar mi cuenta
            </button>
          ) : (
            <div className="confirm-remove">
              <small>
                Esto borra tu perfil, historial y membresías permanentemente. No se puede deshacer.
              </small>
              <div className="button-row">
                <button
                  className="danger-button"
                  type="button"
                  onClick={onDeleteAccount}
                >
                  Sí, eliminar todo
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
