import { lazy, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, CalendarHeart, Home, Users, CreditCard, Shield, Trophy, UserCircle, BookOpen, Palette, Radar as RadarIcon } from "lucide-react";
import { api } from "./api.js";
import SectionHero from "./components/SectionHero.jsx";
import { rolePageDecision } from "./routing/roleGate.js";
import StartupState from "./components/StartupState.jsx";
import NewPasswordScreen from "./components/NewPasswordScreen.jsx";
import { matchCapacity } from "./matchday/matchdayModel.js";
import AdBanner from "./components/AdBanner.jsx";
import GroupBillingPanel from "./components/GroupBillingPanel.jsx";

// Pilot gate (UI). Mirrors BILLING_PILOT_GROUP_IDS on the server, which is the
// real enforcement. Unset = visible (Preview/Sandbox), "*" = everyone.
const BILLING_PILOT = String(import.meta.env.VITE_BILLING_PILOT_GROUP_IDS || "").trim();
function billingVisibleForGroup(groupId) {
  if (!BILLING_PILOT || BILLING_PILOT === "*") return true;
  return BILLING_PILOT.split(",").map((v) => v.trim().toLowerCase()).includes(String(groupId).toLowerCase());
}

const PostMatchSurveyModal = lazy(() => import("./components/PostMatchSurveyModal.jsx"));
const AuthScreen = lazy(() => import("./pages/AuthScreen.jsx"));
const GroupOnboardingPage = lazy(() => import("./pages/GroupOnboardingPage.jsx"));
const GroupsPage = lazy(() => import("./pages/GroupsPage.jsx"));
const MatchDetail = lazy(() => import("./pages/MatchDetail.jsx"));
const MatchesPage = lazy(() => import("./pages/MatchesPage.jsx"));
const ProofUploadPage = lazy(() => import("./pages/ProofUploadPage.jsx"));
const GuestRegisterPage = lazy(() => import("./pages/GuestRegisterPage.jsx"));
const CourtReservationPage = lazy(() => import("./pages/CourtReservationPage.jsx"));
const ReservePage = lazy(() => import("./pages/ReservePage.jsx"));
const SimPage = lazy(() => import("./pages/SimPage.jsx"));
const TeamPage = lazy(() => import("./pages/TeamPage.jsx"));
const TournamentPage = lazy(() => import("./pages/TournamentPage.jsx"));
const RadarPage = lazy(() => import("./pages/RadarPage.jsx"));
const RadarAdminPanel = lazy(() => import("./components/radar/RadarAdminPanel.jsx"));
import NotificationBell from "./components/radar/NotificationBell.jsx";
const RadarSettingsCard = lazy(() => import("./components/radar/RadarSettingsCard.jsx"));
import { fillTeamProfiles, radarProfiles } from "./radar/radarModel.js";
const LeaderboardPage = lazy(() => import("./pages/LeaderboardPage.jsx"));
const CashierPage = lazy(() => import("./pages/CashierPage.jsx"));
const PlayersPage = lazy(() => import("./pages/PlayersPage.jsx"));
const MyFifaCardPage = lazy(() => import("./pages/MyFifaCardPage.jsx"));
const ProfileForm = lazy(() => import("./pages/ProfileForm.jsx"));
const AppearanceSettings = lazy(() => import("./components/AppearanceSettings.jsx"));
import LandingPage from "./pages/LandingPage.jsx";
const BlogPage = lazy(() => import("./pages/BlogPage.jsx"));
const BlogPostPage = lazy(() => import("./pages/BlogPostPage.jsx"));
const AboutPage = lazy(() => import("./pages/AboutPage.jsx"));
const FeaturesPage = lazy(() => import("./pages/FeaturesPage.jsx"));
const FaqPage = lazy(() => import("./pages/FaqPage.jsx"));
import { PrivacyPage, TermsPage, ContactPage } from "./pages/LegalPages.jsx";
const NotFoundPage = lazy(() => import("./pages/NotFoundPage.jsx"));
import { useRouteSeo } from "./seo/useRouteSeo.js";
import { hasSupabaseConfig, supabase } from "./supabaseClient.js";
import { activeReservationStatus, canUseReservationAssistant } from "./reservationAssistant.js";
import { canAccessMatch, collectGroupTags } from "./tags.js";
import { appShareUrl, classNames, displayName, formatMatchDate, groupInvitationText, profileComplete, roleLabel } from "./utils.js";
import { invitedGroupId } from "./authMessages.js";
import { getOnboardingIntent } from "./onboardingIntent.js";
import { track } from "./analytics.js";
import { calculateFifaStats } from "./components/FifaCard.jsx";
import OnboardingCards from "./components/matchday/OnboardingCards.jsx";
import { AppHeader, AppSidebar, MobileBottomNav, DevRoleBanner } from "./components/shell/index.js";
import { AppearanceScope, useAppearance } from "./appearance/AppearanceProvider.jsx";


function ConfigMissing() {
  return (
    <ShellMessage
      title="Conecta Supabase"
      message="Agrega VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY, luego reinicia Vite."
    />
  );
}

function ShellMessage({ title, message }) {
  return (
    <div className="app auth-shell">
      <section className="panel auth-panel">
        <p className="eyebrow">f5manager</p>
        <h1>{title}</h1>
        <p className="muted">{message}</p>
      </section>
    </div>
  );
}

const PAGE_PATHS = {
  matches: "/partidos",
  team: "/equipo",
  leaderboard: "/estadisticas",
  cashier: "/cobros-caja",
  profile: "/perfil",
  appearance: "/apariencia",
  groups: "/grupos",
  reservations: "/reservas",
  players: "/jugadores",
  tournaments: "/torneos",
  radar: "/radar",
  landing: "/",
  "landing-gt": "/gt",
  "landing-sv": "/sv",
  blog: "/blog",
  nosotros: "/nosotros",
  caracteristicas: "/caracteristicas",
  faq: "/faq",
  privacy: "/privacidad",
  terms: "/terminos",
  contact: "/contacto",
  auth: "/login",
};

const PATH_PAGES = Object.fromEntries(Object.entries(PAGE_PATHS).map(([page, path]) => [path, page]));

function routeFromLocation() {
  if (typeof window === "undefined") return { page: "landing", matchId: null, slug: null };

  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const matchPath = path.match(/^\/partidos\/([^/]+)$/);
  if (matchPath) {
    return { page: "match", matchId: decodeURIComponent(matchPath[1]), slug: null };
  }

  const blogPostMatch = path.match(/^\/blog\/([^/]+)$/);
  if (blogPostMatch) {
    return { page: "blog-post", matchId: null, slug: decodeURIComponent(blogPostMatch[1]) };
  }

  const legacyMappings = {
    "/multas": "cashier",
    "/cobros": "cashier",
    "/finanzas": "cashier",
    "/canchas": "reservations",
    "/simular": "matches",
    "/super-admin": "players",
    "/admin": "matches",
    "/login": "auth",
  };

  if (legacyMappings[path]) {
    return { page: legacyMappings[path], matchId: null, slug: null };
  }

  return { page: PATH_PAGES[path] || "not-found", matchId: null, slug: null };
}

