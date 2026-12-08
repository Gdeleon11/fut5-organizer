import { useEffect, useState } from "react";
import { Minus, Plus, Sparkles } from "lucide-react";
import Avatar from "../components/Avatar.jsx";
import FifaCard from "../components/FifaCard.jsx";
import PlayerBadge from "../components/PlayerBadge.jsx";
import { AuthLayout, AuthNotice, AuthSubmit } from "../components/auth/AuthLayout.jsx";
import { POSITION_OPTIONS, emptyProfileForm } from "../constants.js";
import { getOnboardingIntent } from "../onboardingIntent.js";
import {
  POSITIONS,
  STYLE_KEYS,
  STYLE_POINTS,
  adjustPoint,
  starterStyle,
  usedPoints,
  validateStyle,
} from "../players/playerStyle.js";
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
  // Guided sports identity (mode === "complete"): optional 10-point self-declared style
  const [includeStyle, setIncludeStyle] = useState(true);
  const [styleTouched, setStyleTouched] = useState(false);
  const [styleDraft, setStyleDraft] = useState(() => ({
    secondary_position: null,
    ...starterStyle(initialProfile?.preferred_position || "Flexible"),
  }));
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isComplete = mode === "complete";
  const isPlayerIntent = isComplete && getOnboardingIntent() === "player";
  const pointsLeft = STYLE_POINTS - usedPoints(styleDraft);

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

  function selectPosition(positionId) {
    updateForm({ preferred_position: positionId });
    if (!styleTouched) {
      setStyleDraft((current) => ({
        ...current,
        secondary_position: current.secondary_position === positionId && positionId !== "Flexible"
          ? null
          : current.secondary_position,
        ...starterStyle(positionId),
      }));
    } else if (styleDraft.secondary_position === positionId && positionId !== "Flexible") {
      setStyleDraft((current) => ({ ...current, secondary_position: null }));
    }
  }

  function stepStyle(key, delta) {
    setStyleTouched(true);
    setStyleDraft((current) => adjustPoint(current, key, delta));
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

    let stylePayload = null;
    if (isComplete && includeStyle) {
      const styleErr = validateStyle(styleDraft, form.preferred_position || "Flexible");
      if (styleErr) {
        setFormError(styleErr);
        return;
      }
      stylePayload = {
        secondary_position: styleDraft.secondary_position || null,
        attack: styleDraft.attack,
        defense: styleDraft.defense,
        passing: styleDraft.passing,
        pace: styleDraft.pace,
        goalkeeping: styleDraft.goalkeeping,
      };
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
        stylePayload,
      );
    } catch (err) {
      setFormError(err?.message || "No se pudo guardar tu perfil. Intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  if (isComplete) {
    const previewProfile = {
      ...initialProfile,
      full_name: form.full_name.trim() || "Tu nombre",
      nickname: form.nickname.trim() || null,
      preferred_position: form.preferred_position || "Flexible",
      avatar_url: avatarPreview || null,
    };

    return (
      <AuthLayout
        view="profile"
        wide
        eyebrow="Identidad deportiva"
        title="Arma tu carta de jugador"
        lede="Elige tu nombre, posición y cómo juegas. Tus cualidades son autodeclaradas, opcionales y puedes editarlas después desde Mi FIFA."
        points={
          isPlayerIntent
            ? [
                "Confirma asistencia en un toque",
                "Tu carta evoluciona con partidos y logros reales",
                "Gratis para jugadores, siempre",
              ]
            : [
                "Crea tu grupo en menos de un minuto",
                "Comparte el enlace por WhatsApp con tus jugadores",
                "Organiza partidos, equipos parejos y cobros",
              ]
        }
      >
        {formError && <AuthNotice tone="error">{formError}</AuthNotice>}
        <div className="f5a-profile-grid">
          <form className="f5a-form auth-form" onSubmit={submit} noValidate>
            <div className="f5a-two-col">
              <label>
                Nombre completo
                <input
                  autoComplete="name"
                  autoFocus
                  placeholder="Ej. Carlos Mendoza"
                  value={form.full_name}
                  aria-invalid={formError && !form.full_name.trim() ? "true" : undefined}
                  onChange={(event) => updateForm({ full_name: event.target.value })}
                />
              </label>
              <label>
                Apodo <span className="f5a-opt-tag">(opcional)</span>
                <input
                  placeholder="Ej. Carlitos"
                  value={form.nickname}
                  onChange={(event) => updateForm({ nickname: event.target.value })}
                />
              </label>
            </div>

            <fieldset className="f5a-pos-fieldset">
              <legend>¿En qué posición prefieres jugar?</legend>
              <div className="f5a-pos-pills" role="radiogroup" aria-label="Posición preferida">
                {POSITIONS.map((pos) => {
                  const active = form.preferred_position === pos.id;
                  return (
                    <button
                      key={pos.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`f5a-pos-pill${active ? " is-active" : ""}`}
                      onClick={() => selectPosition(pos.id)}
                    >
                      <span className="f5a-pos-short">{pos.short}</span>
                      <span>{pos.label}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <section className="f5a-style-box" aria-labelledby="f5a-style-title">
              <div className="f5a-style-head">
                <div>
                  <h2 id="f5a-style-title"><Sparkles size={15} aria-hidden="true" /> Tus cualidades <span className="f5a-style-badge">Autodeclarado</span></h2>
                  <p className="f5a-hint">
                    Ayuda a armar equipos parejos al inicio. No cambia tu rating oficial ni tus estadísticas.
                  </p>
                </div>
                <button
                  type="button"
                  className="f5a-link is-muted"
                  onClick={() => setIncludeStyle((v) => !v)}
                >
                  {includeStyle ? "Omitir por ahora" : "Configurar cualidades"}
                </button>
              </div>

              {includeStyle ? (
                <div className="f5a-style-body">
                  <div className="f5a-points-bar">
                    <span>Reparte {STYLE_POINTS} puntos</span>
                    <strong className={pointsLeft === 0 ? "is-ok" : "is-warn"} aria-live="polite">
                      {pointsLeft === 0 ? "10 / 10 listo" : `Quedan ${pointsLeft}`}
                    </strong>
                  </div>
                  <div className="f5a-style-rows">
                    {STYLE_KEYS.map(({ key, label, hint }) => (
                      <div className="f5a-style-row" key={key}>
                        <span className="f5a-style-label">
                          <b>{label}</b>
                          <small>{hint}</small>
                        </span>
                        <span className="f5a-stepper" role="group" aria-label={label}>
                          <button
                            type="button"
                            aria-label={`Restar a ${label}`}
                            onClick={() => stepStyle(key, -1)}
                            disabled={!styleDraft[key]}
                          >
                            <Minus size={14} aria-hidden="true" />
                          </button>
                          <b>{styleDraft[key] || 0}</b>
                          <button
                            type="button"
                            aria-label={`Sumar a ${label}`}
                            onClick={() => stepStyle(key, 1)}
                            disabled={pointsLeft <= 0}
                          >
                            <Plus size={14} aria-hidden="true" />
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="f5a-hint">
                  Omitido por ahora. Podrás definir tus cualidades cuando quieras desde Mi FIFA.
                </p>
              )}
            </section>

            <label className="f5a-avatar-row">
              <Avatar
                profile={{ ...initialProfile, full_name: previewProfile.full_name, avatar_url: avatarPreview }}
                size="md"
              />
              <span className="f5a-avatar-meta">
                <strong>Foto de perfil (opcional)</strong>
                <small>Puedes subirla ahora o agregarla después.</small>
                <input accept="image/*" type="file" onChange={updateAvatar} />
              </span>
            </label>

            <div className="f5a-actions-row">
              <AuthSubmit busy={saving} busyLabel="Guardando tu carta…" disabled={includeStyle && pointsLeft !== 0}>
                {isPlayerIntent ? "Guardar y entrar" : "Guardar y continuar a mi grupo"}
              </AuthSubmit>
              {onSignOut && (
                <button className="f5a-link is-muted" type="button" onClick={onSignOut}>
                  Cerrar sesión
                </button>
              )}
            </div>
          </form>

          <aside className="f5a-card-preview" aria-label="Vista previa de tu carta inicial">
            <span className="f5a-preview-label">Tu carta inicial</span>
            <FifaCard
              profile={previewProfile}
              ratingObj={null}
              playerSkills={[]}
              matchStats={[]}
            />
            <p className="f5a-preview-note">
              Sin partidos aún · Tu rating oficial y logros se desbloquean al jugar con tu grupo.
            </p>
          </aside>
        </div>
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
