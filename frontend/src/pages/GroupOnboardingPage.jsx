import { Radar, Search, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "../api.js";
import { AuthLayout, AuthNotice, AuthSubmit } from "../components/auth/AuthLayout.jsx";
import { getOnboardingIntent } from "../onboardingIntent.js";

function extractGroupQuery(value) {
  const raw = value.trim();
  if (!raw) return "";

  try {
    const url = new URL(raw);
    return url.searchParams.get("group") || raw;
  } catch {
    return raw;
  }
}

const PROMO_STORAGE_KEY = "fut5_promo_code";

export default function GroupOnboardingPage({ onCreateGroup, onJoinGroup, onOpenRadar }) {
  const [groupName, setGroupName] = useState("");
  const [promoCode, setPromoCode] = useState(() => {
    try {
      return localStorage.getItem(PROMO_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [searchText, setSearchText] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [joiningId, setJoiningId] = useState("");
  const [formError, setFormError] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  // El recorrido elegido al registrarse decide qué camino se muestra primero.
  const [intent] = useState(() => getOnboardingIntent() || "organizer");
  const isPlayer = intent === "player";

  const normalizedSearch = useMemo(() => extractGroupQuery(searchText), [searchText]);

  async function submitCreate(event) {
    event.preventDefault();
    setFormError("");

    if (!groupName.trim()) {
      setFormError("Escribe el nombre de tu grupo de fútbol.");
      return;
    }

    setRedeeming(true);
    try {
      await onCreateGroup(groupName.trim(), promoCode.trim().toUpperCase() || null);
      // El código ya se consumió al crear el grupo: no volver a ofrecerlo.
      try { localStorage.removeItem(PROMO_STORAGE_KEY); } catch {}
      setPromoCode("");
    } catch (err) {
      setFormError(err.message || "No se pudo crear el grupo con el código promocional.");
    } finally {
      setRedeeming(false);
    }
  }

  async function submitSearch(event) {
    event.preventDefault();
    setFormError("");

    if (!normalizedSearch) {
      setFormError("Pega el enlace de invitación, el ID o el nombre del grupo.");
      return;
    }

    setSearching(true);
    try {
      const rows = await api.searchGroups(normalizedSearch);
      setResults(rows);
      if (rows.length === 0) {
        setFormError("No encontramos grupos con esa búsqueda. Revisa el enlace o pide al organizador que te invite.");
      }
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSearching(false);
    }
  }

  async function join(groupId) {
    setJoiningId(groupId);
    setFormError("");
    try {
      await onJoinGroup(groupId);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setJoiningId("");
    }
  }

  const createPath = (
    <section key="create" className={`f5a-path ${isPlayer ? "" : "is-primary"}`} aria-labelledby="ob-create" data-path="create">
      <h2 id="ob-create"><UsersRound aria-hidden="true" size={22} /> Crear mi grupo</h2>
      <p>Para quien organiza: jugadores, partidos, equipos y cobros en un solo lugar.</p>
      <form className="f5a-form" onSubmit={submitCreate} noValidate>
        <label>
          Nombre del grupo
          <input placeholder="Ej. Fútbol de los miércoles" value={groupName} onChange={(event) => setGroupName(event.target.value)} />
        </label>
        <label>
          Código promocional (opcional)
          <input
            placeholder="Ej. F5-AMIGO30"
            value={promoCode}
            autoCapitalize="characters"
            onChange={(e) => setPromoCode(e.target.value.trim().toUpperCase())}
          />
          <span className="f5a-hint">30 días gratis en plan BASIC · 1 sola redención · sin tarjeta · sin renovación automática</span>
        </label>
        <AuthSubmit busy={redeeming} busyLabel={promoCode ? "Creando y aplicando código…" : "Creando tu grupo…"} variant={isPlayer ? "ghost" : "primary"}>
          Crear grupo
        </AuthSubmit>
      </form>
    </section>
  );

  const joinPath = (
    <section key="join" className={`f5a-path ${isPlayer ? "is-primary" : ""}`} aria-labelledby="ob-search" data-path="join">
      <h2 id="ob-search"><Search aria-hidden="true" size={22} /> Unirme a un grupo</h2>
      <p>Para jugadores, gratis. Pega el enlace de invitación o busca por nombre; el organizador te activa para jugar.</p>
      <form className="f5a-form" onSubmit={submitSearch} noValidate>
        <label>
          Enlace, ID o nombre
          <input placeholder="https://f5manager.lat/…?group=…" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
        </label>
        <AuthSubmit busy={searching} busyLabel="Buscando…" variant={isPlayer ? "primary" : "ghost"}>Buscar grupo</AuthSubmit>
      </form>
      {results.length > 0 && (
        <div>
          {results.map((group) => (
            <div className="f5a-result" key={group.id}>
              <span><b>{group.name || "Grupo de fútbol"}</b><small>{group.description || "Grupo existente"}</small></span>
              <AuthSubmit type="button" variant="ghost" busy={joiningId === group.id} busyLabel="Uniendo…" onClick={() => join(group.id)}>
                Unirme
              </AuthSubmit>
            </div>
          ))}
        </div>
      )}
      {onOpenRadar && (
        <button type="button" className="f5a-link" onClick={onOpenRadar}>
          <Radar size={15} aria-hidden="true" style={{ verticalAlign: "-2px", marginRight: 4 }} />
          ¿Solo quieres jugar? Busca partidos abiertos en Radar
        </button>
      )}
    </section>
  );

  return (
    <AuthLayout
      view="onboarding"
      wide
      eyebrow={isPlayer ? "Bienvenido, jugador" : "Bienvenido a F5 Manager"}
      title={isPlayer ? "Encuentra tu grupo" : "Crea tu grupo de fútbol"}
      lede={isPlayer
        ? "Entra con la invitación de tu organizador. Jugar en F5 Manager es gratis."
        : "Pon nombre a tu grupo y empieza a organizar sin perseguir a nadie. Si te invitaron, únete a un grupo existente."}
    >
      {formError && <AuthNotice tone="error">{formError}</AuthNotice>}
      <div className="f5a-paths" aria-label="Elegir grupo">
        {isPlayer ? [joinPath, createPath] : [createPath, joinPath]}
      </div>
    </AuthLayout>
  );
}