function urlForPage(page, matchId, groupId) {
  const path = page === "match" && matchId
    ? `/partidos/${encodeURIComponent(matchId)}`
    : PAGE_PATHS[page] || PAGE_PATHS.matches;
  const params = new URLSearchParams();
  if (groupId) params.set("group", groupId);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export default function App() {
  const initialRoute = routeFromLocation();
  const [sessionReady, setSessionReady] = useState(!hasSupabaseConfig);
  // Opened the "recover password" email link: ask for a new password before anything else.
  const [recoveringPassword, setRecoveringPassword] = useState(false);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [memberships, setMemberships] = useState([]);
  const [activeGroupId, setActiveGroupId] = useState("");
  const [page, setPage] = useState(initialRoute.page);
  const { design: appearanceDesign } = useAppearance();
  const [selectedMatchId, setSelectedMatchId] = useState(initialRoute.matchId);
  const [selectedBlogSlug, setSelectedBlogSlug] = useState(initialRoute.slug || "");

  const currentSeoPath =
    page === "blog-post" && selectedBlogSlug
      ? `/blog/${selectedBlogSlug}`
      : PAGE_PATHS[page] || (typeof window !== "undefined" ? window.location.pathname : "/");
  useRouteSeo(currentSeoPath);
  const [matches, setMatches] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [ratings, setRatings] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [attendances, setAttendances] = useState([]);
  const [teamsByMatch, setTeamsByMatch] = useState({});
  const [fines, setFines] = useState([]);
  const [votes, setVotes] = useState([]);
  const [skills, setSkills] = useState([]);
  const [groupTagRows, setGroupTagRows] = useState([]);
  const [guests, setGuests] = useState({});
  const [settings, setSettings] = useState(null);
  const [venues, setVenues] = useState([]);
  const [matchFees, setMatchFees] = useState([]);
  const [collections, setCollections] = useState([]);
  const [matchStats, setMatchStats] = useState([]);
  const [groupExpenses, setGroupExpenses] = useState([]);
  const [simHasGeneratedTeams, setSimHasGeneratedTeams] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [demoEnabled, setIsDemoMode] = useState(false);
  const isDemoMode = import.meta.env.DEV && demoEnabled;
  // F5 Radar: Radar players' public identity (nickname/avatar) for match-level lists, and the
  // API used by Radar screens (the DEV demo swaps in an in-memory copy; never in production).
  const [radarOutsiders, setRadarOutsiders] = useState([]);
  const [radarDemoApi, setRadarDemoApi] = useState(null);
  const [radarTab, setRadarTab] = useState("near");
  // Return from Recurrente checkout (?billing=return|cancelled). Read once: the
  // URL-sync effect rewrites the query string afterwards.
  const [billingReturn] = useState(() => {
    if (typeof window === "undefined") return null;
    const v = new URLSearchParams(window.location.search).get("billing");
    return v === "return" || v === "cancelled" ? v : null;
  });
  const [groupsTab, setGroupsTab] = useState(billingReturn ? "billing" : "groups");
  const [groupPlan, setGroupPlan] = useState(null);
  // Self-declared player styles (Player Builder); empty where the table does not exist yet.
  const [playerStyles, setPlayerStyles] = useState(new Map());
  const [stylesAvailable, setStylesAvailable] = useState(false);
  const [styleTipHidden, setStyleTipHidden] = useState(() => {
    try { return localStorage.getItem("f5_style_tip_hidden") === "1"; } catch { return false; }
  });

  const [loading, setLoading] = useState(false);
  // True once the signed-in user's groups/roles have been loaded (or failed to load).
  // Role-gated pages (e.g. /torneos) must not be redirected before this, otherwise a
  // direct link or a reload bounces a super admin to /partidos.
  const [rolesResolved, setRolesResolved] = useState(false);
  // Startup phase for a signed-in user: "idle" → "profile" → "groups" → "data" → "ready",
  // or "error" (recoverable, with retry). Nothing renders the workspace before "ready".
  const [bootPhase, setBootPhase] = useState("idle");
  const [bootError, setBootError] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const mobileNavRefs = useRef({});

  const [devRoleOverride, setDevRoleOverride] = useState("");

  function loadMockData() {
    const mockProfiles = [
      { id: "e62c1146-24be-47a3-83f1-778848d7d001", full_name: "Guille de León", nickname: "Guille", preferred_position: "Forward", phone: "5555-5555", avatar_url: null, membership_is_active: true, group_tags: ["residente", "veterano"] },
      { id: "e62c1146-24be-47a3-83f1-778848d7d002", full_name: "Ale", nickname: "Ale", preferred_position: "Midfielder", phone: "5555-5555", avatar_url: null, membership_is_active: true, group_tags: ["residente"] },
      { id: "e62c1146-24be-47a3-83f1-778848d7d003", full_name: "Javi B", nickname: "Javi B", preferred_position: "Defender", phone: "5555-5555", avatar_url: null, membership_is_active: true, group_tags: ["veterano"] },
      { id: "e62c1146-24be-47a3-83f1-778848d7d004", full_name: "Darwin", nickname: "Darwin", preferred_position: "Defender", phone: "5555-5555", avatar_url: null, membership_is_active: true, group_tags: [] },
      { id: "e62c1146-24be-47a3-83f1-778848d7d005", full_name: "Ariel", nickname: "Ariel", preferred_position: "Midfielder", phone: "5555-5555", avatar_url: null, membership_is_active: true, group_tags: [] },
      { id: "e62c1146-24be-47a3-83f1-778848d7d006", full_name: "Quex", nickname: "Quex", preferred_position: "Goalkeeper", phone: "5555-5555", avatar_url: null, membership_is_active: true, group_tags: [] },
      { id: "e62c1146-24be-47a3-83f1-778848d7d007", full_name: "Solis", nickname: "Solis", preferred_position: "Midfielder", phone: "5555-5555", avatar_url: null, membership_is_active: true, group_tags: [] },
    ];

    setProfiles(mockProfiles);
    setProfile(mockProfiles[0]); // Guille
    setMemberships([
      { group_id: "e62c1146-24be-47a3-83f1-778848d7d010", role: "super_admin", is_active: true, groups: { id: "e62c1146-24be-47a3-83f1-778848d7d010", name: "Mi grupo (Local Demo)" } }
    ]);
    setActiveGroupId("e62c1146-24be-47a3-83f1-778848d7d010");
    setGroupTagRows([
      { id: "t1", name: "residente" },
      { id: "t2", name: "veterano" }
    ]);

    const mockMatches = [
      { id: "e62c1146-24be-47a3-83f1-778848d7d101", title: "Plaza 1 - Sintética", match_date: new Date().toISOString().split("T")[0], start_time: "19:00", venue: "Plaza 1 - Sintética", venue_id: "e62c1146-24be-47a3-83f1-778848d7d201", max_players: 15, status: "upcoming", allowed_tags: ["residente"] },
      { id: "e62c1146-24be-47a3-83f1-778848d7d102", title: "Plaza 3 - Domo Pro", match_date: new Date(Date.now() + 3*24*60*60*1000).toISOString().split("T")[0], start_time: "20:00", venue: "Plaza 3 - Domo Pro", venue_id: "e62c1146-24be-47a3-83f1-778848d7d202", max_players: 18, status: "upcoming", allowed_tags: ["veterano"] },
      { id: "e62c1146-24be-47a3-83f1-778848d7d103", title: "Plaza 1 - Sintética", match_date: new Date(Date.now() - 4*24*60*60*1000).toISOString().split("T")[0], start_time: "19:00", venue: "Plaza 1 - Sintética", venue_id: "e62c1146-24be-47a3-83f1-778848d7d201", max_players: 15, status: "closed" }
    ];
    setMatches(mockMatches);

    const mockAttendances = [];
    mockProfiles.slice(0, 11).forEach((p, idx) => {
      mockAttendances.push({ id: `e62c1146-24be-47a3-83f1-778848d70${idx}1`, match_id: "e62c1146-24be-47a3-83f1-778848d7d101", profile_id: p.id, status: "confirmed", checked_in: true });
    });
    mockProfiles.slice(0, 3).forEach((p, idx) => {
      mockAttendances.push({ id: `e62c1146-24be-47a3-83f1-778848d70${idx}2`, match_id: "e62c1146-24be-47a3-83f1-778848d7d102", profile_id: p.id, status: "confirmed", checked_in: false });
    });
    setAttendances(mockAttendances);

    setVenues([
      { id: "e62c1146-24be-47a3-83f1-778848d7d201", name: "Plaza 1 - Sintética", address: "Plaza San Ángel, Calzada Roosevelt Km 14, Guatemala", default_cost: 150, notes: "Techada, sintética", lat: 14.6284, lng: -90.5843 },
      { id: "e62c1146-24be-47a3-83f1-778848d7d202", name: "Plaza 3 - Domo Pro", address: "Plaza San Ángel, Calzada Roosevelt Km 14, Guatemala", default_cost: 175, notes: "Domo cerrado", lat: 14.6284, lng: -90.5843 }
    ]);

    setReservations([
      {
        id: "res-mock-1",
        group_id: "e62c1146-24be-47a3-83f1-778848d7d010",
        venue: "Plaza 1 - Sintética",
        reservation_date: new Date(Date.now() + 5*24*60*60*1000).toISOString().split("T")[0],
        reservation_time: "19:00",
        assigned_to: "e62c1146-24be-47a3-83f1-778848d7d001", // Guille
        status: "pending",
        notes: "[Tags: residente] Partido de fin de semana para residentes",
        proof_url: null,
        created_at: new Date().toISOString()
      },
      {
        id: "res-mock-2",
        group_id: "e62c1146-24be-47a3-83f1-778848d7d010",
        venue: "Plaza 3 - Domo Pro",
        reservation_date: new Date(Date.now() + 6*24*60*60*1000).toISOString().split("T")[0],
        reservation_time: "20:00",
        assigned_to: "e62c1146-24be-47a3-83f1-778848d7d002", // Ale
        status: "pending",
        notes: "Partido libre para el grupo completo",
        proof_url: null,
        created_at: new Date().toISOString()
      }
    ]);

    // ---- Datos dummy adicionales para que el demo sea 100% funcional ----
    const pid = (n) => `e62c1146-24be-47a3-83f1-778848d7d00${n}`;
    const GROUP = "e62c1146-24be-47a3-83f1-778848d7d010";
    const CLOSED_MATCH = "e62c1146-24be-47a3-83f1-778848d7d103";
    const NEXT_MATCH = "e62c1146-24be-47a3-83f1-778848d7d101";
    const receiptDemo =
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        "<svg xmlns='http://www.w3.org/2000/svg' width='320' height='420'><rect width='100%' height='100%' fill='#143d1a'/><text x='50%' y='45%' fill='#39e55a' font-size='26' font-family='sans-serif' text-anchor='middle'>Recibo Demo</text><text x='50%' y='58%' fill='#8eb896' font-size='16' font-family='sans-serif' text-anchor='middle'>Transferencia Q150.00</text></svg>",
      );

    // Ratings por posición (escala 1-5)
    const ratingDefs = {
      1: { attack_rating: 5, midfield_rating: 3, defense_rating: 2, goalkeeper_rating: 1 },
      2: { attack_rating: 3, midfield_rating: 5, defense_rating: 3, goalkeeper_rating: 1 },
      3: { attack_rating: 2, midfield_rating: 3, defense_rating: 5, goalkeeper_rating: 2 },
      4: { attack_rating: 2, midfield_rating: 3, defense_rating: 4, goalkeeper_rating: 1 },
      5: { attack_rating: 4, midfield_rating: 4, defense_rating: 2, goalkeeper_rating: 1 },
      6: { attack_rating: 1, midfield_rating: 2, defense_rating: 3, goalkeeper_rating: 5 },
      7: { attack_rating: 3, midfield_rating: 4, defense_rating: 3, goalkeeper_rating: 1 },
    };
    setRatings(
      Object.entries(ratingDefs).map(([n, r]) => {
        const avg = Math.round(
          (r.attack_rating + r.midfield_rating + r.defense_rating + r.goalkeeper_rating) / 4,
        );
        return {
          id: `rating-mock-${n}`,
          group_id: GROUP,
          profile_id: pid(n),
          rating: avg,
          ...r,
          assigned_by: pid(1),
          created_at: new Date().toISOString(),
        };
      }),
    );

    // Habilidades especiales
    setSkills([
      { id: "skill-m1", group_id: GROUP, player_id: pid(1), skill: "cannon" },
      { id: "skill-m2", group_id: GROUP, player_id: pid(1), skill: "speedy" },
      { id: "skill-m3", group_id: GROUP, player_id: pid(2), skill: "tactician" },
      { id: "skill-m4", group_id: GROUP, player_id: pid(3), skill: "shield" },
      { id: "skill-m5", group_id: GROUP, player_id: pid(5), skill: "wings" },
      { id: "skill-m6", group_id: GROUP, player_id: pid(6), skill: "goalkeeper" },
    ]);

    // Estadísticas del partido cerrado
    setMatchStats([
      { id: "stat-m1", match_id: CLOSED_MATCH, player_id: pid(1), goals: 2, assists: 1, mvp: true, clean_sheet: false },
      { id: "stat-m2", match_id: CLOSED_MATCH, player_id: pid(2), goals: 0, assists: 2, mvp: false, clean_sheet: false },
      { id: "stat-m3", match_id: CLOSED_MATCH, player_id: pid(3), goals: 0, assists: 0, mvp: false, clean_sheet: true },
      { id: "stat-m4", match_id: CLOSED_MATCH, player_id: pid(5), goals: 1, assists: 0, mvp: false, clean_sheet: false },
      { id: "stat-m5", match_id: CLOSED_MATCH, player_id: pid(6), goals: 0, assists: 0, mvp: false, clean_sheet: true },
    ]);

    // Ajustes del grupo
    setSettings({ id: "settings-mock", group_id: GROUP, late_cancel_fine_amount: 25 });

    // Cuota de cancha (con comprobantes por validar para probar botones admin)
    setMatchFees([
      {
        id: "fee-mock-1",
        match_id: CLOSED_MATCH,
        group_id: GROUP,
        total_amount: 150,
        per_player_amount: 30,
        due_before: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
        status: "open",
        match_fee_payments: [
          { id: "mfp-1", match_fee_id: "fee-mock-1", group_id: GROUP, profile_id: pid(1), status: "paid", proof_status: "approved", proof_url: receiptDemo },
          { id: "mfp-2", match_fee_id: "fee-mock-1", group_id: GROUP, profile_id: pid(2), status: "pending", proof_status: "submitted", proof_url: receiptDemo },
          { id: "mfp-3", match_fee_id: "fee-mock-1", group_id: GROUP, profile_id: pid(3), status: "pending", proof_status: "submitted", proof_url: receiptDemo },
          { id: "mfp-4", match_fee_id: "fee-mock-1", group_id: GROUP, profile_id: pid(4), status: "forgiven", proof_status: null, proof_url: null },
          { id: "mfp-5", match_fee_id: "fee-mock-1", group_id: GROUP, profile_id: pid(5), status: "pending", proof_status: null, proof_url: null },
        ],
      },
    ]);

    // Cobro grupal
    setCollections([
      {
        id: "col-mock-1",
        group_id: GROUP,
        title: "Uniformes nuevos",
        amount_per_player: 50,
        due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
        status: "open",
        collection_payments: [
          { id: "cp-1", collection_id: "col-mock-1", group_id: GROUP, profile_id: pid(1), status: "paid", proof_status: "approved", proof_url: receiptDemo },
          { id: "cp-2", collection_id: "col-mock-1", group_id: GROUP, profile_id: pid(2), status: "pending", proof_status: "submitted", proof_url: receiptDemo },
          { id: "cp-3", collection_id: "col-mock-1", group_id: GROUP, profile_id: pid(3), status: "pending", proof_status: null, proof_url: null },
          { id: "cp-4", collection_id: "col-mock-1", group_id: GROUP, profile_id: pid(4), status: "pending", proof_status: null, proof_url: null },
          { id: "cp-5", collection_id: "col-mock-1", group_id: GROUP, profile_id: pid(5), status: "pending", proof_status: null, proof_url: null },
          { id: "cp-6", collection_id: "col-mock-1", group_id: GROUP, profile_id: pid(6), status: "pending", proof_status: null, proof_url: null },
          { id: "cp-7", collection_id: "col-mock-1", group_id: GROUP, profile_id: pid(7), status: "pending", proof_status: null, proof_url: null },
        ],
      },
    ]);

    // Equipos ya generados para el próximo partido
    const teamA = [pid(1), pid(3), pid(5), pid(7)];
    const teamB = [pid(2), pid(4), pid(6)];
    const byId = Object.fromEntries(mockProfiles.map((p) => [p.id, p]));
    setTeamsByMatch({
      [NEXT_MATCH]: [
        { id: "team-mock-a", name: "Equipo Verde", color: "var(--accent)", team_members: teamA.map((id) => ({ profile_id: id, profiles: byId[id] })) },
        { id: "team-mock-b", name: "Equipo Azul", color: "#3b82f6", team_members: teamB.map((id) => ({ profile_id: id, profiles: byId[id] })) },
      ],
    });

    // Gastos de tesorería de ejemplo
    setGroupExpenses([
      { id: "exp-1", group_id: GROUP, concept: "Balones nuevos", description: "Balones nuevos", category: "balones", expense_date: new Date(Date.now() - 3 * 864e5).toISOString().split("T")[0], amount: 200, created_at: new Date().toISOString() },
      { id: "exp-2", group_id: GROUP, concept: "Petos / chalecos", description: "Petos / chalecos", category: "chalecos", expense_date: new Date(Date.now() - 12 * 864e5).toISOString().split("T")[0], amount: 120, created_at: new Date().toISOString() },
    ]);

    // Multas de ejemplo (abiertas, pagadas y perdonadas)
    const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString();
    setFines([
      { id: "fine-m1", group_id: GROUP, profile_id: pid(4), match_id: CLOSED_MATCH, reason: "no_show", amount: 25, status: "open", created_at: daysAgo(2) },
      { id: "fine-m2", group_id: GROUP, profile_id: pid(7), match_id: CLOSED_MATCH, reason: "late_cancel", amount: 25, status: "paid", created_at: daysAgo(9), profiles: { full_name: "Jugador demo 7" } },
      { id: "fine-m3", group_id: GROUP, profile_id: pid(2), reason: "late_arrival", amount: 10, status: "forgiven", created_at: daysAgo(40) },
    ]);
  }

  useEffect(() => {
    let alive = true;
    setGroupPlan(null);
    if (activeGroupId && profile?.id) {
      api.getGroupPlan(activeGroupId).then((p) => alive && setGroupPlan(p)).catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [activeGroupId, profile?.id]);

  useEffect(() => {
    if (billingReturn && profile?.id) setPage("groups");
  }, [billingReturn, profile?.id]);

  const activeMembership =
    memberships.find((m) => m.group_id === activeGroupId) || memberships[0] || null;
  const activeGroup = activeMembership?.groups || null;
  const myRole = (import.meta.env.DEV && devRoleOverride) || activeMembership?.role || "player";
  const isSuperAdmin = myRole === "super_admin";
  const isAdmin = myRole === "admin" || isSuperAdmin;
  const isActiveMember = Boolean(activeMembership?.is_active);
  const currentGroupProfile = profile
    ? (profiles || []).find((p) => p && p.id === profile.id) || profile
    : profile;
  const currentPlayer = currentGroupProfile ? { ...currentGroupProfile, is_active: isActiveMember } : currentGroupProfile;
  const groupTags = useMemo(
    () => collectGroupTags([...(profiles || []), { group_tags: (groupTagRows || []).map((tag) => tag && tag.name) }]),
    [profiles, groupTagRows],
  );
  const ratingMap = useMemo(() => api.latestRatingsByProfile(ratings), [ratings]);
  const lateCancelFineAmount = settings?.late_cancel_fine_amount ?? 25;

  const voteScoreMap = useMemo(() => {
    const map = new Map();
    (votes || []).forEach((v) => {
      if (v && !map.has(v.voted_id)) map.set(v.voted_id, { total: 0, count: 0 });
      const entry = map.get(v?.voted_id);
      if (entry && v) {
        entry.total += v.vote || 0;
        entry.count += 1;
      }
    });
    const result = new Map();
    map.forEach((val, key) => {
      result.set(key, { average: val.total / val.count, count: val.count });
    });
    return result;
  }, [votes]);

  const userVoteMap = useMemo(() => {
    const map = new Map();
    if (!profile) return map;
    votes.filter((v) => v.voter_id === profile.id).forEach((v) => {
      map.set(v.voted_id, v.vote);
    });
    return map;
  }, [votes, profile]);

  async function votePlayer(votedId, vote) {
    if (!profile || votedId === profile.id) return;
    try {
      const existing = userVoteMap.get(votedId);
      if (isDemoMode) {
        if (existing === vote) {
          setVotes((c) => c.filter((v) => !(v.voter_id === profile.id && v.voted_id === votedId)));
        } else {
          setVotes((c) => [
            ...c.filter((v) => !(v.voter_id === profile.id && v.voted_id === votedId)),
            { id: `vote-demo-${votedId}-${Date.now()}`, voter_id: profile.id, voted_id: votedId, vote },
          ]);
        }
        return;
      }
      if (existing === vote) {
        await api.removeVote(activeGroupId, profile.id, votedId);
        setVotes((c) => c.filter((v) => !(v.voter_id === profile.id && v.voted_id === votedId)));
      } else {
        const row = await api.votePlayer(activeGroupId, profile.id, votedId, vote);
        setVotes((c) => [
          ...c.filter((v) => !(v.voter_id === profile.id && v.voted_id === votedId)),
          row,
        ]);
      }
    } catch (err) { setError(err.message); }
  }

  const navItems = useMemo(() => [
    { id: "matches", label: "Partidos", mobileLabel: "Partidos", icon: <Home size={18} /> },
    { id: "reservations", label: "Reservas", mobileLabel: "Reservas", icon: <CalendarDays size={18} /> },
    { id: "cashier", label: "Cobros", mobileLabel: "Cobros", icon: <CreditCard size={18} /> },
    { id: "players", label: "Jugadores", mobileLabel: "Jugadores", icon: <Users size={18} /> },
    { id: "profile", label: "Mi FIFA", mobileLabel: "Mi FIFA", icon: <UserCircle size={18} /> },
    // On phones Radar lives in the top bar (next to the bell) so the bottom bar keeps its 5 entries.
    { id: "radar", label: "Radar", mobileLabel: "Radar", icon: <RadarIcon size={18} />, mobileHidden: true },
    // Every member can follow the group's championships (RLS already lets members read them);
    // only admins manage them inside the page.
    { id: "tournaments", label: "Torneos", mobileLabel: "Torneos", icon: <Trophy size={18} /> },
  ], [isSuperAdmin]);


  const sortedMatches = useMemo(
    () => [...matches]
      .filter((match) => canAccessMatch(match, currentPlayer, isAdmin))
      .sort((a, b) =>
        `${a.match_date} ${a.start_time}`.localeCompare(`${b.match_date} ${b.start_time}`)
      ), [matches, currentPlayer, isAdmin]
  );
  
  // Modal encuestas post partido. Surveys closed or finished in this session are tracked in state too,
  // so closing with X does not reopen the modal (localStorage alone is not re-read by the memo).
  const [dismissedSurveys, setDismissedSurveys] = useState(() => new Set());
  const pendingSurveyMatch = useMemo(() => {
    if (!profile) return null;
    const now = new Date();
    // Find closed matches that the user attended
    const surveyMatches = matches.filter(m => {
      if (m.status === "canceled") return false;
      if (m.status !== "closed" && new Date(`${m.match_date}T${m.start_time || "19:00"}`) >= now) return false;
      // Only recent matches (last 7 days) and never twice.
      if (now - new Date(`${m.match_date}T${m.start_time || "19:00"}`) > 7 * 864e5) return false;
      if (dismissedSurveys.has(m.id)) return false;
      if (localStorage.getItem(`survey_done_${m.id}`)) return false;
      const attended = attendances.some(a => a.match_id === m.id && a.profile_id === profile.id && ["confirmed", "checked_in"].includes(a.status));
      if (!attended) return false;
      const hasStats = matchStats.some(s => s.match_id === m.id && s.player_id === profile.id);
      if (hasStats) return false;
      if (localStorage.getItem(`skipped_survey_${m.id}`)) return false;
      return true;
    });
    
    // Pick the most recent one
    return surveyMatches.sort((a, b) => new Date(`${b.match_date}T${b.start_time || "19:00"}`) - new Date(`${a.match_date}T${a.start_time || "19:00"}`))[0] || null;
  }, [matches, attendances, matchStats, profile, dismissedSurveys]);
  const [activeSurveyMatch, setActiveSurveyMatch] = useState(null);
  function dismissSurvey(matchId, key) {
    try { localStorage.setItem(`${key}_${matchId}`, "1"); } catch { /* private mode: the session state still closes it */ }
    setDismissedSurveys((c) => new Set(c).add(matchId));
  }
  
  // Show modal automatically if pendingSurveyMatch changes to a non-null value, keeping it open even after stats refresh
  useEffect(() => {
    if (pendingSurveyMatch && !activeSurveyMatch) {
      setActiveSurveyMatch(pendingSurveyMatch);
    }
  }, [pendingSurveyMatch, activeSurveyMatch]);

  const upcomingMatches = useMemo(
    () => {
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      return sortedMatches.filter((m) => {
        if (m.status === "closed" || m.status === "canceled") return false;
        if (m.match_date && m.match_date < today) return false;
        return true;
      });
    },
    [sortedMatches],
  );
  // Upcoming matches an admin could open to Radar (free spots, not tag-restricted).
  const radarCandidates = useMemo(() => upcomingMatches
    .map((m) => {
      const taken = attendances.filter((a) => a.match_id === m.id && ["confirmed", "checked_in"].includes(a.status)).length
        + ((guests || {})[m.id] || []).length;
      return { ...m, free: Math.max(0, matchCapacity(m) - taken) };
    })
    .filter((m) => m.status === "upcoming" && m.free > 0 && !(m.allowed_tags || []).length), [upcomingMatches, attendances, guests]);
  const pastMatches = useMemo(
    () => {
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      return sortedMatches.filter((m) => {
        if (m.status === "closed" || m.status === "canceled") return true;
        if (m.match_date && m.match_date < today) return true;
        return false;
      }).reverse();
    },
    [sortedMatches],
  );
  const nextMatch = upcomingMatches[0] || null;
  const selectedMatch = sortedMatches.find((m) => m.id === selectedMatchId) || nextMatch;
  const myGeneratedTeamsCount = useMemo(
    () => (sortedMatches || []).reduce((count, match) => {
      const assignedTeam = ((teamsByMatch || {})[match.id] || []).some((team) =>
        (team?.team_members || []).some((member) => member?.profile_id === currentPlayer?.id),
      );
      return assignedTeam ? count + 1 : count;
    }, 0),
    [currentPlayer?.id, sortedMatches, teamsByMatch],
  );
  const profileById = useMemo(
    () => new Map((profiles || []).filter((p) => p && p.id).map((p) => [p.id, p])), [profiles]
  );
  // Radar players are not group members, so profiles RLS hides them: show "Apodo · Radar" instead.
  const radarList = useMemo(() => radarProfiles(radarOutsiders, profiles || []), [radarOutsiders, profiles]);
  const matchProfiles = useMemo(() => [...(profiles || []), ...radarList], [profiles, radarList]);
  const matchProfileById = useMemo(
    () => new Map(matchProfiles.filter((p) => p && p.id).map((p) => [p.id, p])), [matchProfiles]
  );
  const teamsView = useMemo(() => fillTeamProfiles(teamsByMatch, radarList), [teamsByMatch, radarList]);
  const radarApi = isDemoMode ? radarDemoApi : api;
  const matchGuests = guests?.[selectedMatch?.id] || [];
  const myPendingAssistedReservations = useMemo(
    () => matches.filter((match) =>
      match.reservation_owner_user_id === profile?.id
      && activeReservationStatus(match) === "pending"
      && canAccessMatch(match, currentPlayer, isAdmin)
    ),
    [matches, profile?.id, currentPlayer, isAdmin],
  );
  const clearance = useMemo(() => {
    if (!currentPlayer?.id) return { clear: true, total: 0, items: [] };
    const items = [];
    (fines || [])
      .filter((fine) => fine.profile_id === currentPlayer.id && fine.status === "open")
      .forEach((fine) => items.push({ type: "Multa", amount: Number(fine.amount || 0) }));
    (matchFees || []).forEach((fee) => {
      (fee.match_fee_payments || [])
        .filter((payment) => payment.profile_id === currentPlayer.id && payment.status === "pending")
        .forEach(() => items.push({ type: "Cancha", amount: Number(fee.per_player_amount || 0) }));
    });
    (collections || []).forEach((collection) => {
      (collection.collection_payments || [])
        .filter((payment) => payment.profile_id === currentPlayer.id && payment.status === "pending")
        .forEach(() => items.push({ type: "Colaboración", amount: Number(collection.amount_per_player || 0) }));
    });
    const total = items.reduce((sum, item) => sum + item.amount, 0);
    return { clear: items.length === 0, total, items };
  }, [collections, currentPlayer?.id, fines, matchFees]);

  useEffect(() => {
    if (selectedMatch?.id && !guests?.[selectedMatch.id]) {
      loadGuests(selectedMatch.id);
    }
  }, [selectedMatch?.id, guests]);

  useEffect(() => {
    if (page !== "sim") setSimHasGeneratedTeams(false);
  }, [page]);

  // Auth
  useEffect(() => {
    if (!hasSupabaseConfig) return undefined;
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setSessionReady(true);
    }).catch(() => { if (mounted) setSessionReady(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") setRecoveringPassword(true);
      // Only an explicit sign-out resets the app; a visitor without a session keeps the page
      // they opened (the landing page at "/" used to be replaced by the login screen).
      if (event === "SIGNED_OUT") resetState();
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (session?.user) {
      bootstrap(session.user);
    } else {
      setBootPhase("idle");
    }
  }, [session?.user?.id]);

  // Signed in on /login or / → the dashboard (replace, so Back does not bounce to an empty page).
  // Preserve query params (?group=, ?match=, UTMs) so invite links survive ProfileForm onboarding!
  useEffect(() => {
    if (!session || isDemoMode || !["auth", "landing"].includes(page)) return;
    if (typeof window !== "undefined") {
      const search = window.location.search || "";
      window.history.replaceState({}, "", `/partidos${search}`);
    }
    setPage("matches");
  }, [session, isDemoMode, page]);

  useEffect(() => {
    if (!(import.meta.env.DEV && isDemoMode)) { setRadarDemoApi(null); return; }
    const demoMatch = matches.find((m) => m.status === "upcoming" && m.match_date > new Date().toISOString().slice(0, 10));
    import("./dev/radarDemo.js").then((d) => {
      const demo = d.createRadarDemoApi({ groupId: activeGroupId, adminMatchId: demoMatch?.id });
      setRadarDemoApi(demo);
      demo.radarGroupOutsiders().then(setRadarOutsiders);
    });
  }, [isDemoMode, activeGroupId, matches.length]);

  function openNotificationTarget(target) {
    if (target?.page === "match" && target.matchId) { openMatch(target.matchId); return; }
    setRadarTab(target?.tab || "near");
    goToPage("radar");
  }

  useEffect(() => {
    const allowedPages = new Set([
      ...navItems.map((i) => i.id),
      "match",
      "groups",
      "team",
      "leaderboard",
      "appearance",
      "blog",
      "blog-post",
      "nosotros",
      "caracteristicas",
      "faq",
      "privacy",
      "terms",
      "contact",
      "landing",
      "landing-gt",
      "landing-sv",
      "not-found",
      "auth",
    ]);
    // Wait for the real session/groups/role before deciding a role-gated page is not allowed.
    if (rolePageDecision({ page, allowedPages, rolesResolved, isDemoMode }) === "redirect") setPage("matches");
  }, [navItems, page, rolesResolved, isDemoMode]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    function handlePopState() {
      const route = routeFromLocation();
      setPage(route.page);
      setSelectedMatchId(route.matchId);
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (["/proof", "/guest", "/reserve"].some((prefix) => window.location.pathname.startsWith(prefix))) return;
    // The sign-in screen keeps its own query (?modo=registro, ?perfil=, UTMs); signed-in
    // visitors on /login are redirected by the effect above.
    if (["not-found", "blog-post", "landing", "landing-gt", "landing-sv", "auth"].includes(page)) return;

    const currentParams = new URLSearchParams(window.location.search);
    if ((currentParams.has("group") && !activeGroupId) || (currentParams.has("match") && !selectedMatchId)) {
      return;
    }

    const currentUrl = `${window.location.pathname}${window.location.search}`;
    const nextUrl = urlForPage(page, selectedMatchId, activeGroupId);
    if (currentUrl !== nextUrl) {
      window.history.pushState({}, "", nextUrl);
    }
  }, [activeGroupId, page, selectedMatchId]);

  useEffect(() => {
    const node = mobileNavRefs.current[page];
    if (!node || typeof window === "undefined" || window.innerWidth > 719) return;
    node.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [page]);

  useEffect(() => {
    if (matches.length === 0 || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const sharedMatchId = params.get("match");
    const pathMatchId = routeFromLocation().matchId;
    const targetMatchId = pathMatchId || sharedMatchId;
    if (!targetMatchId || !matches.some((m) => m.id === targetMatchId)) return;
    setSelectedMatchId(targetMatchId);
    setPage("match");
  }, [matches]);

  useEffect(() => {
    if (matches.length === 0 || typeof window === "undefined") return;
    const now = new Date();
    const oneHourLater = new Date(now.getTime() + 60 * 60 * 1000);
    const upcoming = matches.filter((m) => {
      if (m.status !== "upcoming" || !m.match_date || !m.start_time) return false;
      const matchTime = new Date(`${m.match_date}T${m.start_time}`);
      return matchTime >= now && matchTime <= oneHourLater;
    });
    if (upcoming.length === 0) return;
    const lastReminded = JSON.parse(localStorage.getItem("fut5_reminded") || "{}");
    const newReminders = [];
    upcoming.forEach((m) => {
      if (!lastReminded[m.id]) {
        const confirmed = confirmedAttendances(m.id).length;
        const text = `RECORDATORIO F5MANAGER\n\n${m.title || "Partido"}\nCuándo: ${formatMatchDate(m)}\nDónde: ${m.venue || "Cancha pendiente"}\nConfirmados: ${confirmed}\n\nNos vemos ahí!`;
        newReminders.push({ match: m, text });
        lastReminded[m.id] = now.toISOString();
      }
    });
    if (newReminders.length > 0) {
      localStorage.setItem("fut5_reminded", JSON.stringify(lastReminded));
      setNotice(`Recordatorio: ${newReminders.length} partido(s) empiezan en 1 hora.`);
    }
  }, [matches]);

  function resetState() {
    setProfile(null); setMemberships([]); setActiveGroupId("");
    setProfiles([]); setRatings([]); setMatches([]); setAttendances([]);
    setTeamsByMatch({}); setFines([]); setSettings(null);
    setVenues([]); setMatchFees([]); setCollections([]); setGroupTagRows([]);
    setReservations([]);
    setPage("matches");
  }

  function matchAttendances(matchId) {
    return attendances.filter((a) => a.match_id === matchId);
  }
  function confirmedAttendances(matchId) {
    return matchAttendances(matchId).filter((a) =>
      ["confirmed", "checked_in"].includes(a.status)
    );
  }
  function myAttendance(matchId) {
    return attendances.find((a) => a.match_id === matchId && a.profile_id === profile?.id);
  }
  function goToPage(nextPage, anchorId) {
    setSelectedMatchId(null);
    setPage(nextPage);
    if (!anchorId && typeof window !== "undefined" && typeof window.scrollTo === "function") {
      // New section starts at the top (previously kept the old page's scroll position).
      window.scrollTo({ top: 0, left: 0 });
    }
    if (anchorId && typeof window !== "undefined") {
      // Wait for the target page to render, then bring the section into view.
      window.setTimeout(() => {
        const el = document.getElementById(anchorId);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);
    }
  }
  async function reloadMatchStats() {
    if (isDemoMode || !activeGroupId) return;
    try { setMatchStats(await api.listGroupMatchPlayerStats(activeGroupId)); } catch { /* keep current */ }
  }
  function openMatch(matchId) { setSelectedMatchId(matchId); setPage("match"); }
  // Radar page → a match's Radar panel (publishing itself still happens there, behind its checks).
  function prepareRadarMatch(matchId) {
    openMatch(matchId);
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        document.querySelector("[data-radar-panel]")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    }
  }
  function openRadarSettings() {
    setGroupsTab("settings");
    goToPage("groups");
    if (typeof window !== "undefined") {
      window.setTimeout(() => document.getElementById("radar-settings")?.scrollIntoView({ behavior: "smooth", block: "start" }), 160);
    }
  }

  async function onRadarApproved(result) {
    if (!result || result.status !== "approved") return;
    if (isDemoMode) { setNotice("Jugador de Radar aceptado (Simulación Local)."); return; }
    try {
      const m = matches.find((x) => x.id === result.match_id);
      if (m && Number(m.court_cost) > 0 && Array.isArray(result.confirmed_profile_ids) && result.confirmed_profile_ids.length) {
        const due = m.match_date ? new Date(`${m.match_date}T${m.start_time || "00:00"}`).toISOString() : null;
        const fee = await api.upsertMatchFee(m.id, activeGroupId, m.court_cost, result.confirmed_profile_ids, due);
        if (fee) setMatchFees((c) => [...c.filter((f) => f.match_id !== m.id), fee]);
      }
      await loadData(profile, activeGroupId);
    } catch (err) { setError(err.message); }
  }

  async function bootstrap(user) {
    setError(""); setBootError(""); setLoading(true); setRolesResolved(false); setBootPhase("profile");
    try {
      const p = await api.ensureProfile(user);
      setProfile(p);
      // Record confirmed signup once per user (covers email confirmation and Google OAuth;
      // never fires on unconfirmed signups or returning accounts with completed profiles).
      if (!profileComplete(p) && (user?.email_confirmed_at || user?.confirmed_at)) {
        const provider = user?.app_metadata?.provider || "email";
        track(
          "signup_complete",
          {
            has_invite: Boolean(invitedGroupId()),
            mode: provider === "google" ? "google_oauth" : "email_confirmed",
            user_intent: getOnboardingIntent() || "organizer",
          },
          { dedupe: `user:${user.id}` },
        );
      }
      if (profileComplete(p)) await initializeWorkspace(p, setBootPhase);
      setBootPhase("ready");
    } catch (err) {
      setBootError(err?.message || "No pudimos cargar tus datos.");
      setBootPhase("error");
    }
    finally { setLoading(false); setRolesResolved(true); }
  }

  async function initializeWorkspace(currentProfile = profile, onPhase = null) {
    if (!currentProfile) return null;
    onPhase?.("groups");
    const params = typeof window === "undefined"
      ? new URLSearchParams() : new URLSearchParams(window.location.search);
    let storedInvite = "";
    try { storedInvite = typeof window !== "undefined" ? window.sessionStorage.getItem("f5_invited_group_id") || "" : ""; } catch {}
    const sharedGroupId = params.get("group") || storedInvite || null;
    let rows = await api.listMyGroups(currentProfile.id);
    if (sharedGroupId && !rows.some((m) => m.group_id === sharedGroupId)) {
      try {
        await api.joinGroup(sharedGroupId, currentProfile.id);
        try { window.sessionStorage.removeItem("f5_invited_group_id"); } catch {}
        rows = await api.listMyGroups(currentProfile.id);
        const joined = rows.find((m) => m.group_id === sharedGroupId)?.groups?.name;
        setNotice(`Te uniste a «${joined || "el grupo"}». El organizador tiene que activarte para que puedas confirmar partidos.`);
      } catch (joinError) {
        try { window.sessionStorage.removeItem("f5_invited_group_id"); } catch {}
        console.warn("Invitation link could not be used:", joinError?.message);
        setError("Ese enlace de invitación no es válido o el grupo ya no existe. Pídele al organizador un enlace nuevo, o crea tu propio grupo.");
      }
    } else if (sharedGroupId) {
      try { window.sessionStorage.removeItem("f5_invited_group_id"); } catch {}
    }
    setMemberships(rows);
    if (rows.length === 0) {
      setActiveGroupId(""); setProfiles([]); setRatings([]); setMatches([]);
      setAttendances([]); setTeamsByMatch({}); setFines([]); setSettings(null);
      setVenues([]); setMatchFees([]); setCollections([]);
      setReservations([]);
      // Without a group the app shows onboarding; keep /radar so outsiders can use Radar directly.
      setSelectedMatchId(null); setPage((current) => (current === "radar" ? "radar" : "groups")); return null;
    }
    const stored = typeof window === "undefined"
      ? "" : window.localStorage.getItem("fut5_active_group_id") || "";
    const nextGroupId =
      rows.find((m) => m.group_id === sharedGroupId)?.group_id ||
      rows.find((m) => m.group_id === activeGroupId)?.group_id ||
      rows.find((m) => m.group_id === stored)?.group_id ||
      rows[0].group_id;
    setActiveGroupId(nextGroupId);
    if (typeof window !== "undefined")
      window.localStorage.setItem("fut5_active_group_id", nextGroupId);
    onPhase?.("data");
    await loadData(currentProfile, nextGroupId);
    return nextGroupId;
  }

  async function loadData(currentProfile = profile, groupId = activeGroupId) {
    if (!currentProfile || !groupId) return;
    const [matchRows, attendanceRows, fineRows, ratingRows, settingRows,
           profileRows, venueRows, collectionRows, tagRows, guestRows,
           statsRows, expensesRows, reservationRows, radarRows] = await Promise.all([
      api.listMatches(groupId), api.listAttendances(groupId),
      api.listFines(groupId), api.listRatings(groupId),
      api.listSettings(groupId), api.listGroupProfiles(groupId),
      api.listVenues(groupId), api.listCollections(groupId), api.listGroupTags(groupId),
      api.listGroupGuestPlayers(groupId).catch(() => []),
      api.listGroupMatchPlayerStats(groupId).catch(() => []),
      api.listGroupExpenses(groupId).catch(() => []),
      api.listReservations(groupId).catch(() => []),
      api.radarGroupOutsiders(groupId).catch(() => []),
    ]);
    setRadarOutsiders(radarRows || []);
    // Matchday recurrencias V1: prepara los próximos partidos (horizonte 4 semanas) al abrir el grupo
    // como administrador, sin crear duplicados y sin confirmar asistencia automáticamente.
    let matchesToSet = matchRows || [];
    const callerIsAdmin =
      isAdmin ||
      (profileRows || []).some(
        (p) =>
          p.id === currentProfile?.id &&
          p.membership_is_active &&
          ["admin", "super_admin"].includes(p.membership_role),
      );
    if (callerIsAdmin) {
      try {
        const gen = await api.generateUpcomingRecurringMatches(groupId, 4);
        if (gen?.generated > 0) {
          const refreshed = await api.listMatches(groupId);
          matchesToSet = refreshed || [];
        }
      } catch (genErr) {
        console.warn("Generación de partidos recurrentes omitida:", genErr?.message);
      }
    }
    api.listPlayerStyles((profileRows || []).map((p) => p.id))
      .then((rows) => { setPlayerStyles(new Map((rows || []).map((r) => [r.profile_id, r]))); setStylesAvailable(true); })
      .catch(() => { setPlayerStyles(new Map()); setStylesAvailable(false); });
    let voteRows = [];
    try { voteRows = await api.getPlayerVotes(groupId); } catch (e) { console.warn("Votes not available:", e.message); }
    const teamsMap = await api.listAllTeams(matchRows);
    // Load match fees for all matches that have a court cost
    const feePairs = await Promise.all(
      matchRows.filter((m) => Number(m.court_cost) > 0)
        .map(async (m) => api.getMatchFee(m.id))
    );
    setMatches(matchesToSet || []); setAttendances(attendanceRows || []); setFines(fineRows || []);
    setRatings(ratingRows || []); setSettings(settingRows?.[0] || null);
    setVotes(voteRows || []);
    setProfiles(profileRows || []); setTeamsByMatch(teamsMap || {});
    setGroupTagRows(tagRows || []);
    setReservations(reservationRows || []);
    loadSkills(groupId);
    setVenues(venueRows || []); setCollections(collectionRows || []);
    setMatchFees((feePairs || []).filter(Boolean));
    setMatchStats(statsRows || []);
    setGroupExpenses(expensesRows || []);

    const groupedGuests = {};
    (guestRows || []).forEach((g) => {
      if (g && g.match_id) {
        if (!groupedGuests[g.match_id]) groupedGuests[g.match_id] = [];
        groupedGuests[g.match_id].push(g);
      }
    });
    setGuests(groupedGuests);

    const myProfileRow = (profileRows || []).find((p) => p && p.id === currentProfile.id);
    const userRole = myProfileRow?.membership_role || "player";
    const userIsAdmin = userRole === "admin" || userRole === "super_admin";

    if (userIsAdmin) {
      try {
        const activeIds = (profileRows || [])
          .filter((p) => p && p.membership_is_active)
          .map((p) => p.id);
        await api.syncCollectionPayments(groupId, activeIds);
      } catch (err) {
        console.error("Error syncing collection payments:", err);
      }
    }

    try {
      const updatedCollections = await api.listCollections(groupId);
      setCollections(updatedCollections || []);
    } catch (err) {
      console.error("Error loading collections:", err);
    }

    const memberIds = new Set((profileRows || []).map((p) => p && p.id).filter(Boolean));
    // Radar players attend without joining the group: never auto-add them as members.
    const radarIds = new Set((radarRows || []).map((r) => r.profile_id));
    const orphanProfileIds = [...new Set(
      (attendanceRows || [])
        .filter((a) => a && !memberIds.has(a.profile_id) && !radarIds.has(a.profile_id))
        .map((a) => a.profile_id)
    )];
    if (orphanProfileIds.length > 0) {
      for (const pid of orphanProfileIds) {
        try { await api.joinGroup(groupId, pid); } catch (e) { /* already joined */ }
      }
      const refreshed = await api.listGroupProfiles(groupId);
      setProfiles(refreshed || []);
    }

    // A direct /partidos/<id> link to a match outside this group: say so instead of opening another one.
    const wantedMatchId = routeFromLocation().matchId;
    if (wantedMatchId && !matchRows.some((m) => m.id === wantedMatchId)) {
      setPage((current) => (current === "match" ? "matches" : current));
      setNotice("Ese partido no está disponible en tu grupo activo.");
    }
    if (!matchRows.some((m) => m.id === selectedMatchId))
      setSelectedMatchId(matchRows[0]?.id || null);
  }

  async function refresh() {
    setNotice(""); setError(""); setLoading(true);
    if (isDemoMode) {
      loadMockData();
      setLoading(false);
      setNotice("Modo Demo Actualizado.");
      return;
    }
    try {
      const fp = profile ? await api.getProfile(profile.id) : profile;
      if (fp) setProfile(fp);
      await initializeWorkspace(fp || profile);
      setNotice(isSuperAdmin ? "Actualizado. Super Admin activo."
        : isAdmin ? "Actualizado. Admin activo." : "Actualizado.");
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }

  async function switchGroup(groupId) {
    setNotice(""); setError(""); setActiveGroupId(groupId); setSelectedMatchId(null);
    if (typeof window !== "undefined")
      window.localStorage.setItem("fut5_active_group_id", groupId);
    if (isDemoMode) { setPage("matches"); return; }
    setLoading(true);
    try { await loadData(profile, groupId); setPage("matches"); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }

  async function createGroup(name, promoCode) {
    setNotice(""); setError(""); setLoading(true);
    try {
      if (isDemoMode) {
        setNotice("En modo demo trabajas sobre un grupo de prueba; crear grupos nuevos requiere iniciar sesión.");
        return;
      }
      const membership = await api.createGroup(profile.id, name);
      track("group_created", { source: "app" }, { dedupe: `group:${membership.group_id}` });

      // Canje atómico del código promocional (si se proveyó): cortesía BASIC
      // sin cargo ni renovación. Si falla, el grupo igual queda creado.
      let promoResult = null;
      let promoError = "";
      if (promoCode) {
        try {
          promoResult = await api.redeemPromoCode(promoCode, membership.group_id);
          track("promo_redeemed", { source: "app" }, { dedupe: `promo:${membership.group_id}` });
        } catch (err) { promoError = err.message; }
      }

      const rows = await api.listMyGroups(profile.id);
      setMemberships(rows); setActiveGroupId(membership.group_id);
      if (typeof window !== "undefined")
        window.localStorage.setItem("fut5_active_group_id", membership.group_id);
      await loadData(profile, membership.group_id);
      if (promoError) setError(`Grupo creado, pero el código no se aplicó: ${promoError}`);
      setNotice(promoResult
        ? `Grupo creado. ¡Código aplicado: ${promoResult.free_days} días de BASIC gratis!`
        : "Grupo creado. Ya eres administrador de este grupo.");
      setPage("matches");
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }

  async function requestJoinGroup(groupId) {
    if (!profile || !groupId) return;
    setNotice(""); setError(""); setLoading(true);
    try {
      if (isDemoMode) {
        setNotice("En modo demo ya estás dentro de un grupo de prueba.");
        return;
      }
      await api.joinGroup(groupId, profile.id);
      const rows = await api.listMyGroups(profile.id);
      setMemberships(rows);
      const membership = rows.find((m) => m.group_id === groupId) || rows[0];
      if (membership?.group_id) {
        setActiveGroupId(membership.group_id);
        if (typeof window !== "undefined")
          window.localStorage.setItem("fut5_active_group_id", membership.group_id);
        await loadData(profile, membership.group_id);
      }
      setNotice("Solicitud enviada. Un admin del grupo debe activarte para jugar.");
      setPage("matches");
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }

  async function confirmMatch(match) {
    setNotice(""); setError("");
    if (!clearance.clear && !isAdmin) {
      setError(`Necesitás finiquito para sumarte. Pendiente: ${new Intl.NumberFormat(undefined, { style: "currency", currency: "GTQ" }).format(clearance.total)}.`);
      setPage("cashier");
      return;
    }
    if (!canAccessMatch(match, currentPlayer, isAdmin)) {
      setError("Este partido es exclusivo para otros tags del grupo.");
      return;
    }
    if (!isActiveMember) {
      const isMember = memberships.some((m) => m.group_id === activeGroupId);
      if (!isMember && activeGroupId) {
        try {
          if (isDemoMode) {
            const mockMembership = { group_id: activeGroupId, role: "player", is_active: true };
            setMemberships((c) => [...c, mockMembership]);
            setNotice("Te uniste al grupo (Simulación Local).");
            return;
          }
          const membership = await api.joinGroup(activeGroupId, profile.id);
          setMemberships((c) => [...c, membership]);
          const updatedProfiles = await api.listGroupProfiles(activeGroupId);
          setProfiles(updatedProfiles);
          setNotice("Te uniste al grupo. Un admin debe activarte para poder confirmar asistencia.");
        } catch (joinErr) {
          setError("No se pudo unir al grupo. Intentá de nuevo.");
        }
      } else {
        setError("Tu membresía está inactiva. Pedile a un admin que te active.");
      }
      return;
    }
    try {
      if (isDemoMode) {
        const row = {
          id: `att-mock-${Date.now()}`,
          match_id: match.id,
          profile_id: profile.id,
          status: "confirmed",
          checked_in: false,
          created_at: new Date().toISOString()
        };
        setAttendances((c) => [...c.filter((a) => a.match_id !== match.id || a.profile_id !== profile.id), row]);
        setNotice("Asistencia confirmada (Simulación Local).");
        return;
      }
      const row = await api.confirmAttendance(match.id, profile.id);
      track("first_player_confirmed", { source: "app" }, { dedupe: "milestone" });
      setAttendances((c) => [...c.filter((a) => a.id !== row.id), row]);

      const relatedFines = fines.filter(
        (f) => f.match_id === match.id && f.profile_id === profile.id && ["no_show", "late_cancel"].includes(f.reason)
      );
      for (const fine of relatedFines) {
        await api.deleteFine(fine.id);
      }
      if (relatedFines.length > 0) {
        setFines((c) => c.filter((f) => !relatedFines.some((rf) => rf.id === f.id)));
      }

      const match_ = matches.find((m) => m.id === match.id);
      if (Number(match_?.court_cost) > 0) {
        const newConfirmed = [...confirmedAttendances(match.id).map((a) => a.profile_id),
          ...(confirmedAttendances(match.id).some((a) => a.profile_id === profile.id)
            ? [] : [profile.id])];
        const due = match_.match_date
          ? new Date(`${match_.match_date}T${match_.start_time || "00:00"}`).toISOString()
          : null;
        const fee = await api.upsertMatchFee(
          match.id, activeGroupId, match_.court_cost, newConfirmed, due
        );
        if (fee) setMatchFees((c) => [...c.filter((f) => f.match_id !== match.id), fee]);
      }
      setNotice("Asistencia confirmada.");
    } catch (err) { setError(err.message); }
  }

  async function joinWaitlist(match) {
    setNotice(""); setError("");
    if (!clearance.clear && !isAdmin) {
      setError(`Necesitás finiquito para entrar a lista de espera. Pendiente: ${new Intl.NumberFormat(undefined, { style: "currency", currency: "GTQ" }).format(clearance.total)}.`);
      setPage("fees");
      return;
    }
    if (!canAccessMatch(match, currentPlayer, isAdmin)) {
      setError("Este partido es exclusivo para otros tags del grupo.");
      return;
    }
    if (!isActiveMember) {
      const isMember = memberships.some((m) => m.group_id === activeGroupId);
      if (!isMember && activeGroupId) {
        try {
          if (isDemoMode) {
            const mockMembership = { group_id: activeGroupId, role: "player", is_active: true };
            setMemberships((c) => [...c, mockMembership]);
            setNotice("Te uniste al grupo (Simulación Local).");
            return;
          }
          const membership = await api.joinGroup(activeGroupId, profile.id);
          setMemberships((c) => [...c, membership]);
          setNotice("Te uniste al grupo. Un admin debe activarte para unirte a la lista de espera.");
        } catch (joinErr) {
          setError("No se pudo unir al grupo.");
        }
      } else {
        setError("Tu membresía está inactiva.");
      }
      return;
    }
    try {
      if (isDemoMode) {
        const row = {
          id: `att-mock-${Date.now()}`,
          match_id: match.id,
          profile_id: profile.id,
          status: "waitlist",
          checked_in: false,
          created_at: new Date().toISOString()
        };
        setAttendances((c) => [...c.filter((a) => a.match_id !== match.id || a.profile_id !== profile.id), row]);
        setNotice("Te agregaste a la lista de espera (Simulación Local).");
        return;
      }
      const row = await api.joinWaitlist(match.id, profile.id, activeGroupId);
      setAttendances((c) => [...c.filter((a) => a.id !== row.id), row]);
      setNotice("Te agregaste a la lista de espera.");
    } catch (err) { setError(err.message); }
  }

  async function cancelMatch(match) {
    setNotice(""); setError("");
    const attendance = myAttendance(match.id);
    if (!attendance) return;
    try {
      const existing = fines.find(
        (f) => f.match_id === match.id && f.profile_id === profile.id && f.reason === "late_cancel"
      );
      if (existing) {
        setNotice("Ya existe una multa por cancelación tardía para este partido.");
        return;
      }

      const matchDateTime = new Date(`${match.match_date}T${match.start_time || "00:00"}`);
      const now = new Date();
      const hoursUntilMatch = (matchDateTime - now) / (1000 * 60 * 60);
      const isLateCancel = hoursUntilMatch < 4;

      if (isDemoMode) {
        const updated = { ...attendance, status: "canceled", checked_in: false };
        setAttendances((c) => c.map((a) => (a.id === attendance.id ? updated : a)));

        if (isLateCancel) {
          const fine = {
            id: `fine-mock-${Date.now()}`,
            group_id: activeGroupId,
            profile_id: profile.id,
            match_id: match.id,
            reason: "late_cancel",
            amount: lateCancelFineAmount,
            status: "open",
            created_at: new Date().toISOString()
          };
          setFines((c) => [fine, ...c]);
        }

        const nextInWaitlist = attendances
          .filter((a) => a.match_id === match.id && a.status === "waitlist")
          .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))[0];

        if (nextInWaitlist) {
          const promoted = { ...nextInWaitlist, status: "confirmed" };
          setAttendances((c) => c.map((a) => a.id === nextInWaitlist.id ? promoted : a));
          setNotice(isLateCancel
            ? `Cancelación tardía. Multa de Q${lateCancelFineAmount}. Alguien de la lista de espera fue promovido (Simulación Local).`
            : `Asistencia cancelada. Alguien de la lista de espera fue promovido (Simulación Local).`);
        } else {
          setNotice(isLateCancel
            ? `Cancelación tardía. Multa de Q${lateCancelFineAmount} generada (Simulación Local).`
            : `Asistencia cancelada (Simulación Local).`);
        }
        return;
      }

      const updated = await api.updateAttendance(attendance.id, { status: "canceled", checked_in: false });
      setAttendances((c) => c.map((a) => (a.id === updated.id ? updated : a)));

      if (isLateCancel) {
        const fine = await api.createFine({
          group_id: activeGroupId, profile_id: profile.id,
          match_id: match.id, reason: "late_cancel",
          amount: lateCancelFineAmount, status: "open",
        });
        setFines((c) => [fine, ...c]);
      }

      const promoted = await api.promoteFromWaitlist(match.id);
      if (promoted) {
        setAttendances((c) => [...c.filter((a) => a.id !== promoted.id), promoted]);
        setNotice(isLateCancel
          ? `Cancelación tardía. Multa de Q${lateCancelFineAmount}. Alguien de la lista de espera fue promovido.`
          : "Asistencia cancelada. Alguien de la lista de espera fue promovido.");
      } else {
        setNotice(isLateCancel
          ? `Cancelación tardía. Multa de Q${lateCancelFineAmount} generada.`
          : "Asistencia cancelada.");
      }
    } catch (err) { setError(err.message); }
  }

  // Player Builder: change only the main position, staying on Mi FIFA.
  async function savePosition(preferred_position) {
    if (isDemoMode) {
      const updated = { ...profile, preferred_position };
      setProfile(updated); setProfiles((c) => c.map((p) => (p.id === updated.id ? { ...p, preferred_position } : p)));
      return updated;
    }
    // updateMyProfile writes every field: send the current ones so nothing else changes.
    const updated = await api.updateMyProfile(profile.id, {
      full_name: profile.full_name, nickname: profile.nickname, phone: profile.phone, preferred_position,
    });
    setProfile(updated);
    setProfiles((c) => c.map((p) => (p.id === updated.id ? { ...p, preferred_position } : p)));
    return updated;
  }

  async function saveProfile(payload, avatarFile, stylePayload = null) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        let localAvatarUrl = profile.avatar_url;
        if (avatarFile) {
          localAvatarUrl = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.readAsDataURL(avatarFile);
          });
        }
        const updated = {
          ...profile,
          ...payload,
          avatar_url: localAvatarUrl,
        };
        setProfile(updated);
        setProfiles((c) => c.map((p) => (p.id === updated.id ? updated : p)));
        if (stylePayload) {
          setPlayerStyles((prev) => {
            const next = new Map(prev);
            next.set(updated.id, { profile_id: updated.id, ...stylePayload });
            return next;
          });
        }
        setNotice("Perfil guardado (Simulación Local).");
        setPage("matches");
        return;
      }
      let updated = await api.updateMyProfile(profile.id, payload);
      if (avatarFile) updated = await api.uploadAvatar(profile.id, avatarFile);
      if (stylePayload) {
        try {
          const savedStyle = await api.savePlayerStyle(updated.id, stylePayload);
          if (savedStyle) {
            setPlayerStyles((prev) => {
              const next = new Map(prev);
              next.set(updated.id, savedStyle);
              return next;
            });
          }
        } catch (styleErr) {
          // Do not block profile completion if player_styles is unavailable.
          console.warn("No se pudo guardar el estilo inicial:", styleErr?.message);
        }
      }
      setProfile(updated);
      setProfiles((c) => c.some((p) => p.id === updated.id)
        ? c.map((p) => (p.id === updated.id ? updated : p)) : [updated]);
      if (activeGroupId) { await loadData(updated, activeGroupId); setPage("matches"); }
      else { const g = await initializeWorkspace(updated); setPage(g ? "matches" : "groups"); }
      setNotice("Perfil guardado.");
    } catch (err) { setError(err.message); throw err; }
  }

  async function signOut() {
    if (isDemoMode) {
      setIsDemoMode(false);
      resetState();
    } else {
      await supabase.auth.signOut();
      setSession(null);
      resetState();
    }
  }

  async function createMatch(payload) {
    setNotice(""); setError("");
    if (!activeGroupId) { setError("Primero crea o selecciona un grupo."); return null; }
    try {
      if (isDemoMode) {
        const mockMatch = {
          id: `m-mock-${Date.now()}`,
          group_id: activeGroupId,
          ...payload,
          status: payload.status || "upcoming",
          created_at: new Date().toISOString()
        };
        setMatches((c) => [...c, mockMatch]);
        setSelectedMatchId(mockMatch.id);
        setNotice("Partido creado (Simulación Local).");
        return mockMatch;
      }
      let created = await api.createMatch({ ...payload, group_id: activeGroupId });
      track("first_match_created", { source: "app" }, { dedupe: "milestone" });
      setMatches((c) => [...c, created]);
      setSelectedMatchId(created.id);
      // Auto-create match fee if court_cost > 0
      if (Number(created.court_cost) > 0) {
        const due = created.match_date
          ? new Date(`${created.match_date}T${created.start_time || "00:00"}`).toISOString()
          : null;
        const fee = await api.upsertMatchFee(created.id, activeGroupId, created.court_cost, [], due);
        if (fee) setMatchFees((c) => [...c, fee]);
      }
      setNotice("Partido creado.");
      return created;
    } catch (err) { setError(err.message); return null; }
  }

  async function editMatch(matchId, payload) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setMatches((c) => c.map((m) => {
          if (m.id === matchId) {
            return { ...m, ...payload };
          }
          return m;
        }));
        setNotice("Partido actualizado (Simulación Local).");
        return;
      }
      const updated = await api.updateMatch(matchId, payload);
      setMatches((c) => c.map((m) => (m.id === updated.id ? updated : m)));
      setNotice("Partido actualizado.");
    } catch (err) { setError(err.message); }
  }

  async function deleteMatch(matchId) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setMatches((c) => c.filter((m) => m.id !== matchId));
        setTeamsByMatch((c) => { const n = { ...c }; delete n[matchId]; return n; });
        setMatchFees((c) => c.filter((f) => f.match_id !== matchId));
        if (selectedMatchId === matchId) { setSelectedMatchId(null); setPage("matches"); }
        setNotice("Partido eliminado (Simulación Local).");
        return;
      }
      const result = await api.deleteMatch(matchId);
      if (result.softCanceled) {
        setMatches((c) => c.map((m) => m.id === matchId ? { ...m, status: "canceled" } : m));
        setNotice("Ocurrencia cancelada. No se regenerará en la serie.");
      } else {
        setMatches((c) => c.filter((m) => m.id !== matchId));
        setTeamsByMatch((c) => { const n = { ...c }; delete n[matchId]; return n; });
        setMatchFees((c) => c.filter((f) => f.match_id !== matchId));
        if (selectedMatchId === matchId) { setSelectedMatchId(null); setPage("matches"); }
        setNotice("Partido eliminado.");
      }
    } catch (err) { setError(err.message); }
  }
  async function updateProfileAdmin(profileId, payload) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setProfiles((c) => c.map((p) => {
          if (p.id === profileId) {
            const updated = { ...p, ...payload };
            if (profileId === profile.id) setProfile(updated);
            return updated;
          }
          return p;
        }));
        setNotice("Jugador actualizado (Simulación Local).");
        return;
      }
      const updated = await api.updateProfileAdmin(profileId, payload);
      setProfiles((c) => c.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
      if (updated.id === profile.id) setProfile(updated);
      setNotice("Jugador actualizado.");
    } catch (err) { setError(err.message); }
  }

  async function createGroupTag(name) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        const mockTag = {
          id: `tag-mock-${Date.now()}`,
          name: name.trim().toLowerCase().replace(/\s+/g, "-"),
          group_id: activeGroupId,
          created_by: profile?.id || "admin"
        };
        setGroupTagRows((rows) => [...rows.filter((row) => row.id !== mockTag.id && row.name !== mockTag.name), mockTag]
          .sort((a, b) => a.name.localeCompare(b.name)));
        setNotice("Tag guardado (Simulación Local).");
        return mockTag.name;
      }
      const tag = await api.createGroupTag(activeGroupId, name, profile?.id);
      setGroupTagRows((rows) => [...rows.filter((row) => row.id !== tag.id && row.name !== tag.name), tag]
        .sort((a, b) => a.name.localeCompare(b.name)));
      setNotice("Tag guardado.");
      return tag.name;
    } catch (err) {
      setError(err.message);
      return null;
    }
  }

  async function updateGroupMember(profileId, payload) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setProfiles((c) => c.map((p) => {
          if (p.id === profileId) {
            return { ...p, ...payload };
          }
          return p;
        }));
        setNotice("Membresía actualizada (Simulación Local).");
        return;
      }
      await api.updateGroupMember(activeGroupId, profileId, payload);
      const rows = await api.listMyGroups(profile.id);
      setMemberships(rows); await loadData(profile, activeGroupId);
      setNotice("Membresía actualizada.");
    } catch (err) { setError(err.message); }
  }

  async function updateMemberRole(profileId, role) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setMemberships((c) => c.map((m) => {
          if (m.group_id === activeGroupId) {
            return { ...m, role };
          }
          return m;
        }));
        if (profileId === profile.id) {
          setDevRoleOverride(role);
        }
        setNotice("Rol actualizado (Simulación Local).");
        return;
      }
      await api.updateMemberRole(activeGroupId, profileId, role);
      const rows = await api.listMyGroups(profile.id);
      setMemberships(rows); await loadData(profile, activeGroupId);
      setNotice("Rol actualizado.");
    } catch (err) { setError(err.message); }
  }

  async function assignRating(profileId, positionKey, level) {
    setNotice(""); setError("");
    try {
      const current = ratingMap.get(profileId) || {};
      const positionRatings = {
        attack_rating: current.attack_rating || current.rating || 2,
        defense_rating: current.defense_rating || current.rating || 2,
        midfield_rating: current.midfield_rating || current.rating || 2,
        goalkeeper_rating: current.goalkeeper_rating || current.rating || 2,
      };
      positionRatings[positionKey] = level;
      const values = [
        positionRatings.attack_rating,
        positionRatings.defense_rating,
        positionRatings.midfield_rating,
        positionRatings.goalkeeper_rating,
      ];
      const overallRating = Math.round(values.reduce((a, b) => a + b, 0) / values.length);

      if (isDemoMode) {
        const mockRating = {
          id: `rating-mock-${profileId}-${Date.now()}`,
          profile_id: profileId,
          rating: overallRating,
          ...positionRatings,
          assigned_by: profile.id,
          created_at: new Date().toISOString()
        };
        setRatings((c) => [mockRating, ...c.filter((r) => r.profile_id !== profileId)]);
        setNotice("Estrellas asignadas (Simulación Local).");
        return;
      }

      const created = await api.assignRating(
        activeGroupId,
        profileId,
        overallRating,
        profile.id,
        positionRatings,
      );
      setRatings((c) => [created, ...c]);
      setNotice("Estrellas asignadas.");
    } catch (err) { setError(err.message); }
  }

  async function generateTeams(match, options = {}) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        const matchAttendances = attendances.filter(
          (a) => a.match_id === match.id && ["confirmed", "checked_in"].includes(a.status),
        );
        const confirmedIds = matchAttendances.map((a) => a.profile_id);
        const playersList = profiles
          .filter((p) => confirmedIds.includes(p.id))
          .map((p) => {
            const r = ratingMap.get(p.id) || { rating: 70 };
            return {
              ...p,
              rating: r.rating || 70,
            };
          });

        const matchGuests = guests[match.id] || [];
        matchGuests.forEach((g) => {
          playersList.push({
            id: g.id,
            full_name: g.name,
            nickname: g.name,
            preferred_position: "Flexible",
            rating: g.rating || 70,
            is_guest: true
          });
        });

        playersList.sort((a, b) => b.rating - a.rating);
        const team1 = [];
        const team2 = [];
        playersList.forEach((p, idx) => {
          if (idx % 2 === 0) team1.push(p);
          else team2.push(p);
        });

        const mockTeamsResult = [
          {
            id: `team-mock-1-${Date.now()}`,
            name: "Equipo 1",
            color: "var(--primary)",
            team_members: team1.map((p) => ({ profile_id: p.id, profiles: p }))
          },
          {
            id: `team-mock-2-${Date.now()}`,
            name: "Equipo 2",
            color: "#3b82f6",
            team_members: team2.map((p) => ({ profile_id: p.id, profiles: p }))
          }
        ];

        setTeamsByMatch((c) => ({ ...c, [match.id]: mockTeamsResult }));
        setNotice("Equipos generados (Simulación Local).");
        return;
      }

      const freshProfiles = await api.listGroupProfiles(activeGroupId);
      setProfiles(freshProfiles);

      if (options.aiTeams) {
        options.aiAssignments = options.aiTeams.teams;
      }

      const result = await api.generateTeamsForMatch(match, [...freshProfiles, ...radarProfiles(radarOutsiders, freshProfiles)], attendances, ratings,
        { ...options, balance: { stats: matchStats, styles: playerStyles } });
      setTeamsByMatch((c) => ({ ...c, [match.id]: result.teams }));
      setNotice(options.aiFallback
        ? "La IA devolvió equipos incompletos; se generaron equipos automáticos con todos los confirmados."
        : options.aiTeams ? "Equipos distribuidos por IA." : "Equipos generados.");
    } catch (err) { setError(err.message); }
  }

  async function loadGuests(matchId) {
    if (isDemoMode) return;
    try {
      const rows = await api.listGuestPlayers(matchId);
      setGuests((c) => ({ ...c, [matchId]: rows }));
    } catch (err) {
      console.error("Error loading guests:", err);
      setGuests((c) => ({ ...c, [matchId]: [] }));
    }
  }

  async function addGuestPlayer(matchId, name, rating) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        const guest = {
          id: `guest-mock-${Date.now()}`,
          match_id: matchId,
          group_id: activeGroupId,
          name,
          rating: rating || 70,
          created_by: profile.id,
          created_at: new Date().toISOString()
        };
        setGuests((c) => ({ ...c, [matchId]: [...(c[matchId] || []), guest] }));
        setNotice(`${name} agregado como invitado (Simulación Local).`);
        return;
      }
      const guest = await api.addGuestPlayer(matchId, activeGroupId, name, rating, profile.id);
      setGuests((c) => ({ ...c, [matchId]: [...(c[matchId] || []), guest] }));
      setNotice(`${name} agregado como invitado.`);
    } catch (err) { setError(err.message); }
  }

  async function deleteGuestPlayer(matchId, guestId) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setGuests((c) => ({ ...c, [matchId]: (c[matchId] || []).filter((g) => g.id !== guestId) }));
        setNotice("Invitado eliminado (Simulación Local).");
        return;
      }
      await api.deleteGuestPlayer(guestId);
      setGuests((c) => ({ ...c, [matchId]: (c[matchId] || []).filter((g) => g.id !== guestId) }));
      setNotice("Invitado eliminado.");
    } catch (err) { setError(err.message); }
  }

  async function reconfirmAttendance(attendanceId) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setAttendances((c) => c.map((a) => a.id === attendanceId ? { ...a, status: "confirmed" } : a));
        setNotice("Jugador reconfirmado. Ya puede aparecer en los equipos (Simulación Local).");
        return;
      }
      const updated = await api.updateAttendance(attendanceId, { status: "confirmed", checked_in: false });
      setAttendances((c) => c.map((a) => a.id === updated.id ? updated : a));
      setNotice("Jugador reconfirmado. Ya puede aparecer en los equipos.");
    } catch (err) { setError(err.message); }
  }

  async function updateGuestRating(matchId, guestId, rating) {
    try {
      if (isDemoMode) {
        setGuests((c) => ({
          ...c,
          [matchId]: (c[matchId] || []).map((g) => (g.id === guestId ? { ...g, rating } : g))
        }));
        return;
      }
      const updated = await api.updateGuestPlayer(guestId, { rating });
      setGuests((c) => ({ ...c, [matchId]: (c[matchId] || []).map((g) => g.id === guestId ? updated : g) }));
    } catch (err) { setError(err.message); }
  }

  async function saveMatchStats(matchId, statsArray) {
    if (!profile) return;
    try {
      setError(null);
      if (isDemoMode) {
        const savedRows = statsArray.map((s, i) => ({
          id: `stat-demo-${matchId}-${i}-${Date.now()}`, match_id: matchId, group_id: activeGroupId,
          player_id: s.player_id ?? null, guest_player_id: s.guest_player_id ?? null,
          goals: s.goals || 0, assists: s.assists || 0, mvp: !!s.mvp, clean_sheet: !!s.clean_sheet,
        }));
        setMatchStats((prev) => [...prev.filter((s) => s.match_id !== matchId), ...savedRows]);
        setMatches((c) => c.map((m) => (m.id === matchId ? { ...m, status: "closed" } : m)));
        return;
      }
      const savedRows = await api.saveMatchPlayerStats(matchId, activeGroupId, statsArray, profile.id);
      setMatchStats((prev) => [
        ...prev.filter((s) => s.match_id !== matchId),
        ...savedRows,
      ]);
      const match = matches.find((m) => m.id === matchId);
      if (match && match.status !== "closed") {
        const updated = await api.updateMatch(matchId, { status: "closed" });
        track("first_match_completed", { source: "app" }, { dedupe: "milestone" });
        setMatches((c) => c.map((m) => (m.id === updated.id ? updated : m)));
      }
    } catch (err) {
      console.error("Error saving match stats:", err);
      setError(err.message);
      alert("Error al guardar estadísticas: " + err.message);
    }
  }

  async function addExpense(description, amount, category, date) {
    if (!profile) return;
    try {
      setError(null);
      if (isDemoMode) {
        setGroupExpenses((prev) => [{
          id: `exp-demo-${Date.now()}`, group_id: activeGroupId, concept: description, description,
          amount: Number(amount) || 0, category, date, created_at: new Date().toISOString(),
        }, ...prev]);
        return;
      }
      const newExpense = await api.addGroupExpense(activeGroupId, description, amount, category, date, profile.id);
      setGroupExpenses((prev) => [newExpense, ...prev]);
    } catch (err) {
      console.error("Error adding expense:", err);
      setError(err.message);
      alert("Error al guardar egreso: " + err.message);
    }
  }

  async function deleteExpense(expenseId) {
    try {
      setError(null);
      if (!isDemoMode) await api.deleteGroupExpense(expenseId);
      setGroupExpenses((prev) => prev.filter((exp) => exp.id !== expenseId));
    } catch (err) {
      console.error("Error deleting expense:", err);
      setError(err.message);
      alert("Error al eliminar egreso: " + err.message);
    }
  }

  async function loadSkills(gId) {
    const targetGroupId = gId || activeGroupId;
    if (!targetGroupId) return;
    if (isDemoMode) return; // en demo los skills ya están sembrados en memoria
    try {
      const rows = await api.listPlayerSkills(targetGroupId);
      setSkills(rows || []);
    } catch (err) {
      console.warn("Skills not available:", err.message);
      setSkills([]);
    }
  }

  async function addSkill(playerId, skill) {
    if (!profile) return;
    try {
      if (isDemoMode) {
        setSkills((c) => [...c.filter((s) => !(s.player_id === playerId && s.skill === skill)),
          { id: `skill-demo-${playerId}-${skill}-${Date.now()}`, group_id: activeGroupId, player_id: playerId, skill }]);
        return;
      }
      const row = await api.addPlayerSkill(activeGroupId, playerId, skill, profile.id);
      setSkills((c) => [...c.filter((s) => !(s.player_id === playerId && s.skill === skill)), row]);
    } catch (err) {
      console.error("Error adding skill:", err);
      setError(err.message);
      alert("Error al guardar habilidad: " + err.message);
    }
  }

  async function removeSkill(skillId) {
    try {
      if (!isDemoMode) await api.removePlayerSkill(skillId);
      setSkills((c) => c.filter((s) => s.id !== skillId));
    } catch (err) {
      console.error("Error removing skill:", err);
      setError(err.message);
      alert("Error al quitar habilidad: " + err.message);
    }
  }

  async function updateAttendance(attendanceId, payload) {
    if (isDemoMode) {
      let updated = null;
      setAttendances((c) => c.map((a) => {
        if (a.id === attendanceId) { updated = { ...a, ...payload }; return updated; }
        return a;
      }));
      return updated || { id: attendanceId, ...payload };
    }
    const updated = await api.updateAttendance(attendanceId, payload);
    setAttendances((c) => c.map((a) => (a.id === updated.id ? updated : a)));
    return updated;
  }

  async function markNoShow(attendance) {
    setNotice(""); setError("");
    try {
      const existing = fines.find(
        (f) => f.match_id === attendance.match_id && f.profile_id === attendance.profile_id && f.reason === "no_show"
      );
      if (existing) {
        setNotice("Ya existe una multa por no llegada para este jugador en este partido.");
        return;
      }
      const updated = await updateAttendance(attendance.id, { status: "no_show", checked_in: false });
      const finePayload = {
        group_id: activeGroupId, profile_id: attendance.profile_id,
        match_id: attendance.match_id, reason: "no_show",
        amount: settings?.fine_amount || 50, status: "open",
      };
      const fine = import.meta.env.DEV && isDemoMode
        ? { id: `fine-demo-${Date.now()}`, ...finePayload }
        : await api.createFine(finePayload);
      setFines((c) => [fine, ...c]);
      setNotice(`${displayName(profileById.get(updated.profile_id))} marcado como no llegó.`);
    } catch (err) { setError(err.message); }
  }

  async function updateFine(fineId, payload) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setFines((c) => c.map((f) => (f.id === fineId ? { ...f, ...payload } : f)));
        setNotice("Multa actualizada (Simulación Local).");
        return;
      }
      const updated = await api.updateFine(fineId, payload);
      setFines((c) => c.map((f) => (f.id === updated.id ? updated : f)));
      setNotice("Multa actualizada.");
    } catch (err) { setError(err.message); }
  }

  async function createFine(payload) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        const fine = { id: `fine-demo-${Date.now()}`, ...payload };
        setFines((c) => [fine, ...c]);
        setNotice("Multa creada (Simulación Local).");
        return fine;
      }
      const fine = await api.createFine(payload);
      setFines((c) => [fine, ...c]);
      setNotice("Multa creada.");
      return fine;
    } catch (err) { setError(err.message); }
  }

  async function createVenue(payload, photoFile) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        const venue = { id: `venue-demo-${Date.now()}`, ...payload, photo_url: photoFile ? URL.createObjectURL(photoFile) : null };
        setVenues((c) => [...c, venue]);
        setNotice("Cancha agregada (Simulación Local).");
        return;
      }
      let venue = await api.createVenue(payload);
      if (photoFile) venue = await api.uploadVenuePhoto(venue.id, photoFile);
      setVenues((c) => [...c, venue]);
      setNotice("Cancha agregada al catálogo.");
    } catch (err) { setError(err.message); }
  }

  async function updateVenue(venueId, payload, photoFile) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setVenues((c) => c.map((v) => (v.id === venueId
          ? { ...v, ...payload, photo_url: photoFile ? URL.createObjectURL(photoFile) : v.photo_url }
          : v)));
        setNotice("Cancha actualizada (Simulación Local).");
        return;
      }
      let venue = await api.updateVenue(venueId, payload);
      if (photoFile) venue = await api.uploadVenuePhoto(venueId, photoFile);
      setVenues((c) => c.map((v) => (v.id === venue.id ? venue : v)));
      setNotice("Cancha actualizada.");
    } catch (err) { setError(err.message); }
  }

  async function createCollection(payload) {
    setNotice(""); setError("");
    try {
      const activeIds = profiles.filter((p) => p.membership_is_active).map((p) => p.id);
      if (isDemoMode) {
        const cid = `col-demo-${Date.now()}`;
        const col = {
          id: cid, group_id: activeGroupId, created_by: profile?.id, ...payload, status: "open",
          collection_payments: activeIds.map((pv, i) => ({
            id: `cp-demo-${cid}-${i}`, collection_id: cid, group_id: activeGroupId,
            profile_id: pv, status: "pending", proof_status: null, proof_url: null,
          })),
        };
        setCollections((c) => [col, ...c]);
        setNotice("Colaboración creada (Simulación Local).");
        return;
      }
      const col = await api.createCollection(
        { ...payload, group_id: activeGroupId, created_by: profile.id }, activeIds
      );
      setCollections((c) => [col, ...c.filter((x) => x.id !== col.id)]);
      setNotice("Colaboración creada.");
    } catch (err) { setError(err.message); }
  }

  async function updateCollectionPayment(paymentId, payload) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setCollections((c) => c.map((col) => ({
          ...col,
          collection_payments: (col.collection_payments || []).map(
            (p) => (p.id === paymentId
              ? { ...p, ...payload, paid_at: payload.status === "paid" ? new Date().toISOString() : p.paid_at }
              : p)
          ),
        })));
        setNotice("Pago actualizado (Simulación Local).");
        return;
      }
      const updated = await api.updateCollectionPayment(paymentId, payload);
      setCollections((c) => c.map((col) => ({
        ...col,
        collection_payments: (col.collection_payments || []).map(
          (p) => (p.id === updated.id ? updated : p)
        ),
      })));
      setNotice("Pago actualizado.");
    } catch (err) { setError(err.message); }
  }

  async function closeCollection(collectionId) {
    setNotice(""); setError("");
    try {
      if (!isDemoMode) await api.updateCollection(collectionId, { status: "closed" });
      setCollections((c) => c.map((col) =>
        col.id === collectionId ? { ...col, status: "closed" } : col
      ));
      setNotice(isDemoMode ? "Colaboración cerrada (Simulación Local)." : "Colaboración cerrada.");
    } catch (err) { setError(err.message); }
  }

  async function deleteCollection(collectionId) {
    setNotice(""); setError("");
    try {
      if (!isDemoMode) await api.deleteCollection(collectionId);
      setCollections((c) => c.filter((col) => col.id !== collectionId));
      setNotice(isDemoMode ? "Colaboración eliminada (Simulación Local)." : "Colaboración eliminada.");
    } catch (err) { setError(err.message); }
  }

  async function updateCollection(collectionId, payload) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setCollections((c) => c.map((col) => (col.id === collectionId ? { ...col, ...payload } : col)));
        setNotice("Colaboración actualizada (Simulación Local).");
        return;
      }
      const updated = await api.updateCollection(collectionId, payload);
      setCollections((c) => c.map((col) =>
        col.id === collectionId ? { ...col, ...updated } : col
      ));
      setNotice("Colaboración actualizada.");
    } catch (err) { setError(err.message); }
  }

  async function updateMatchFee(feeId, payload) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setMatchFees((c) => c.map((fee) => (fee.id === feeId ? { ...fee, ...payload } : fee)));
        setNotice("Cobro de cancha actualizado (Simulación Local).");
        return;
      }
      const updated = await api.updateMatchFee(feeId, payload);
      setMatchFees((c) => c.map((fee) =>
        fee.id === feeId ? { ...fee, ...updated } : fee
      ));
      setNotice("Cobro de cancha actualizado.");
    } catch (err) { setError(err.message); }
  }

  async function updateMatchFeePayment(paymentId, payload) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setMatchFees((c) => c.map((fee) => ({
          ...fee,
          match_fee_payments: (fee.match_fee_payments || []).map(
            (p) => (p.id === paymentId
              ? { ...p, ...payload, paid_at: payload.status === "paid" ? new Date().toISOString() : p.paid_at }
              : p)
          ),
        })));
        setNotice("Pago actualizado (Simulación Local).");
        return;
      }
      const updated = await api.updateMatchFeePayment(paymentId, payload);
      setMatchFees((c) => c.map((fee) => ({
        ...fee,
        match_fee_payments: (fee.match_fee_payments || []).map(
          (p) => (p.id === updated.id ? updated : p)
        ),
      })));
      setNotice("Pago actualizado.");
    } catch (err) { setError(err.message); }
  }

  async function reviewProof(paymentId, paymentType, status, rejectionReason = null) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        const patch = (p) => ({
          ...p, proof_status: status, proof_reviewed_at: new Date().toISOString(),
          proof_rejection_reason: rejectionReason,
          status: status === "approved" ? "paid" : p.status,
          paid_at: status === "approved" ? new Date().toISOString() : p.paid_at,
        });
        if (paymentType === "match_fee") {
          setMatchFees((c) => c.map((fee) => ({
            ...fee,
            match_fee_payments: (fee.match_fee_payments || []).map((p) => (p.id === paymentId ? patch(p) : p)),
          })));
        } else {
          setCollections((c) => c.map((col) => ({
            ...col,
            collection_payments: (col.collection_payments || []).map((p) => (p.id === paymentId ? patch(p) : p)),
          })));
        }
        setNotice(status === "approved" ? "Comprobante aprobado (Simulación Local)." : "Comprobante rechazado (Simulación Local).");
        return;
      }
      await api.reviewPaymentProof(paymentId, paymentType, status, rejectionReason);

      // Update local state
      if (paymentType === "match_fee") {
        setMatchFees((c) => c.map((fee) => ({
          ...fee,
          match_fee_payments: (fee.match_fee_payments || []).map(
            (p) => (p.id === paymentId
              ? { ...p, proof_status: status, proof_reviewed_at: new Date().toISOString(),
                  proof_rejection_reason: rejectionReason,
                  status: status === "approved" ? "paid" : p.status,
                  paid_at: status === "approved" ? new Date().toISOString() : p.paid_at }
              : p)
          ),
        })));
      } else {
        setCollections((c) => c.map((col) => ({
          ...col,
          collection_payments: (col.collection_payments || []).map(
            (p) => (p.id === paymentId
              ? { ...p, proof_status: status, proof_reviewed_at: new Date().toISOString(),
                  proof_rejection_reason: rejectionReason,
                  status: status === "approved" ? "paid" : p.status,
                  paid_at: status === "approved" ? new Date().toISOString() : p.paid_at }
              : p)
          ),
        })));
      }

      setNotice(status === "approved" ? "Comprobante aprobado." : "Comprobante rechazado.");
    } catch (err) { setError(err.message); }
  }

  async function updateSettings(payload) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setSettings((s) => ({ ...(s || { group_id: activeGroupId }), ...payload }));
        setNotice("Configuración guardada (Simulación Local).");
        return;
      }
      const updated = await api.updateSettings(activeGroupId, payload);
      setSettings(updated);
      setNotice("Configuración guardada.");
    } catch (err) { setError(err.message); }
  }

  async function removeGroupMember(profileId) {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setProfiles((c) => c.map((p) => (p.id === profileId ? { ...p, membership_is_active: false } : p)));
        setNotice("Jugador removido (Simulación Local).");
        return;
      }
      await api.removeGroupMember(activeGroupId, profileId);
      // Reload profiles and memberships
      const rows = await api.listMyGroups(profile.id);
      setMemberships(rows);
      await loadData(profile, activeGroupId);
      setNotice("Jugador removido del grupo.");
    } catch (err) { setError(err.message); }
  }

  async function deleteMyAccount() {
    setNotice(""); setError("");
    try {
      if (isDemoMode) {
        setIsDemoMode(false);
        resetState();
        setNotice("Saliste del modo demo.");
        return;
      }
      await api.deleteMyAccount(profile.id);
      // api.deleteMyAccount signs out — auth state change will reset state
      resetState();
      setSession(null);
    } catch (err) { setError(err.message); }
  }

  // Check if we're on the proof upload page
  const proofTokenMatch = typeof window !== "undefined"
    ? window.location.pathname.match(/^\/proof\/(.+)$/)
    : null;
  const proofToken = proofTokenMatch?.[1];

  const guestTokenMatch = typeof window !== "undefined"
    ? window.location.pathname.match(/^\/guest\/(.+)$/)
    : null;
  const guestToken = guestTokenMatch?.[1];

  // Render guest registration page (no auth required)
  if (guestToken) {
    return <GuestRegisterPage token={guestToken} />;
  }

  const reserveTokenMatch = typeof window !== "undefined"
    ? window.location.pathname.match(/^\/reserve\/(.+)$/)
    : null;
  const reserveToken = reserveTokenMatch?.[1];

  // Render reserve page (no auth required)
  if (reserveToken) {
    return <ReservePage token={reserveToken} />;
  }

  const startLocalDemo = import.meta.env.DEV ? () => {
    setIsDemoMode(true);
    loadMockData();
    setPage("matches");
  } : undefined;

  const isPublicRoute = ["landing", "landing-gt", "landing-sv", "not-found", "blog", "blog-post", "nosotros", "caracteristicas", "faq", "privacy", "terms", "contact", "auth"].includes(page);

  // Render guards — do not flash a loading screen over public landings/content pages while
  // Supabase checks session (prevents CLS on mobile ad visits).
  if (!sessionReady && !isDemoMode && (!isPublicRoute || page === "auth")) return <StartupState phase="session" />;
  if (recoveringPassword && session && !isDemoMode) {
    return <NewPasswordScreen onDone={() => {
      setRecoveringPassword(false);
      setNotice("Listo: tu contraseña nueva quedó guardada.");
      window.history.replaceState({}, "", "/partidos");
      setPage("matches");
    }} />;
  }

  // Render proof upload page (requires auth, so we prompt login first if no session)
  if (proofToken && !session && !isDemoMode) {
    return (
      <AuthScreen onMockLogin={startLocalDemo} />
    );
  }
  if (proofToken) {
    return <ProofUploadPage token={proofToken} session={session} />;
  }

  function handlePublicNavigate(targetPath) {
    const cleanPath = targetPath.replace(/\/+$/, "") || "/";
    window.history.pushState({}, "", cleanPath);

    const blogPostMatch = cleanPath.match(/^\/blog\/([^/]+)$/);
    if (blogPostMatch) {
      setSelectedBlogSlug(decodeURIComponent(blogPostMatch[1]));
      setPage("blog-post");
      return;
    }

    const pageKey = PATH_PAGES[cleanPath] || "not-found";
    setPage(pageKey);
  }

  // Logged-in users on /login or / go to the app (previously "/" rendered an empty workspace).
  // Regional landings (/gt, /sv) stay viewable without trapping signed-in users in a redirect spinner.
  if (session && !isDemoMode && (page === "auth" || page === "landing")) {
    return <StartupState phase="redirect" />;
  }

  if (!session && !isDemoMode) {
    if (page === "not-found") return <NotFoundPage onNavigate={handlePublicNavigate} />;
    if (page === "blog-post") return <> <BlogPostPage slug={selectedBlogSlug} onNavigate={handlePublicNavigate} /> <AdBanner sticky={true} pageContext="blog-post" /> </>;
    if (page === "blog") return <> <BlogPage onNavigate={handlePublicNavigate} /> <AdBanner sticky={true} pageContext="blog" /> </>;
    if (page === "nosotros") return <> <AboutPage onNavigate={handlePublicNavigate} /> <AdBanner sticky={true} pageContext="nosotros" /> </>;
    if (page === "caracteristicas") return <> <FeaturesPage onNavigate={handlePublicNavigate} /> <AdBanner sticky={true} pageContext="caracteristicas" /> </>;
    if (page === "faq") return <> <FaqPage onNavigate={handlePublicNavigate} /> <AdBanner sticky={true} pageContext="faq" /> </>;
    if (page === "privacy") return <PrivacyPage onNavigate={handlePublicNavigate} />;
    if (page === "terms") return <TermsPage onNavigate={handlePublicNavigate} />;
    if (page === "contact") return <ContactPage onNavigate={handlePublicNavigate} />;
    if (page === "landing" || page === "landing-gt" || page === "landing-sv" || page === "/") {
      const region = page === "landing-gt" ? "gt" : page === "landing-sv" ? "sv" : "intl";
      return (
        <>
          <LandingPage
            region={region}
            onLogin={(mode) => {
              window.history.pushState({}, "", mode === "signup" ? "/login?modo=registro" : "/login");
              setPage("auth");
            }}
            onNavigate={handlePublicNavigate}
          />
          <AdBanner sticky={true} pageContext="landing" />
        </>
      );
    }
    // Default to AuthScreen for unauthenticated users on /login or other non-public paths
    return (
      <AuthScreen onMockLogin={startLocalDemo} />
    );
  }

  // If a logged-in user explicitly visits a public page, show it
  if (page === "not-found") return <NotFoundPage onNavigate={handlePublicNavigate} />;
  if (page === "blog-post") return <> <BlogPostPage slug={selectedBlogSlug} onNavigate={handlePublicNavigate} /> <AdBanner sticky={true} pageContext="blog-post" /> </>;
  if (page === "blog") return <> <BlogPage onNavigate={handlePublicNavigate} /> <AdBanner sticky={true} pageContext="blog" /> </>;
  if (page === "nosotros") return <> <AboutPage onNavigate={handlePublicNavigate} /> <AdBanner sticky={true} pageContext="nosotros" /> </>;
  if (page === "caracteristicas") return <> <FeaturesPage onNavigate={handlePublicNavigate} /> <AdBanner sticky={true} pageContext="caracteristicas" /> </>;
  if (page === "faq") return <> <FaqPage onNavigate={handlePublicNavigate} /> <AdBanner sticky={true} pageContext="faq" /> </>;
  if (page === "privacy") return <PrivacyPage onNavigate={handlePublicNavigate} />;
  if (page === "terms") return <TermsPage onNavigate={handlePublicNavigate} />;
  if (page === "contact") return <ContactPage onNavigate={handlePublicNavigate} />;
  if (page === "landing-gt" || page === "landing-sv") {
    return (
      <>
        <LandingPage
          region={page === "landing-gt" ? "gt" : "sv"}
          onLogin={() => goToPage("matches")}
          onNavigate={handlePublicNavigate}
        />
        <AdBanner sticky={true} pageContext="landing" />
      </>
    );
  }

  if (session && !isDemoMode && bootPhase === "error") {
    return <StartupState phase="error" message={bootError} onRetry={() => bootstrap(session.user)} onSignOut={signOut} />;
  }
  if (session && !isDemoMode && !profile) return <StartupState phase="profile" />;
  if (profile && !profileComplete(profile)) {
    return (
      <ProfileForm initialProfile={profile} mode="complete" onSave={saveProfile} onSignOut={signOut} />
    );
  }
  if (session && !isDemoMode && profileComplete(profile) && bootPhase !== "ready") {
    return <StartupState phase={bootPhase === "data" ? "data" : "groups"} />;
  }
  if (profile && memberships.length === 0 && !activeGroupId) {
    if (page === "radar") {
      return (
        <div className={`app md-app md-design-${appearanceDesign} rd-solo`}>
          <AppearanceScope />
          <div className="rd-solo-top">
            <button type="button" className="md-btn md-btn-ghost" onClick={() => goToPage("matches")}>← Volver</button>
            {radarApi && <NotificationBell radarApi={radarApi} onNavigate={openNotificationTarget} />}
          </div>
          {radarApi && <RadarPage key={radarTab} radarApi={radarApi} initialTab={radarTab} hasGroup={false} onGoToGroups={() => goToPage("matches")} />}
        </div>
      );
    }
    return (
      <>
        <GroupOnboardingPage onCreateGroup={createGroup} onJoinGroup={requestJoinGroup} onOpenRadar={() => goToPage("radar")} />
        {loading && <div className="app"><div className="empty-state compact">Cargando...</div></div>}
        {notice && <div className="app"><div className="alert success">{notice}</div></div>}
        {error && <div className="app"><div className="alert error">{error}</div></div>}
      </>
    );
  }

  const preferredPositionShort = currentPlayer?.preferred_position
    ? currentPlayer.preferred_position.substring(0, 3).toUpperCase()
    : "JUG";
  const myOfficialRating = ratingMap.get(currentPlayer?.id) || null;
  const myPlayerSkills = (skills || []).filter((s) => s.player_id === currentPlayer?.id).map((s) => s.skill);
  const userRating = myOfficialRating
    ? calculateFifaStats(currentPlayer, myOfficialRating, myPlayerSkills, false, 3, matchStats).overall
    : null;

  return (
    <div className={`app md-app md-design-${appearanceDesign}`}>
      <AppearanceScope />
      {/* ── MODO DESARROLLO / SIMULADOR DE ROLES BANNER ── */}
      {isDemoMode && (
        <DevRoleBanner
          myRole={myRole}
          setDevRoleOverride={setDevRoleOverride}
          setProfile={setProfile}
          profiles={profiles}
        />
      )}


      <div className="md-shell">
      {/* ── DESKTOP SIDEBAR (≥ 900px) — variant follows the chosen design ── */}
      <AppSidebar
        variant={appearanceDesign}
        navItems={navItems}
        activePage={page}
        goToPage={goToPage}
        memberships={memberships}
        activeGroupId={activeGroupId}
        switchGroup={switchGroup}
        profile={profile}
        preferredPositionShort={preferredPositionShort}
        userRating={userRating}
        refresh={refresh}
        signOut={signOut}
        bell={radarApi ? <NotificationBell radarApi={radarApi} onNavigate={openNotificationTarget} compact /> : null}
      />

      <div className="md-workspace">
      {/* ── MOBILE / TABLET TOPBAR (< 900px) ── */}
      <div className="md-mobile-top">
        <AppHeader
          navItems={navItems}
          activePage={page}
          goToPage={goToPage}
          memberships={memberships}
          activeGroupId={activeGroupId}
          switchGroup={switchGroup}
          profile={profile}
          preferredPositionShort={preferredPositionShort}
          userRating={userRating}
          refresh={refresh}
          signOut={signOut}
          bell={radarApi ? (
            <>
              <button type="button" className={`rd-top-radar${page === "radar" ? " is-active" : ""}`}
                title="Radar: partidos con cupos cerca"
                aria-current={page === "radar" ? "page" : undefined} onClick={() => { setRadarTab("near"); goToPage("radar"); }}>
                <RadarIcon size={16} aria-hidden="true" /><span>Radar</span>
              </button>
              <NotificationBell radarApi={radarApi} onNavigate={openNotificationTarget} />
            </>
          ) : null}
        />
      </div>

      {!["matches", "match", "appearance", "players", "profile", "leaderboard", "cashier", "reservations", "groups", "tournaments", "radar"].includes(page) && (
        <SectionHero
          page={page}
          showArtwork={
            page === "team"
              ? myGeneratedTeamsCount > 0
              : page === "sim"
                ? simHasGeneratedTeams
                : true
          }
        />
      )}

      {error && <div className="alert error" role="alert">{error}</div>}
      {notice && <div className="alert success" role="status">{notice}</div>}
      {myPendingAssistedReservations.length > 0 && page !== "reservations" && (
        <div className="alert success reservation-alert">
          <span>Tienes reservas pendientes para este período</span>
          <button type="button" onClick={() => goToPage("reservations")}>Ir a reservas</button>
        </div>
      )}
      {loading && <div className="empty-state compact">Cargando...</div>}

      <main>
        {page === "matches" && (
          isSimulating ? (
            <SimPage
              activeGroupId={activeGroupId}
              profiles={profiles}
              ratingMap={ratingMap}
              isAdmin={isAdmin}
              isSuperAdmin={isSuperAdmin}
              skills={skills}
              onResultChange={setSimHasGeneratedTeams}
              onBack={() => setIsSimulating(false)}
            />
          ) : (
            <MatchesPage
              attendances={attendances}
              fineAmount={lateCancelFineAmount}
              isAdmin={isAdmin}
              matchAttendances={matchAttendances}
              matches={upcomingMatches}
              pastMatches={pastMatches}
              myAttendance={myAttendance}
              nextMatch={nextMatch}
              onCancel={cancelMatch}
              onConfirm={confirmMatch}
              onJoinWaitlist={joinWaitlist}
              onCreateMatch={createMatch}
              onDeleteMatch={deleteMatch}
              onOpenMatch={openMatch}
              profile={currentPlayer}
              teamsByMatch={teamsByMatch}
              venues={venues}
              profiles={profiles}
              groupTags={groupTags}
              onCreateGroupTag={createGroupTag}
              onNotice={setNotice}
              clearance={clearance}
              guests={guests}
              onOpenPizarra={() => setIsSimulating(true)}
              groupName={activeGroup?.name || ""}
              groupId={activeGroupId}
              ratingMap={ratingMap}
              skills={skills}
              matchStats={matchStats}
              rosterProfiles={matchProfiles}
              onGenerate={loadData}
              onboarding={isDemoMode ? null : (
                <OnboardingCards
                  pending={isAdmin ? {
                    members: profiles.filter((p) => p && !p.membership_is_active && p.membership_role !== "radar"),
                    onActivate: (id) => updateGroupMember(id, { is_active: true }),
                  } : null}
                  invite={isAdmin && activeGroup && profiles.filter((p) => p?.membership_is_active).length < 4 ? {
                    groupName: activeGroup.name,
                    text: groupInvitationText(activeGroup),
                    link: appShareUrl(null, activeGroup.id),
                  } : null}
                  nextAction={isAdmin && upcomingMatches.length === 0 ? {
                    label: "Crear primer partido",
                    onClick: () => window.dispatchEvent(new CustomEvent("f5-open-create-match")),
                  } : null}
                  styleTip={stylesAvailable && !styleTipHidden && currentPlayer?.id && !playerStyles.has(currentPlayer.id) ? {
                    onOpen: () => goToPage("profile", "pb-title"),
                    onDismiss: () => { try { localStorage.setItem("f5_style_tip_hidden", "1"); } catch { /* ignore */ } setStyleTipHidden(true); },
                  } : null}
                />
              )}
            />
          )
        )}
        {page === "match" && selectedMatch && (
          <MatchDetail onPostmatchChanged={reloadMatchStats} postmatchEnabled={!isDemoMode} playerStyles={playerStyles} attendances={matchAttendances(selectedMatch.id)}
            groupName={memberships.find((m) => m.group_id === activeGroupId)?.groups?.name || ""}
            confirmedCount={confirmedAttendances(selectedMatch.id).length + matchGuests.length}
            fineAmount={lateCancelFineAmount} fines={fines} isAdmin={isAdmin}
            match={selectedMatch} myAttendance={myAttendance(selectedMatch.id)}
            onCancel={() => cancelMatch(selectedMatch)}
            onCheckIn={(a) => updateAttendance(a.id, { checked_in: true, status: "checked_in" })}
            onConfirm={() => confirmMatch(selectedMatch)}
            onJoinWaitlist={() => joinWaitlist(selectedMatch)}
            onDeleteMatch={deleteMatch}
            clearance={clearance}
            onGenerateTeams={(opts) => generateTeams(selectedMatch, opts || {})}
            onMarkNoShow={markNoShow}
            onAddGuest={(name, rating) => addGuestPlayer(selectedMatch.id, name, rating)}
            onDeleteGuest={(id) => deleteGuestPlayer(selectedMatch.id, id)}
            onReconfirm={(id) => reconfirmAttendance(id)}
            onUpdateGuestRating={(id, rating) => updateGuestRating(selectedMatch.id, id, rating)}
            guests={matchGuests}
            profile={currentPlayer} profiles={matchProfiles} profileById={matchProfileById}
            skills={skills} ratingMap={ratingMap}
            teams={teamsView[selectedMatch.id] || []}
            radarPanel={isAdmin && radarApi ? (
              <RadarAdminPanel
                key={selectedMatch.id}
                match={selectedMatch}
                venue={venues.find((v) => v.id === selectedMatch.venue_id) || null}
                groupId={activeGroupId}
                occupancy={confirmedAttendances(selectedMatch.id).length + matchGuests.length}
                radarApi={radarApi}
                onApproved={onRadarApproved}
              />
            ) : null}
            venues={venues}
            matchStats={matchStats}
            onSaveStats={saveMatchStats}
            onBack={() => setPage("matches")} />
        )}
        {page === "team" && (
          <TeamPage matches={sortedMatches} profile={currentPlayer} teamsByMatch={teamsView} isAdmin={isAdmin} ratingMap={ratingMap} skills={skills} matchStats={matchStats} />
        )}
        {page === "leaderboard" && (
          <LeaderboardPage
            profiles={profiles}
            attendances={attendances}
            matchStats={matchStats}
            voteScoreMap={voteScoreMap}
            ratingMap={ratingMap}
            skills={skills}
          />
        )}
        {page === "cashier" && (
          <CashierPage
            isAdmin={isAdmin}
            isSuperAdmin={isSuperAdmin}
            activeGroupId={activeGroupId}
            matches={matches}
            attendances={attendances}
            fines={fines}
            matchFees={matchFees}
            collections={collections}
            expenses={groupExpenses}
            venues={venues}
            onAddExpense={addExpense}
            onDeleteExpense={deleteExpense}
            profile={currentPlayer}
            profileById={matchProfileById}
            profiles={profiles}
            onCreateCollection={createCollection}
            onUpdateCollection={updateCollection}
            onUpdateCollectionPayment={updateCollectionPayment}
            onCloseCollection={closeCollection}
            onDeleteCollection={deleteCollection}
            onUpdateMatchFee={updateMatchFee}
            onUpdateMatchFeePayment={updateMatchFeePayment}
            onReviewProof={reviewProof}
            onForgiveFine={(f) => updateFine(f.id, { status: "forgiven" })}
            onPayFine={(f) => updateFine(f.id, { status: "paid" })}
            onCreateFine={createFine}
          />
        )}
        {page === "appearance" && (
          <div className="md-appearance-page">
            <AppearanceSettings asPage />
          </div>
        )}
        {page === "profile" && (
          <MyFifaCardPage
            onOpenAppearance={() => goToPage("appearance")}
            matches={matches}
            attendances={attendances}
            voteScoreMap={voteScoreMap}
            profile={currentPlayer}
            profiles={profiles}
            ratingMap={ratingMap}
            skills={skills}
            matchStats={matchStats}
            isAdmin={isAdmin}
            isSuperAdmin={isSuperAdmin}
            activeGroupId={activeGroupId}
            onSaveProfile={saveProfile}
            onSavePosition={savePosition}
            onAddSkill={addSkill}
            onRemoveSkill={removeSkill}
            onUpdateRole={updateMemberRole}
            onCreateGroup={() => setPage("groups")}
            onDeleteAccount={deleteMyAccount}
            onSignOut={signOut}
          />
        )}
        {page === "groups" && (
          <GroupsPage key={groupsTab} initialTab={groupsTab} activeGroupId={activeGroupId} memberships={memberships}
            isAdmin={isAdmin} isSuperAdmin={isSuperAdmin} settings={settings} onUpdateSettings={updateSettings}
            radarSettings={isSuperAdmin && radarApi ? <RadarSettingsCard groupId={activeGroupId} radarApi={radarApi} /> : null}
            billingPanel={isAdmin && activeGroupId && billingVisibleForGroup(activeGroupId) ? (
              <GroupBillingPanel groupId={activeGroupId} returnState={billingReturn} onPlanChange={setGroupPlan} />
            ) : null}
            onCreateGroup={createGroup} onSwitchGroup={switchGroup}
            onUpdateDescription={async (desc) => {
              await api.updateGroupDescription(activeGroupId, desc);
              const rows = await api.listMyGroups(profile.id);
              setMemberships(rows);
              setNotice("Descripción actualizada.");
            }} />
        )}
        {page === "players" && (
          <PlayersPage
            onOpenPostmatch={(id) => {
              openMatch(id);
              window.setTimeout(() => document.getElementById("postpartido")?.scrollIntoView({ behavior: "smooth", block: "start" }), 400);
            }}
            activeGroupId={activeGroupId}
            attendances={attendances}
            fines={fines}
            isSuperAdmin={isSuperAdmin}
            isAdmin={isAdmin}
            matches={matches}
            onAssignRating={assignRating}
            onCreateGroupTag={createGroupTag}
            onUpdateMember={updateGroupMember}
            onUpdateProfile={updateProfileAdmin}
            profiles={profiles}
            ratingMap={ratingMap}
            voteScoreMap={voteScoreMap}
            userVoteMap={userVoteMap}
            onVote={votePlayer}
            currentProfileId={profile?.id}
            skills={skills}
            onAddSkill={addSkill}
            onRemoveSkill={removeSkill}
            matchStats={matchStats}
            onUpdateRole={updateMemberRole}
            onNotice={setNotice}
          />
        )}
        {page === "reservations" && (
          <CourtReservationPage
            activeGroupId={activeGroupId}
            profiles={profiles}
            venues={venues}
            matches={sortedMatches}
            attendances={attendances}
            groupTags={collectGroupTags(groupTagRows)}
            isAdmin={isAdmin}
            isSuperAdmin={isSuperAdmin}
            currentUserId={profile?.id}
            onUpdateMatch={editMatch}
            onNotice={setNotice}
            onCreateMatch={(m) => { setMatches((c) => [...c, m]); }}
            onCreateVenue={createVenue}
            onUpdateVenue={updateVenue}
            isDemoMode={isDemoMode}
            reservations={reservations}
            setReservations={setReservations}
          />
        )}
        {page === "radar" && radarApi && (
          <RadarPage key={radarTab} radarApi={radarApi} initialTab={radarTab} hasGroup
            organizer={isAdmin ? {
              isAdmin, isSuperAdmin, groupId: activeGroupId, groupName: activeGroup?.name || "",
              matches: radarCandidates, onPrepareMatch: prepareRadarMatch, onOpenSettings: openRadarSettings,
            } : null} />
        )}
        {page === "tournaments" && !isDemoMode && !rolesResolved && (
          <div className="empty-state compact" role="status" aria-live="polite" data-view="role-check">Verificando tus permisos…</div>
        )}
        {page === "tournaments" && (rolesResolved || isDemoMode) && (
          <TournamentPage activeGroupId={activeGroupId} profiles={profiles} ratingMap={ratingMap}
            isAdmin={isAdmin} isSuperAdmin={isSuperAdmin} isDemoMode={isDemoMode} />
        )}
      </main>

      <footer style={{
        textAlign: "center",
        padding: "2rem 1rem",
        paddingBottom: "100px", // space for bottom nav on mobile
        borderTop: "1px solid var(--border)",
        marginTop: "3rem",
        color: "var(--muted)",
        fontSize: "0.85rem",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "0.5rem"
      }}>
        <div>© {new Date().getFullYear()} F5Manager</div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
          <span>Diseñado y creado por</span>
          <a href="https://innovai.gt" target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "var(--primary)", textDecoration: "none", fontWeight: "bold" }}>
            <span style={{ 
              background: "var(--primary)", 
              color: "white", 
              padding: "2px 6px", 
              borderRadius: "4px", 
              fontSize: "0.75rem",
              letterSpacing: "1px" 
            }}>InnovAI</span>
            Gt
          </a>
        </div>
      </footer>

      <AdBanner sticky={true} adFree={Boolean(groupPlan?.ad_free)} />
      </div>
      </div>

      {/* ── MOBILE BOTTOM NAVIGATION V2 ── */}
      <MobileBottomNav
        navItems={navItems.filter((i) => !i.mobileHidden)}
        moreExtras={[{ id: "appearance", label: "Apariencia", mobileLabel: "Apariencia", icon: <Palette size={18} /> }]}
        activePage={page}
        goToPage={goToPage}
        mobileNavRefs={mobileNavRefs}
      />

      {activeSurveyMatch && (
        <PostMatchSurveyModal 
          match={activeSurveyMatch}
          profile={profile}
          profiles={matchProfiles}
          onClose={() => {
            dismissSurvey(activeSurveyMatch.id, "skipped_survey");
            setActiveSurveyMatch(null);
          }}
          onDone={() => { dismissSurvey(activeSurveyMatch.id, "survey_done"); reloadMatchStats(); }}
          onNotice={setNotice}
        />
      )}
    </div>
  );
}
