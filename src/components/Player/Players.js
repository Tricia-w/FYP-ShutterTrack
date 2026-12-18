import NotificationBell from "../Notifications/NotificationBell";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { QRCodeCanvas } from "qrcode.react";
import { Html5Qrcode } from "html5-qrcode";
import { supabase } from "../../lib/supabase";
import { calculateMatchStats } from "../../utils/matchStats";
import styles from "../Layout/Pages.module.css";
import Loader from "../Loader/Loader";
import useLoadingDelay from "../Loader/LoadingDelay";

const C = {
  text: "var(--text, #0D1B3E)",
  muted: "var(--text-muted, #8892A4)",
  card: "var(--card, #FFFFFF)",
  soft: "var(--soft, #F6F8FF)",
  line: "var(--line, #EEF1F8)",
};

// Always use the public ShuttleTrack URL for player QR codes so they
// can be opened from another phone, Wi-Fi network, or mobile data.
const APP_ORIGIN = "https://fyp-shutter-track.vercel.app";

const PLAYING_LEVEL_OPTIONS = [
  "Lower Beginner",
  "Beginner",
  "Upper Beginner",
  "Lower Intermediate",
  "Intermediate",
  "Upper Intermediate",
  "Lower Advanced",
  "Advanced",
  "Upper Advanced",
  "Elite",
];

const REPORT_REASON_OPTIONS = [
  "Harassment or bullying",
  "Fake or misleading profile",
  "Inappropriate content",
  "Spam or scam",
  "Unsafe behaviour",
  "Impersonation",
  "Other",
];

function SkillBar({ name, val, dim }) {
  return (
    <div className={styles.skillRow}>
      <div className={styles.skillLbl}>{name}</div>
      <div className={styles.skillTrack}>
        <div
          className={styles.skillFill}
          style={{
            width: `${val}%`,
            background: dim
              ? "linear-gradient(90deg,#93b4f5,#bdd1fb)"
              : "linear-gradient(90deg,#1A5FFF,#3B7BFF)",
          }}
        />
      </div>
      <div className={styles.skillVal}>{val}</div>
    </div>
  );
}

function normaliseMatchGender(value) {
  const gender = String(value || "").trim().toLowerCase();

  if (["female", "f", "woman", "women", "girl"].includes(gender)) {
    return "female";
  }

  if (["male", "m", "man", "men", "boy"].includes(gender)) {
    return "male";
  }

  return "";
}

function getPlayingLevelGroup(level) {
  const value = String(level || "").trim();

  if (["Lower Beginner", "Beginner", "Upper Beginner"].includes(value)) {
    return "Beginner";
  }

  if (["Lower Intermediate", "Intermediate", "Upper Intermediate"].includes(value)) {
    return "Intermediate";
  }

  if (["Lower Advanced", "Advanced", "Upper Advanced"].includes(value)) {
    return "Advanced";
  }

  if (value === "Elite") {
    return "Elite";
  }

  return "";
}

function getPartnerMatch(player, criteria, currentPlayer = {}) {
  let score = 0;
  const reasons = [];

  const levelOrder = [
    "Lower Beginner",
    "Beginner",
    "Upper Beginner",
    "Lower Intermediate",
    "Intermediate",
    "Upper Intermediate",
    "Lower Advanced",
    "Advanced",
    "Upper Advanced",
    "Elite",
  ];

  const currentLevelIndex = levelOrder.indexOf(currentPlayer.level);
  const playerLevelIndex = levelOrder.indexOf(player.level);
  const preferredLevelIndex = levelOrder.indexOf(criteria.level);

  // PARTNER LEVEL
  if (criteria.level === "Any") {
    if (
      currentLevelIndex >= 0 &&
      playerLevelIndex >= 0
    ) {
      const levelGap = Math.abs(
        playerLevelIndex - currentLevelIndex
      );

      if (levelGap === 0) {
        score += 20;
        reasons.push("Similar level");
      } else if (levelGap === 1) {
        score += 15;
        reasons.push("Compatible level");
      } else if (levelGap === 2) {
        score += 8;
      }
    } else {
      score += 8;
    }
  } else if (
    preferredLevelIndex >= 0 &&
    playerLevelIndex >= 0
  ) {
    const levelGap = Math.abs(
      playerLevelIndex - preferredLevelIndex
    );

    if (levelGap === 0) {
      score += 25;
      reasons.push("Preferred level");
    } else if (levelGap === 1) {
      score += 12;
      reasons.push("Close to preferred level");
    }
  }

  // PARTNER STATE
  if (criteria.state === "Any") {
    score += 5;
  } else if (player.state === criteria.state) {
    score += 20;
    reasons.push("Same state");
  }

  // PARTNER STYLE
  if (criteria.style === "Any") {
    score += 5;
  } else if (player.style === criteria.style) {
    score += 20;
    reasons.push("Preferred style");
  }

  // GAME TYPE
  if (criteria.gameType === "Singles") {
    const singlesScore =
      Number(player.footwork || 0) +
      Number(player.smash || 0) +
      Number(player.serve || 0) +
      Number(player.defense || 0);

    if (singlesScore >= 280) {
      score += 15;
      reasons.push("Strong singles skills");
    } else if (singlesScore >= 220) {
      score += 9;
    }
  } else {
    if (Number(player.net || 0) >= 70) {
      score += 10;
      reasons.push("Good net play");
    }

    if (Number(player.defense || 0) >= 70) {
      score += 8;
      reasons.push("Strong defense");
    }
  }

  // GOAL
  if (criteria.goal === "Casual") {
    if (
      criteria.state !== "Any" &&
      player.state === criteria.state
    ) {
      score += 8;
    }

    if (
      ["All-round", "Defensive"].includes(player.style)
    ) {
      score += 8;
      reasons.push("Good casual fit");
    }
  }

  if (criteria.goal === "Training") {
    const weakness = String(
      currentPlayer.weakness || ""
    )
      .trim()
      .toLowerCase();

    let coversWeakness = false;

    if (
      weakness.includes("defen") &&
      Number(player.defense || 0) >= 75
    ) {
      coversWeakness = true;
    } else if (
      weakness.includes("net") &&
      Number(player.net || 0) >= 75
    ) {
      coversWeakness = true;
    } else if (
      weakness.includes("smash") &&
      Number(player.smash || 0) >= 75
    ) {
      coversWeakness = true;
    } else if (
      weakness.includes("footwork") &&
      Number(player.footwork || 0) >= 75
    ) {
      coversWeakness = true;
    } else if (
      weakness.includes("drop") &&
      Number(player.dropShot || 0) >= 75
    ) {
      coversWeakness = true;
    } else if (
      weakness.includes("serve") &&
      Number(player.serve || 0) >= 75
    ) {
      coversWeakness = true;
    }

    if (coversWeakness) {
      score += 18;
      reasons.push("Covers your weakness");
    }

    const currentStyle = String(
      currentPlayer.style || ""
    ).trim();

    if (
      ["Aggressive", "Attacking"].includes(currentStyle) &&
      ["Defensive", "All-round"].includes(player.style)
    ) {
      score += 10;
      reasons.push("Complementary style");
    } else if (
      currentStyle === "Defensive" &&
      ["Aggressive", "Attacking", "All-round"].includes(player.style)
    ) {
      score += 10;
      reasons.push("Complementary style");
    }
  }

  if (criteria.goal === "Tournament") {
    const matches = Number(player.matches || 0);
    const winRate = Number(player.winRate || 0);

    if (matches >= 10) {
      score += 10;
      reasons.push("Match experience");
    } else if (matches >= 5) {
      score += 6;
    }

    if (winRate >= 60) {
      score += 12;
      reasons.push("Strong win rate");
    } else if (winRate >= 50) {
      score += 7;
    }

    if (
      currentLevelIndex >= 0 &&
      playerLevelIndex >= currentLevelIndex
    ) {
      score += 8;
      reasons.push("Tournament-ready level");
    }
  }

  return {
    score: Math.min(Math.round(score), 100),
    reasons: [...new Set(reasons)].slice(0, 4),
  };
}

function FormSelect({ label, value, onChange, options }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <label
        style={{
          display: "block",
          fontSize: 11,
          fontWeight: 700,
          color: C.muted,
          marginBottom: 6,
          letterSpacing: 1,
          textTransform: "uppercase",
        }}
      >
        {label}
      </label>

      <select
        className={styles.formSelect}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        style={{ width: "100%" }}
      >
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </div>
  );
}

function SmallInfo({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: C.muted, marginBottom: 2 }}>
        {label}
      </div>
      <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>
        {value || "—"}
      </div>
    </div>
  );
}

function calculateAgeFromDob(dateOfBirth) {
  if (!dateOfBirth) return null;

  const birthDate = new Date(dateOfBirth);
  const today = new Date();

  if (Number.isNaN(birthDate.getTime())) return null;

  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDifference = today.getMonth() - birthDate.getMonth();

  if (
    monthDifference < 0 ||
    (monthDifference === 0 && today.getDate() < birthDate.getDate())
  ) {
    age -= 1;
  }

  return age >= 0 ? age : null;
}

function calculateExperienceYears(dateOfBirth, startedPlayingAge, fallback = 0) {
  const currentAge = calculateAgeFromDob(dateOfBirth);
  const startAge = Number(startedPlayingAge);

  if (
    currentAge !== null &&
    startedPlayingAge !== null &&
    startedPlayingAge !== undefined &&
    startedPlayingAge !== "" &&
    Number.isFinite(startAge) &&
    startAge >= 0 &&
    startAge <= currentAge
  ) {
    return currentAge - startAge;
  }

  return Number(fallback || 0);
}

function calculatePlayerExperience(player = {}) {
  const calculated = calculateExperienceYears(
    player.date_of_birth,
    player.started_playing_age,
    player.experience_years ?? player.years_experience
  );

  if (calculated > 0) {
    return calculated;
  }

  const sinceYear = Number(String(player.since || "").trim());
  const currentYear = new Date().getFullYear();

  if (
    Number.isInteger(sinceYear) &&
    sinceYear >= 1900 &&
    sinceYear <= currentYear
  ) {
    return currentYear - sinceYear;
  }

  return 0;
}

function formatPlayerMatchDate(dateValue) {
  if (!dateValue) return "—";

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) {
    return String(dateValue);
  }

  return date.toLocaleDateString("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getPlayerMatchResultInfo(result) {
  const value = String(result || "").trim().toLowerCase();

  if (["w", "win", "won"].includes(value)) {
    return {
      label: "WIN",
      color: "#16A34A",
      background: "#F0FDF4",
      border: "#BBF7D0",
    };
  }

  if (["l", "loss", "lost"].includes(value)) {
    return {
      label: "LOSS",
      color: "#DC2626",
      background: "#FEF2F2",
      border: "#FECACA",
    };
  }

  return {
    label: String(result || "—").toUpperCase(),
    color: C.muted,
    background: C.soft,
    border: C.line,
  };
}

function getPlayerMatchOpponent(match = {}) {
  if (String(match.match_type || "").toLowerCase() === "singles") {
    return String(match.opponent_name || "").trim();
  }

  return [match.opponent_name, match.opponent_name2]
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(" & ");
}

function getPlayerMatchScore(match = {}) {
  return [match.score1, match.score2, match.score3]
    .map((score) => String(score || "").trim())
    .filter(Boolean)
    .join(", ");
}


function normalisePlayerName(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function matchHasOpponentName(match = {}, playerName = "") {
  const targetName = normalisePlayerName(playerName);
  if (!targetName) return false;

  return [match.opponent_name, match.opponent_name2]
    .map(normalisePlayerName)
    .filter(Boolean)
    .includes(targetName);
}

function resultIsWin(result) {
  return ["w", "win", "won"].includes(
    String(result || "").trim().toLowerCase()
  );
}

function resultIsLoss(result) {
  return ["l", "loss", "lost"].includes(
    String(result || "").trim().toLowerCase()
  );
}

function getHeadToHeadFromViewerMatches(matches = [], opponentName = "") {
  const relevantMatches = matches
    .filter((match) => matchHasOpponentName(match, opponentName))
    .sort((a, b) => {
      const aTime = new Date(a.match_date || a.created_at || 0).getTime();
      const bTime = new Date(b.match_date || b.created_at || 0).getTime();
      return bTime - aTime;
    });

  return {
    count: relevantMatches.length,
    wins: relevantMatches.filter((match) => resultIsWin(match.result)).length,
    losses: relevantMatches.filter((match) => resultIsLoss(match.result)).length,
    lastPlayed:
      relevantMatches.length > 0
        ? formatPlayerMatchDate(relevantMatches[0].match_date)
        : "—",
  };
}

function getHeadToHeadFromTargetMatches(matches = [], currentPlayerName = "") {
  const relevantMatches = matches
    .filter((match) => matchHasOpponentName(match, currentPlayerName))
    .sort((a, b) => {
      const aTime = new Date(a.match_date || a.created_at || 0).getTime();
      const bTime = new Date(b.match_date || b.created_at || 0).getTime();
      return bTime - aTime;
    });

  return {
    count: relevantMatches.length,
    // Result is stored from the selected player's perspective,
    // so invert it to show the current user's H2H record.
    wins: relevantMatches.filter((match) => resultIsLoss(match.result)).length,
    losses: relevantMatches.filter((match) => resultIsWin(match.result)).length,
    lastPlayed:
      relevantMatches.length > 0
        ? formatPlayerMatchDate(relevantMatches[0].match_date)
        : "—",
  };
}


function getMainEquipmentFromEquipment(equipment = null, player = {}) {
  const rackets = Array.isArray(equipment?.rackets)
    ? equipment.rackets
    : [];

  if (rackets.length > 0) {
    const mainRacket =
      rackets.find((racket) => racket?.isMain === true) ||
      rackets[0];

    return {
      racket:
        String(mainRacket?.name || "").trim() ||
        String(equipment?.racket || "").trim() ||
        String(player?.racket || "").trim() ||
        "—",
      stringName:
        String(mainRacket?.string || "").trim() ||
        String(equipment?.string || "").trim() ||
        String(player?.string || player?.string_name || "").trim() ||
        "—",
      stringTension:
        mainRacket?.tension !== null &&
        mainRacket?.tension !== undefined &&
        mainRacket?.tension !== ""
          ? Number(mainRacket.tension)
          : equipment?.tension_lbs !== null &&
              equipment?.tension_lbs !== undefined &&
              equipment?.tension_lbs !== ""
            ? Number(equipment.tension_lbs)
            : player?.tension_lbs !== null &&
                player?.tension_lbs !== undefined &&
                player?.tension_lbs !== ""
              ? Number(player.tension_lbs)
              : player?.string_tension !== null &&
                  player?.string_tension !== undefined &&
                  player?.string_tension !== ""
                ? Number(player.string_tension)
                : null,
      shoes:
        String(equipment?.shoes || player?.shoes || "").trim() ||
        "—",
    };
  }

  // Backward compatibility with the previous single-racket equipment fields.
  return {
    racket:
      String(equipment?.racket || player?.racket || "").trim() ||
      "—",
    stringName:
      String(
        equipment?.string ||
          player?.string ||
          player?.string_name ||
          ""
      ).trim() || "—",
    stringTension:
      equipment?.tension_lbs !== null &&
      equipment?.tension_lbs !== undefined &&
      equipment?.tension_lbs !== ""
        ? Number(equipment.tension_lbs)
        : player?.tension_lbs !== null &&
            player?.tension_lbs !== undefined &&
            player?.tension_lbs !== ""
          ? Number(player.tension_lbs)
          : player?.string_tension !== null &&
              player?.string_tension !== undefined &&
              player?.string_tension !== ""
            ? Number(player.string_tension)
            : null,
    shoes:
      String(equipment?.shoes || player?.shoes || "").trim() ||
      "—",
  };
}

function ReportModal({ target, submitting, onClose, onSubmit }) {
  const [reason, setReason] = useState(REPORT_REASON_OPTIONS[0]);
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setReason(REPORT_REASON_OPTIONS[0]);
    setDetails("");
    setError("");
  }, [target?.id, target?.type]);

  if (!target) return null;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!reason) return setError("Please choose a report reason.");
    if (reason === "Other" && !details.trim()) return setError("Please explain the report.");
    setError("");
    await onSubmit({ reason, details: details.trim() });
  };

  return (
    <div role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !submitting) onClose();
    }} style={{ position: "fixed", inset: 0, zIndex: 3000, background: "rgba(13, 27, 62, 0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }}>
      <form onSubmit={handleSubmit} style={{ width: "min(520px, 100%)", background: C.card, border: `1px solid ${C.line}`, borderRadius: 18, padding: 20, boxShadow: "0 24px 60px rgba(13,27,62,0.25)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800, color: C.text }}>Report {target.type}</div>
            <div style={{ marginTop: 4, fontSize: 12, color: C.muted }}>Report {target.name} to the ShuttleTrack administrator.</div>
          </div>
          <button type="button" onClick={onClose} disabled={submitting} aria-label="Close report form" style={{ width: 32, height: 32, borderRadius: 999, border: `1px solid ${C.line}`, background: C.card, color: C.muted, cursor: submitting ? "wait" : "pointer", fontSize: 18 }}>×</button>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={{ display: "block", marginBottom: 6, fontSize: 11, fontWeight: 800, color: C.muted, textTransform: "uppercase", letterSpacing: 0.7 }}>Reason</label>
          <select className={styles.formSelect} value={reason} onChange={(event) => setReason(event.target.value)} disabled={submitting} style={{ width: "100%" }}>
            {REPORT_REASON_OPTIONS.map((option) => <option key={option}>{option}</option>)}
          </select>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={{ display: "block", marginBottom: 6, fontSize: 11, fontWeight: 800, color: C.muted, textTransform: "uppercase", letterSpacing: 0.7 }}>Details</label>
          <textarea className={styles.formInput} rows={5} maxLength={1000} value={details} onChange={(event) => setDetails(event.target.value)} disabled={submitting} placeholder="Describe what happened. Do not include passwords or private financial information." style={{ width: "100%", resize: "vertical", fontFamily: "inherit" }} />
          <div style={{ marginTop: 5, textAlign: "right", fontSize: 10, color: C.muted }}>{details.length}/1000</div>
        </div>

        {error && <div style={{ marginBottom: 14, padding: 11, borderRadius: 10, background: "#FEF2F2", color: "#B91C1C", fontSize: 12 }}>{error}</div>}

        <div style={{ padding: 12, borderRadius: 11, background: "#FFF7ED", color: "#9A3412", fontSize: 11, lineHeight: 1.6, marginBottom: 16 }}>
          Reports are reviewed by an administrator. Submitting a false report may lead to account action.
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 9 }}>
          <button type="button" className={styles.btnOutline} onClick={onClose} disabled={submitting}>Cancel</button>
          <button type="submit" disabled={submitting} style={{ border: "none", borderRadius: 10, padding: "9px 15px", background: "#DC2626", color: "#FFFFFF", fontSize: 12, fontWeight: 800, cursor: submitting ? "wait" : "pointer", opacity: submitting ? 0.65 : 1 }}>{submitting ? "Submitting..." : "Submit report"}</button>
        </div>
      </form>
    </div>
  );
}

function PlayerDetail({ p, isPartner, onAddOpponent, onRemoveOpponent, onAddPartner, onCancelPartnerRequest, onRemovePartner, onAddFavourite, onRemoveFavourite, onReport, onChatPlayer }) {
  const streakColor = p.streak?.startsWith("W") ? "#16a34a" : "#DC2626";
  const [showVerificationDetails, setShowVerificationDetails] = useState(false);
  const [showPlayingVideos, setShowPlayingVideos] = useState(false);

  const playingVideos =
    Array.isArray(p.playingVideos) && p.playingVideos.length > 0
      ? p.playingVideos.slice(0, 3)
      : p.videoUrl
        ? [{ url: p.videoUrl, title: p.videoTitle || "Playing video" }]
        : [];

  const verificationPlayerCount = Number(p.verificationPlayerCount || 0);
  const verificationCoachCount = Number(p.verificationCoachCount || 0);
  const verificationCount = verificationPlayerCount + verificationCoachCount;

  const verificationLabel =
    verificationCoachCount > 0 && verificationPlayerCount > 0
      ? `Coach + ${verificationPlayerCount} player${verificationPlayerCount === 1 ? "" : "s"}`
      : verificationCoachCount > 0
        ? "Coach verified"
        : verificationPlayerCount > 0
          ? `Verified by ${verificationPlayerCount} player${verificationPlayerCount === 1 ? "" : "s"}`
          : "Not verified";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className={styles.card}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
          {p.avatarUrl ? (
            <img
              src={p.avatarUrl}
              alt={`${p.name} profile`}
              style={{
                width: 48,
                height: 48,
                borderRadius: "50%",
                objectFit: "cover",
                flexShrink: 0,
              }}
            />
          ) : (
            <div
              className={styles.av}
              style={{ width: 48, height: 48, fontSize: 16, flexShrink: 0 }}
            >
              {p.init}
            </div>
          )}
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: C.text }}>{p.name}</div>
            <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{p.club} · {p.state}</div>
            <div style={{ marginTop: 6, display: "flex", gap: 4, flexWrap: "wrap" }}>
              <span className={styles.badgeBlue}>{p.level}</span>
              <span className={styles.badgeGray}>{p.style}</span>
              {p.isOpp && <span className={styles.badgeAmber}>Opponent</span>}
              {isPartner && <span className={styles.badgeGreen}>Partner</span>}
              {p.isFavourite && <span className={styles.badgeBlue}>Favourite</span>}
            </div>
          </div>
        </div>

        {p.ig && (
          <div style={{ marginBottom: 14 }}>
            <a href={`https://instagram.com/${p.ig.replace("@", "")}`} target="_blank" rel="noreferrer" style={{ display: "inline-flex", padding: "4px 12px", background: "#FFF0F6", border: "1px solid #FBC8DC", borderRadius: 20, textDecoration: "none" }}>
              <span style={{ fontSize: 11, color: "#B5305A", fontWeight: 600 }}>{p.ig}</span>
            </a>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 16 }}>
          {[
            { label: "Matches", value: p.matches, color: C.text },
            { label: "Win rate", value: `${p.winRate}%`, color: "#1A5FFF" },
            { label: "Streak", value: p.streak, color: streakColor },
          ].map((stat) => (
            <div key={stat.label} style={{ background: C.soft, borderRadius: 10, padding: 10, textAlign: "center" }}>
              <div style={{ fontSize: 10, color: C.muted }}>{stat.label}</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: stat.color }}>{stat.value}</div>
            </div>
          ))}
        </div>

        <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: 14, marginBottom: 16 }}>
          <div className={styles.cardTitle}>Latest matches</div>
          {p.latestMatches?.length > 0 ? (
            <div style={{ borderRadius: 12, background: C.soft, border: `1px solid ${C.line}`, overflow: "hidden" }}>
              {p.latestMatches.map((match, index) => {
                const resultInfo = getPlayerMatchResultInfo(match.result);
                const opponent = getPlayerMatchOpponent(match);
                const score = getPlayerMatchScore(match);
                return (
                  <div key={match.id || index} style={{ padding: "12px 14px", borderBottom: index !== p.latestMatches.length - 1 ? `1px solid ${C.line}` : "none" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{opponent ? `vs ${opponent}` : "Match"}</div>
                        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 5, marginTop: 3, fontSize: 10, color: C.muted }}>
                          {match.match_type && <><span>{match.match_type}</span><span>·</span></>}
                          <span>{formatPlayerMatchDate(match.match_date)}</span>
                        </div>
                      </div>
                      {score && <div style={{ flexShrink: 0, fontSize: 13, fontWeight: 700, color: C.text, whiteSpace: "nowrap" }}>{score}</div>}
                      <div style={{ flexShrink: 0, minWidth: 50, textAlign: "center", padding: "5px 9px", borderRadius: 999, background: resultInfo.background, border: `1px solid ${resultInfo.border}`, color: resultInfo.color, fontSize: 10, fontWeight: 700, whiteSpace: "nowrap" }}>{resultInfo.label}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ padding: "16px", borderRadius: 12, background: C.soft, border: `1px solid ${C.line}`, color: C.muted, fontSize: 12, textAlign: "center" }}>No match records yet.</div>
          )}
        </div>

        <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: 14 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
              marginBottom: 10,
            }}
          >
            <div className={styles.cardTitle} style={{ marginBottom: 0 }}>
              Skill profile
            </div>

            <button
              type="button"
              onClick={() => {
                if (verificationCount > 0) {
                  setShowVerificationDetails(true);
                }
              }}
              disabled={verificationCount === 0}
              title={
                verificationCount > 0
                  ? "View verification details"
                  : "This skill profile has not been verified yet"
              }
              style={{
                border: "none",
                borderRadius: 999,
                padding: "5px 9px",
                fontSize: 10,
                fontWeight: 700,
                cursor: verificationCount > 0 ? "pointer" : "default",
                color:
                  verificationCoachCount > 0
                    ? "#7C3AED"
                    : verificationPlayerCount > 0
                      ? "#059669"
                      : C.muted,
                background:
                  verificationCoachCount > 0
                    ? "#F3E8FF"
                    : verificationPlayerCount > 0
                      ? "#ECFDF5"
                      : C.soft,
              }}
            >
              {verificationCount > 0 ? "✓ " : ""}
              {verificationLabel}
            </button>
          </div>

          <SkillBar name="Smash" val={p.smash} />
          <SkillBar name="Footwork" val={p.footwork} />
          <SkillBar name="Defense" val={p.defense} />
          <SkillBar name="Net play" val={p.net} />
          <SkillBar name="Drop shot" val={p.dropShot} dim />
          <SkillBar name="Serve" val={p.serve} dim />
        </div>
      </div>

      {showVerificationDetails && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowVerificationDetails(false);
            }
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 3400,
            background: "rgba(13, 27, 62, 0.48)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 18,
          }}
        >
          <div
            style={{
              width: "min(650px, 100%)",
              maxHeight: "88vh",
              overflowY: "auto",
              background: C.card,
              borderRadius: 20,
              padding: 22,
              boxShadow: "0 24px 60px rgba(13,27,62,0.28)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 12,
                marginBottom: 16,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 20,
                    fontWeight: 800,
                    color: C.text,
                  }}
                >
                  Verification Details
                </div>
                <div
                  style={{
                    marginTop: 5,
                    fontSize: 12,
                    lineHeight: 1.55,
                    color: C.muted,
                  }}
                >
                  These are independent ratings submitted for {p.name}&apos;s initial skill assessment. Current skill ratings may have changed since verification.
                </div>
              </div>

              <button
                type="button"
                aria-label="Close verification details"
                onClick={() => setShowVerificationDetails(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  border: `1px solid ${C.line}`,
                  background: C.soft,
                  color: C.muted,
                  cursor: "pointer",
                  fontSize: 18,
                  flexShrink: 0,
                }}
              >
                ×
              </button>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              {(p.verificationDetails || []).map((item, index) => {
                const isCoachVerification = item.verifier_role === "coach";
                const roleLabel = isCoachVerification ? "Coach" : "Player";
                const accent = isCoachVerification ? "#7C3AED" : "#059669";

                return (
                  <div
                    key={item.id || index}
                    style={{
                      border: `1px solid ${C.line}`,
                      borderRadius: 14,
                      padding: 14,
                      background: C.card,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 10,
                        flexWrap: "wrap",
                        marginBottom: 12,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color: accent,
                          background: isCoachVerification ? "#F3E8FF" : "#ECFDF5",
                          borderRadius: 999,
                          padding: "5px 9px",
                        }}
                      >
                        Verified by {roleLabel}
                      </span>

                      <span
                        style={{
                          fontSize: 10,
                          color: C.muted,
                        }}
                      >
                        {item.verified_at
                          ? new Date(item.verified_at).toLocaleDateString("en-MY", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })
                          : ""}
                      </span>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(2, minmax(0,1fr))",
                        gap: 8,
                      }}
                    >
                      {[
                        ["Smash", "smash", p.smash],
                        ["Defense", "defense", p.defense],
                        ["Footwork", "footwork", p.footwork],
                        ["Drop shot", "drop_shot", p.dropShot],
                        ["Net play", "net_play", p.net],
                        ["Serve", "serve", p.serve],
                      ].map(([label, key, ownValue]) => (
                        <div
                          key={key}
                          style={{
                            padding: "9px 10px",
                            borderRadius: 10,
                            background: C.soft,
                            border: `1px solid ${C.line}`,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 10,
                              color: C.muted,
                              marginBottom: 4,
                            }}
                          >
                            {label}
                          </div>

                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                              fontSize: 11,
                            }}
                          >
                            <span style={{ color: C.text }}>
                              Latest self-rating: <strong>{Number(ownValue ?? 0)}</strong>
                            </span>
                            <span style={{ color: accent }}>
                              {roleLabel}: <strong>{Number(item[key] ?? ownValue ?? 0)}</strong>
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {item.feedback && (
                      <div
                        style={{
                          marginTop: 10,
                          padding: "10px 11px",
                          borderRadius: 10,
                          background: isCoachVerification ? "#FAF5FF" : "#F0FDF4",
                          border: `1px solid ${C.line}`,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 10,
                            fontWeight: 800,
                            color: accent,
                            marginBottom: 5,
                            textTransform: "uppercase",
                            letterSpacing: 0.5,
                          }}
                        >
                          Feedback
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            color: C.text,
                            lineHeight: 1.55,
                            whiteSpace: "pre-wrap",
                          }}
                        >
                          {item.feedback}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                marginTop: 18,
              }}
            >
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => setShowVerificationDetails(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {p.hasHeadToHead && (
        <div className={styles.card}>
          <div className={styles.cardTitle}>Head-to-head vs you</div>
          <div style={{ display: "flex", justifyContent: "space-around", padding: "16px 0", textAlign: "center" }}>
            <div><div style={{ fontSize: 32, fontWeight: 800, color: "#00C48C" }}>{p.w}</div><div style={{ fontSize: 12, color: C.muted }}>Your wins</div></div>
            <div style={{ fontSize: 18, fontWeight: 700, color: C.muted, alignSelf: "center" }}>vs</div>
            <div><div style={{ fontSize: 32, fontWeight: 800, color: "#EF4444" }}>{p.l}</div><div style={{ fontSize: 12, color: C.muted }}>Your losses</div></div>
          </div>
          <div style={{ fontSize: 12, color: C.muted }}>Last played: {p.last}</div>
        </div>
      )}

      <div className={styles.card}>
        <div className={styles.cardTitle}>Player profile</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 12,
          }}
        >
          <SmallInfo label="Playing level" value={p.level} />
          <SmallInfo label="Preferred event" value={p.preferredEvent} />
          <SmallInfo label="Style" value={p.setupStyle || p.style} />
          <SmallInfo label="Strength" value={p.setupStrength} />
          <SmallInfo label="What player are you?" value={p.setupPlayerType} />
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.cardTitle}>About</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <SmallInfo label="Club" value={p.club} />
          <SmallInfo label="Hand" value={p.hand} />

          <SmallInfo
            label="Experience"
            value={
              p.experienceYears > 0
                ? `${p.experienceYears} ${
                    p.experienceYears === 1 ? "year" : "years"
                  }`
                : "—"
            }
          />
          <SmallInfo label="Partner state" value={p.state} />

          {p.showGender && p.gender ? (
            <SmallInfo label="Gender" value={p.gender} />
          ) : (
            <div />
          )}

          <div>
            <div style={{ fontSize: 11, color: C.muted, marginBottom: 6 }}>
              Playing videos
            </div>
            {playingVideos.length > 0 ? (
              <button
                type="button"
                className={styles.btnOutline}
                onClick={() => setShowPlayingVideos(true)}
                style={{
                  width: "100%",
                  minHeight: 42,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 7,
                  borderColor: "#BFDBFE",
                  background: "#EFF6FF",
                  color: "#1A5FFF",
                  fontWeight: 800,
                }}
              >
                ▶ View Playing Videos ({playingVideos.length})
              </button>
            ) : (
              <div
                style={{
                  minHeight: 42,
                  borderRadius: 10,
                  border: `1px dashed ${C.line}`,
                  background: C.soft,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 10,
                  color: C.muted,
                  fontSize: 11,
                  textAlign: "center",
                }}
              >
                No playing videos shared
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.cardTitle}>Equipment</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 12,
          }}
        >
          <SmallInfo label="Racket" value={p.racket} />
          <SmallInfo label="String" value={p.stringName} />
          <SmallInfo
            label="String tension"
            value={
              p.stringTension !== null &&
              p.stringTension !== undefined &&
              p.stringTension !== ""
                ? `${p.stringTension} lbs`
                : "—"
            }
          />
          <SmallInfo label="Shoes" value={p.shoes} />
        </div>

        <div
          style={{
            marginTop: 10,
            fontSize: 10,
            color: C.muted,
          }}
        >
          Main racket setup
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {isPartner ? (
          <button className={styles.btnOutline} style={{ width: "100%", color: "#DC2626", borderColor: "#FECACA", background: "#FEF2F2" }} onClick={() => onRemovePartner(p)}>Remove partner</button>
        ) : p.partnerRequestStatus === "pending" ? (
          <button className={styles.btnOutline} style={{ width: "100%", color: "#DC2626", borderColor: "#FECACA", background: "#FEF2F2" }} onClick={() => onCancelPartnerRequest(p)}>Cancel request</button>
        ) : (
          <button className={styles.btnPrimary} style={{ width: "100%" }} onClick={() => onAddPartner(p)}>Request partner</button>
        )}

        {p.isOpp ? (
          <button className={styles.btnOutline} style={{ width: "100%", color: "#DC2626", borderColor: "#FECACA", background: "#FEF2F2" }} onClick={() => onRemoveOpponent(p)}>Remove opponent</button>
        ) : (
          <button className={styles.btnOutline} style={{ width: "100%" }} onClick={() => onAddOpponent(p)}>+ Add opponent</button>
        )}
      </div>

      {p.isFavourite ? (
        <button type="button" className={styles.btnOutline} onClick={() => onRemoveFavourite(p)} style={{ width: "100%", color: "#B45309", borderColor: "#FDE68A", background: "#FFFBEB" }}>★ Remove from favourites</button>
      ) : (
        <button type="button" className={styles.btnOutline} onClick={() => onAddFavourite(p)} style={{ width: "100%", color: "#1A5FFF", borderColor: "#BFDBFE", background: "#EFF6FF" }}>☆ Add to favourites</button>
      )}

      <button type="button" className={styles.btnPrimary} onClick={() => onChatPlayer(p)} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
        <span aria-hidden="true">💬</span> Chat with player
      </button>

      <button type="button" className={styles.btnOutline} onClick={() => onReport(p)} style={{ width: "100%", color: "#DC2626", borderColor: "#FECACA", background: "#FFF7F7" }}>Report player</button>

      {showPlayingVideos && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowPlayingVideos(false);
            }
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 3500,
            background: "rgba(13, 27, 62, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 18,
          }}
        >
          <div
            style={{
              width: "min(900px, 100%)",
              maxHeight: "88vh",
              overflowY: "auto",
              background: C.card,
              border: `1px solid ${C.line}`,
              borderRadius: 20,
              padding: 20,
              boxShadow: "0 24px 60px rgba(13,27,62,0.28)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 12,
                marginBottom: 16,
              }}
            >
              <div>
                <div style={{ fontSize: 20, fontWeight: 800, color: C.text }}>
                  {p.name}&apos;s Playing Videos
                </div>
                <div style={{ marginTop: 4, fontSize: 12, color: C.muted }}>
                  Videos selected by the player to show on the public profile.
                </div>
              </div>

              <button
                type="button"
                aria-label="Close playing videos"
                onClick={() => setShowPlayingVideos(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  border: `1px solid ${C.line}`,
                  background: C.soft,
                  color: C.muted,
                  cursor: "pointer",
                  fontSize: 18,
                  flexShrink: 0,
                }}
              >
                ×
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: 14,
              }}
            >
              {playingVideos.map((video, index) => (
                <div
                  key={video.id || video.url || index}
                  style={{
                    border: `1px solid ${C.line}`,
                    borderRadius: 14,
                    overflow: "hidden",
                    background: C.soft,
                  }}
                >
                  <video
                    src={video.url}
                    controls
                    preload="metadata"
                    title={video.title || `Playing video ${index + 1}`}
                    style={{
                      width: "100%",
                      aspectRatio: "16 / 9",
                      background: "#0F172A",
                      display: "block",
                      objectFit: "cover",
                    }}
                  />
                  <div
                    style={{
                      padding: "10px 12px",
                      fontSize: 12,
                      fontWeight: 700,
                      color: C.text,
                    }}
                  >
                    {video.title || `Playing video ${index + 1}`}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CoachStatusBadge({ status }) {
  if (status === "accepted") return <span className={styles.badgeGreen}>My coach</span>;
  if (status === "pending") return <span className={styles.badgeAmber}>Request pending</span>;
  if (status === "rejected") {
    return <span style={{ display: "inline-flex", alignItems: "center", borderRadius: 999, padding: "3px 8px", background: "#FEF2F2", color: "#DC2626", fontSize: 10, fontWeight: 700 }}>Request declined</span>;
  }
  return null;
}

function getWhatsAppNumber(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return `60${digits.slice(1)}`;
  return digits;
}

function getCoachVenueMapEmbedUrl(venue, state) {
  const locationText = [venue?.venueName, venue?.venueAddress, state]
    .filter(value => value && value !== "-" && value !== "—")
    .join(", ");
  if (!locationText) return "";
  return `https://www.google.com/maps?q=${encodeURIComponent(locationText)}&output=embed`;
}

function CoachDetail({
  coach,
  onRequest,
  onCancel,
  onAcceptIncoming,
  onDeclineIncoming,
  onReport,
  onRequestClub,
  onCancelClubRequest,
  onSaveReview,
}) {
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);
  const [reviewRating, setReviewRating] = useState(coach.myReview?.rating || 0);
  const [reviewText, setReviewText] = useState(coach.myReview?.review_text || "");
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewError, setReviewError] = useState("");

  const contactPhone = String(coach.phone || "").trim();
  const whatsappNumber = getWhatsAppNumber(contactPhone);
  const hasContactPhone = /^\d{7,15}$/.test(whatsappNumber);
  const instagramHandle = String(coach.instagram || "").trim()
    .replace(/^https?:\/\/(?:www\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .split(/[/?#]/)[0];
  const hasInstagram = /^[a-zA-Z0-9._]{1,30}$/.test(instagramHandle);

  const requestStatus = coach.requestStatus;
  const requestSentByCoach =
    requestStatus === "pending" && coach.requestedBy === "coach";

  const latestReviews = Array.isArray(coach.latestReviews)
    ? coach.latestReviews
    : [];
  const reviewCount = Number(coach.reviewCount || 0);
  const averageRating = Number(coach.averageRating || 0);
  const myReview = coach.myReview || null;

  useEffect(() => {
    setReviewRating(coach.myReview?.rating || 0);
    setReviewText(coach.myReview?.review_text || "");
    setShowReviewForm(false);
    setShowAllReviews(false);
    setReviewError("");
  }, [coach.id, coach.requestMessage, coach.myReview]);

  const requestButtonLabel = ["rejected", "cancelled", "removed"].includes(requestStatus)
    ? "Send request again"
    : "Request coach";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className={styles.card}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16 }}>
          {coach.avatarUrl ? (
            <img src={coach.avatarUrl} alt={`${coach.name} profile`} style={{ width: 52, height: 52, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
          ) : (
            <div className={styles.av} style={{ width: 52, height: 52, fontSize: 17, flexShrink: 0 }}>{coach.init}</div>
          )}

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: C.text }}>{coach.name}</div>
            <div style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>{coach.club} · {coach.state}</div>
            {coach.headline && <div style={{ fontSize: 12, color: C.text, marginTop: 7, lineHeight: 1.5 }}>{coach.headline}</div>}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 7 }}>
              <span className={styles.badgeBlue}>{coach.coachingLevel}</span>
              {coach.isAccepting ? <span className={styles.badgeGreen}>Accepting players</span> : <span className={styles.badgeGray}>Not accepting players</span>}
              <CoachStatusBadge status={requestStatus} />
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
          <div style={{ background: C.soft, borderRadius: 12, padding: 12, textAlign: "center" }}>
            <div style={{ fontSize: 10, color: C.muted }}>Experience</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: "#1A5FFF" }}>{coach.yearsExperience} year{coach.yearsExperience === 1 ? "" : "s"}</div>
          </div>
          <div style={{ background: C.soft, borderRadius: 12, padding: 12, textAlign: "center" }}>
            <div style={{ fontSize: 10, color: C.muted }}>Player capacity</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: C.text }}>Up to {coach.maxPlayers}</div>
          </div>
        </div>

        <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: 14 }}>
          <div className={styles.cardTitle}>Coaching specialties</div>
          {coach.specialties.length === 0 ? <div style={{ fontSize: 12, color: C.muted }}>No specialties added yet.</div> : (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {coach.specialties.map((specialty) => <span key={specialty} className={styles.badgeBlue}>{specialty}</span>)}
            </div>
          )}
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.cardTitle}>About coach</div>
        <div style={{ fontSize: 13, color: C.text, lineHeight: 1.7, whiteSpace: "pre-wrap" }}>{coach.bio || "This coach has not added a biography yet."}</div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14, marginTop: 18 }}>
          <SmallInfo label="Club" value={coach.club} />
          <SmallInfo label="State" value={coach.state} />
          <SmallInfo label="Coaching level" value={coach.coachingLevel} />
          <SmallInfo label="Primary training venue" value={coach.trainingVenues.find(venue => venue.isPrimary)?.venueName || coach.trainingVenues[0]?.venueName || coach.trainingVenue} />
          <SmallInfo label="Availability" value={coach.availability} />
          <SmallInfo label="Player levels" value={coach.playerLevels.join(", ")} />
          <SmallInfo label="Session types" value={coach.sessionTypes.join(", ")} />
        </div>

        {(hasContactPhone || hasInstagram) && (
          <div style={{ marginTop: 20, paddingTop: 18, borderTop: `1px solid ${C.line}` }}>
            <div className={styles.cardTitle}>Contact information</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(160px, 100%), 1fr))", gap: 14 }}>
              {hasContactPhone && <SmallInfo label="Contact number" value={contactPhone} />}
              {hasInstagram && (
                <SmallInfo label="Instagram" value={
                  <a href={`https://www.instagram.com/${encodeURIComponent(instagramHandle)}/`} target="_blank" rel="noopener noreferrer" style={{ color: "var(--blue, #1A5FFF)", overflowWrap: "anywhere" }}>
                    @{instagramHandle} ↗
                  </a>
                } />
              )}
            </div>
            {hasContactPhone && (
              <a href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hi ${coach.name}, I found your coaching profile on ShuttleTrack and would like to ask about badminton coaching.`)}`} target="_blank" rel="noopener noreferrer" className={styles.btnPrimary} style={{ marginTop: 16, width: "100%", boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, textDecoration: "none" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.5 11.5a8.5 8.5 0 0 1-12.8 7.4L3.5 20l1.1-4.2A8.5 8.5 0 1 1 20.5 11.5Z"/><path d="M9 8c0 3.4 3.6 7 7 7l1-2-2.5-1-1 1c-1.5-.7-2.8-2-3.5-3.5l1-1L10 6l-2 1Z"/></svg>
                WhatsApp coach
              </a>
            )}
          </div>
        )}

        {coach.trainingVenues.length > 0 && (
          <div style={{ marginTop: 20, paddingTop: 18, borderTop: `1px solid ${C.line}` }}>
            <div className={styles.cardTitle}>Training venues</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {coach.trainingVenues.map((venue) => (
                <div key={venue.id} style={{ overflow: "hidden", borderRadius: 14, border: venue.isPrimary ? "1.5px solid #1A5FFF" : `1px solid ${C.line}`, background: C.soft }}>
                  <div style={{ padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: C.text }}>{venue.venueName}</div>
                      {venue.venueAddress && <div style={{ marginTop: 3, fontSize: 11, color: C.muted, lineHeight: 1.5 }}>{venue.venueAddress}</div>}
                    </div>
                    {venue.isPrimary && <span className={styles.badgeBlue}>Primary</span>}
                  </div>
                  {getCoachVenueMapEmbedUrl(venue, coach.state) && 
                    <iframe 
                      title={`${coach.name} ${venue.venueName} map`} 
                      src={getCoachVenueMapEmbedUrl(venue, coach.state)} width="100%" height="220" loading="lazy" referrerPolicy="no-referrer-when-downgrade" 
                      style={{ display: "block", border: 0 }} />}
                  {venue.locationUrl && 
                    <div 
                      style={{ padding: "9px 14px 12px" }}><a 
                      href={venue.locationUrl} 
                      target="_blank" rel="noreferrer" 
                      style={{ color: "#1A5FFF", fontSize: 12, fontWeight: 800, textDecoration: "none" }}
                      >Open in Google Maps ↗</a></div>}
                </div>
              ))}
            </div>
          </div>
        )}



        {(coach.certification || coach.certificationFileUrl || coach.relevantCertificates.length > 0) && (
          <div style={{ marginTop: 22, paddingTop: 18, borderTop: `1px solid ${C.line}` }}>
            <div className={styles.cardTitle}>Certificates</div>
            {(coach.certification || coach.certificationFileUrl) && (
              <div role={coach.certificationFileUrl ? "button" : undefined} tabIndex={coach.certificationFileUrl ? 0 : undefined} onClick={() => { if (coach.certificationFileUrl) window.open(coach.certificationFileUrl, "_blank", "noopener,noreferrer"); }} onKeyDown={(event) => { if (coach.certificationFileUrl && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); window.open(coach.certificationFileUrl, "_blank", "noopener,noreferrer"); } }} style={{ marginTop: 10, padding: 14, borderRadius: 12, border: "1px solid #93B4F5", background: C.soft, cursor: coach.certificationFileUrl ? "pointer" : "default" }} title={coach.certificationFileUrl ? "Click to view certificate" : "No certificate file uploaded"}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                      <div style={{ fontSize: 14, fontWeight: 800, color: C.text }}>{coach.certification || "Certificate uploaded"}</div>
                      <span className={styles.badgeBlue}>Primary</span>
                    </div>
                    {coach.certificationIssuer && <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>Issued by {coach.certificationIssuer}</div>}
                  </div>
                </div>
              </div>
            )}

            {coach.relevantCertificates.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: C.muted, letterSpacing: 0.7, textTransform: "uppercase", marginBottom: 8 }}>Other relevant certificates</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {coach.relevantCertificates.map((certificate) => (
                    <div key={certificate.id} role="button" tabIndex={0} onClick={() => window.open(certificate.file_url, "_blank", "noopener,noreferrer")} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); window.open(certificate.file_url, "_blank", "noopener,noreferrer"); } }} title="Click to view certificate" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "11px 12px", borderRadius: 10, border: `1px solid ${C.line}`, background: C.soft, cursor: "pointer" }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: C.text }}>{certificate.certificate_name}</div>
                        {certificate.issuer && <div style={{ fontSize: 10, color: C.muted, marginTop: 3 }}>Issued by {certificate.issuer}</div>}
                      </div>
                      <span style={{ flexShrink: 0, color: "#1A5FFF", fontSize: 11, fontWeight: 700 }}>Open</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {coach.coachingPhilosophy && <div style={{ marginTop: 16 }}><div className={styles.cardTitle}>Coaching philosophy</div><div style={{ fontSize: 13, color: C.text, lineHeight: 1.7, whiteSpace: "pre-wrap" }}>{coach.coachingPhilosophy}</div></div>}
        {coach.achievements && <div style={{ marginTop: 16 }}><div className={styles.cardTitle}>Achievements</div><div style={{ fontSize: 13, color: C.text, lineHeight: 1.7, whiteSpace: "pre-wrap" }}>{coach.achievements}</div></div>}

        <div
          style={{
            marginTop: 22,
            paddingTop: 18,
            borderTop: `1px solid ${C.line}`,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
              marginBottom: 12,
            }}
          >
            <div>
              <div className={styles.cardTitle} style={{ marginBottom: 3 }}>
                Player reviews
              </div>
              <div style={{ fontSize: 12, color: C.muted }}>
                {reviewCount > 0 ? (
                  <>
                    <strong style={{ color: "#F59E0B" }}>
                      ★ {averageRating.toFixed(1)}
                    </strong>{" "}
                    · {reviewCount} review
                    {reviewCount === 1 ? "" : "s"}
                  </>
                ) : (
                  "No reviews yet"
                )}
              </div>
            </div>

            {requestStatus === "accepted" && (
              <button
                type="button"
                className={styles.btnOutline}
                onClick={() => {
                  setReviewRating(coach.myReview?.rating || 0);
                  setReviewText(coach.myReview?.review_text || "");
                  setReviewError("");
                  setShowReviewForm(true);
                }}
                style={{
                  padding: "7px 12px",
                  color: "#1A5FFF",
                  borderColor: "#BFDBFE",
                  background: "#EFF6FF",
                }}
              >
                {myReview ? "Edit review" : "Write review"}
              </button>
            )}
          </div>

          {latestReviews.length > 0 ? (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {latestReviews.slice(0, 2).map((review) => (
                  <div
                    key={review.id}
                    style={{
                      padding: "11px 12px",
                      borderRadius: 11,
                      background: C.soft,
                      border: `1px solid ${C.line}`,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 10,
                        flexWrap: "wrap",
                        marginBottom: 5,
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 800, color: C.text }}>
                        {review.player_name || "ShuttleTrack player"}
                      </div>
                      <div style={{ fontSize: 11, color: "#F59E0B", fontWeight: 800 }}>
                        {"★".repeat(Number(review.rating || 0))}
                        <span style={{ color: "#D1D5DB" }}>
                          {"★".repeat(Math.max(0, 5 - Number(review.rating || 0)))}
                        </span>
                      </div>
                    </div>

                    {review.review_text && (
                      <div
                        style={{
                          fontSize: 12,
                          color: C.text,
                          lineHeight: 1.55,
                          whiteSpace: "pre-wrap",
                        }}
                      >
                        {review.review_text}
                      </div>
                    )}

                    <div style={{ marginTop: 5, fontSize: 10, color: C.muted }}>
                      {review.updated_at || review.created_at
                        ? new Date(review.updated_at || review.created_at).toLocaleDateString(
                            "en-MY",
                            {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            },
                          )
                        : ""}
                    </div>
                  </div>
                ))}
              </div>

              {reviewCount > 2 && (
                <button
                  type="button"
                  className={styles.btnOutline}
                  onClick={() => setShowAllReviews(true)}
                  style={{
                    width: "100%",
                    marginTop: 10,
                    color: "#1A5FFF",
                    borderColor: "#BFDBFE",
                    background: "#EFF6FF",
                  }}
                >
                  View all reviews ({reviewCount})
                </button>
              )}
            </>
          ) : (
            <div
              style={{
                padding: 13,
                borderRadius: 11,
                background: C.soft,
                border: `1px dashed ${C.line}`,
                color: C.muted,
                fontSize: 12,
                textAlign: "center",
              }}
            >
              No player reviews yet.
            </div>
          )}
        </div>

        {showAllReviews && (
          <div
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setShowAllReviews(false);
              }
            }}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 3550,
              background: "rgba(13, 27, 62, 0.5)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 18,
            }}
          >
            <div
              style={{
                width: "min(640px, 100%)",
                maxHeight: "85vh",
                overflowY: "auto",
                background: C.card,
                borderRadius: 18,
                padding: 20,
                boxShadow: "0 24px 60px rgba(13,27,62,0.28)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 12,
                  marginBottom: 16,
                }}
              >
                <div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: C.text }}>
                    All reviews
                  </div>
                  <div style={{ marginTop: 4, fontSize: 12, color: C.muted }}>
                    ★ {averageRating.toFixed(1)} · {reviewCount} review
                    {reviewCount === 1 ? "" : "s"}
                  </div>
                </div>

                <button
                  type="button"
                  aria-label="Close all reviews"
                  onClick={() => setShowAllReviews(false)}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 999,
                    border: `1px solid ${C.line}`,
                    background: C.soft,
                    color: C.muted,
                    cursor: "pointer",
                    fontSize: 18,
                  }}
                >
                  ×
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {latestReviews.map((review) => (
                  <div
                    key={review.id}
                    style={{
                      padding: 13,
                      borderRadius: 12,
                      background: C.soft,
                      border: `1px solid ${C.line}`,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 10,
                        flexWrap: "wrap",
                        marginBottom: 6,
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 800, color: C.text }}>
                        {review.player_name || "ShuttleTrack player"}
                      </div>
                      <div style={{ fontSize: 12, color: "#F59E0B", fontWeight: 800 }}>
                        {"★".repeat(Number(review.rating || 0))}
                        <span style={{ color: "#D1D5DB" }}>
                          {"★".repeat(Math.max(0, 5 - Number(review.rating || 0)))}
                        </span>
                      </div>
                    </div>

                    {review.review_text && (
                      <div
                        style={{
                          fontSize: 12,
                          color: C.text,
                          lineHeight: 1.6,
                          whiteSpace: "pre-wrap",
                        }}
                      >
                        {review.review_text}
                      </div>
                    )}

                    <div style={{ marginTop: 6, fontSize: 10, color: C.muted }}>
                      {review.updated_at || review.created_at
                        ? new Date(review.updated_at || review.created_at).toLocaleDateString(
                            "en-MY",
                            {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            },
                          )
                        : ""}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {showReviewForm && (
          <div
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !reviewSaving) {
                setShowReviewForm(false);
              }
            }}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 3600,
              background: "rgba(13, 27, 62, 0.5)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 18,
            }}
          >
            <div
              style={{
                width: "min(520px, 100%)",
                background: C.card,
                borderRadius: 18,
                padding: 20,
                boxShadow: "0 24px 60px rgba(13,27,62,0.28)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 12,
                  marginBottom: 16,
                }}
              >
                <div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: C.text }}>
                    {myReview ? "Edit review" : "Review coach"}
                  </div>
                  <div style={{ marginTop: 4, fontSize: 12, color: C.muted }}>
                    Share your experience with {coach.name}.
                  </div>
                </div>

                <button
                  type="button"
                  disabled={reviewSaving}
                  onClick={() => setShowReviewForm(false)}
                  aria-label="Close review form"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 999,
                    border: `1px solid ${C.line}`,
                    background: C.soft,
                    color: C.muted,
                    cursor: "pointer",
                    fontSize: 18,
                  }}
                >
                  ×
                </button>
              </div>

              <div style={{ marginBottom: 14 }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    color: C.muted,
                    textTransform: "uppercase",
                    letterSpacing: 0.6,
                    marginBottom: 7,
                  }}
                >
                  Rating
                </div>

                <div style={{ display: "flex", gap: 6 }}>
                  {[1, 2, 3, 4, 5].map((rating) => (
                    <button
                      key={rating}
                      type="button"
                      disabled={reviewSaving}
                      onClick={() => setReviewRating(rating)}
                      aria-label={`${rating} star rating`}
                      style={{
                        border: "none",
                        background: "transparent",
                        padding: 2,
                        cursor: "pointer",
                        fontSize: 28,
                        color: rating <= reviewRating ? "#F59E0B" : "#D1D5DB",
                      }}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 800,
                    color: C.muted,
                    textTransform: "uppercase",
                    letterSpacing: 0.6,
                    marginBottom: 7,
                  }}
                >
                  Review
                </label>
                <textarea
                  className={styles.formInput}
                  rows={4}
                  maxLength={800}
                  value={reviewText}
                  disabled={reviewSaving}
                  onChange={(event) => setReviewText(event.target.value)}
                  placeholder="Optional: share what was helpful about this coach."
                  style={{
                    width: "100%",
                    resize: "vertical",
                    fontFamily: "inherit",
                  }}
                />
                <div
                  style={{
                    marginTop: 4,
                    textAlign: "right",
                    fontSize: 10,
                    color: C.muted,
                  }}
                >
                  {reviewText.length}/800
                </div>
              </div>

              {reviewError && (
                <div
                  style={{
                    marginBottom: 14,
                    padding: 11,
                    borderRadius: 10,
                    background: "#FEF2F2",
                    color: "#B91C1C",
                    fontSize: 12,
                  }}
                >
                  {reviewError}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 9 }}>
                <button
                  type="button"
                  className={styles.btnOutline}
                  disabled={reviewSaving}
                  onClick={() => setShowReviewForm(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={reviewSaving}
                  onClick={async () => {
                    setReviewSaving(true);
                    setReviewError("");

                    try {
                      if (!Number.isInteger(Number(reviewRating)) || Number(reviewRating) < 1) {
                        throw new Error("Please choose a rating from 1 to 5 stars.");
                      }

                      if (typeof onSaveReview !== "function") {
                        throw new Error("Review function is not ready. Refresh the page and try again.");
                      }

                      await onSaveReview(coach, {
                        rating: reviewRating,
                        reviewText: reviewText.trim(),
                      });
                      setShowReviewForm(false);
                    } catch (error) {
                      setReviewError(error?.message || "Unable to save your review.");
                    } finally {
                      setReviewSaving(false);
                    }
                  }}
                >
                  {reviewSaving ? "Saving..." : myReview ? "Save changes" : "Submit review"}
                </button>
              </div>
            </div>
          </div>
        )}

        {requestStatus === "accepted" && (
          <div style={{ marginTop: 22, paddingTop: 18, borderTop: `1px solid ${C.line}` }}>
            {coach.clubMatch && (
              <div>
                <div className={styles.cardTitle}>Join your coach&apos;s club</div>
                <div style={{ fontSize: 13, color: C.text, lineHeight: 1.6, marginBottom: 12 }}>Your coach is from <strong>{coach.clubMatch.shortName ? `${coach.clubMatch.shortName} · ${coach.clubMatch.name}` : coach.clubMatch.name}</strong>. Joining the club is optional and separate from your coach relationship.</div>
                {coach.clubMembershipStatus === "accepted" ? <span className={styles.badgeGreen}>Already joined</span> : coach.clubMembershipStatus === "pending" ? (
                  <button type="button" className={styles.btnOutline} onClick={() => onCancelClubRequest(coach)} style={{ width: "100%", color: "#DC2626", borderColor: "#FECACA", background: "#FEF2F2" }}>Cancel club request</button>
                ) : (
                  <button type="button" className={styles.btnPrimary} onClick={() => onRequestClub(coach)} disabled={!coach.clubMatch.acceptingMembers} style={{ width: "100%", opacity: coach.clubMatch.acceptingMembers ? 1 : 0.55 }}>{coach.clubMatch.acceptingMembers ? "Request to join club" : "Club is not accepting members"}</button>
                )}
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: coach.clubMatch ? 16 : 0, paddingTop: coach.clubMatch ? 16 : 0, borderTop: coach.clubMatch ? `1px solid ${C.line}` : "none" }}>
              <button type="button" className={styles.btnOutline} onClick={() => onCancel(coach, true)} style={{ width: "100%", color: "#DC2626", borderColor: "#FECACA", background: "#FEF2F2" }}>Remove coach</button>
              <button type="button" className={styles.btnOutline} onClick={() => onReport(coach)} style={{ width: "100%", color: "#DC2626", borderColor: "#FECACA", background: "#FFF7F7" }}>Report coach</button>
            </div>
          </div>
        )}
      </div>

      {(requestStatus === null || requestStatus === "rejected" || requestStatus === "cancelled" || requestStatus === "removed") && (
        <div className={styles.card}>
          <div className={styles.cardTitle}>Request this coach</div>
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 10 }}>Send a request with an optional message about your training goals.</div>
          <button type="button" className={styles.btnPrimary} style={{ width: "100%", opacity: coach.isAccepting ? 1 : 0.55 }} disabled={!coach.isAccepting} onClick={() => onRequest(coach)}>{coach.isAccepting ? requestButtonLabel : "Coach is not accepting players"}</button>
        </div>
      )}

      {requestSentByCoach && (
        <div className={styles.card}>
          <div className={styles.cardTitle}>Coach request received</div>
          <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.6 }}>{coach.name} invited you to connect as their player. Accepting gives the coach access to your synced progress, fitness and assigned training sessions.</div>
          {coach.requestMessage && <div style={{ marginTop: 10, padding: 11, borderRadius: 10, background: C.soft, color: C.text, fontSize: 12, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{coach.requestMessage}</div>}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
            <button type="button" className={styles.btnOutline} onClick={() => onDeclineIncoming(coach)} style={{ color: "#DC2626", borderColor: "#FECACA", background: "#FEF2F2" }}>Decline</button>
            <button type="button" className={styles.btnPrimary} onClick={() => onAcceptIncoming(coach)}>Accept coach</button>
          </div>
        </div>
      )}

      {requestStatus === "pending" && !requestSentByCoach && (
        <div className={styles.card}>
          <div className={styles.cardTitle}>Request sent</div>
          <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.6 }}>The coach can accept or decline this request from the coach page.</div>
          <button className={styles.btnOutline} style={{ width: "100%", marginTop: 12, color: "#DC2626", borderColor: "#FECACA", background: "#FEF2F2" }} onClick={() => onCancel(coach, false)}>Cancel request</button>
        </div>
      )}

      {requestStatus !== "accepted" && <button type="button" className={styles.btnOutline} onClick={() => onReport(coach)} style={{ width: "100%", color: "#DC2626", borderColor: "#FECACA", background: "#FFF7F7" }}>Report coach</button>}
    </div>
  );
}

function normaliseSpecialties(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (typeof value === "string") return value.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

export default function Players() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const notificationTab = searchParams.get("tab");
  const notificationCoachId = searchParams.get("coach");
  const qrPlayerUserId = searchParams.get("player");

  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("");
  const [styleFilter, setStyleFilter] = useState("");
  const [selected, setSelected] = useState(null);
  const [players, setPlayers] = useState([]);

  const [coachSearch, setCoachSearch] = useState("");
  const [coachLevelFilter, setCoachLevelFilter] = useState("");
  const [coachStateFilter, setCoachStateFilter] = useState("");
  const [coachSpecialtyFilter, setCoachSpecialtyFilter] = useState("");
  const [coaches, setCoaches] = useState([]);
  const [selectedCoach, setSelectedCoach] = useState(null);

  const [reportTarget, setReportTarget] = useState(null);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [incomingPartnerRequests, setIncomingPartnerRequests] = useState([]);
  const [pendingOutgoingPartnerRequests, setPendingOutgoingPartnerRequests] = useState([]);
  const [outgoingPartnerError, setOutgoingPartnerError] = useState("");
  const [respondingPartnerId, setRespondingPartnerId] = useState(null);
  const [incomingPartnerError, setIncomingPartnerError] = useState("");
  const incomingPartnerSectionRef = useRef(null);
  const [partnerRequestTarget, setPartnerRequestTarget] = useState(null);
  const [partnerRequestMessage, setPartnerRequestMessage] = useState("");
  const [sendingPartnerRequest, setSendingPartnerRequest] = useState(false);
  const [partnerRequestError, setPartnerRequestError] = useState("");
  const [coachRequestTarget, setCoachRequestTarget] = useState(null);
  const [coachRequestMessage, setCoachRequestMessage] = useState("");
  const [sendingCoachRequest, setSendingCoachRequest] = useState(false);
  const [coachRequestError, setCoachRequestError] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");
  const [currentPlayerMatchProfile, setCurrentPlayerMatchProfile] = useState({
    level: "",
    style: "",
    state: "",
    weakness: "",
    gender: "",
  });
  const [showMyQr, setShowMyQr] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [scannerStarting, setScannerStarting] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [scanSuccess, setScanSuccess] = useState(false);
  const [scanSuccessLabel, setScanSuccessLabel] = useState("");
  const [scanError, setScanError] = useState("");
  const qrScannerRef = useRef(null);
  const scanCloseTimerRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const showLoader = useLoadingDelay(loading, 350);

  const [isMobileDirectory, setIsMobileDirectory] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(max-width: 900px)").matches
      : false
  );
  const [showMobilePlayerDetail, setShowMobilePlayerDetail] = useState(false);
  const [showMobileCoachDetail, setShowMobileCoachDetail] = useState(false);

  const [partnerCriteria, setPartnerCriteria] = useState({
    gameType: "Singles",
    level: "Any",
    style: "Any",
    state: "Any",
    goal: "Training",
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) console.error("Failed to read current user:", userError);

      const [
        publicPlayerResult, profilePlayerResult, equipmentResult, skillResult,
        playerMediaResult, coachResult, coachCertificatesResult, coachVenuesResult,
        clubsResult, acceptedMembershipsResult, playerMatchesResult,
        publicPlayerMatchesResult, directoryAccountsResult,
        playerSetupResult, verificationRequestResult, verificationResult,
        coachReviewsResult,
      ] = await Promise.all([
        supabase.from("public_players").select("*").order("created_at", { ascending: true }),
        supabase.from("player_profiles").select("*").order("display_name", { ascending: true }),
        supabase.from("player_equipment").select("player_id, racket, string, tension_lbs, shoes, rackets"),
        supabase.from("player_skill_ratings").select("*"),
        supabase.from("player_profile_media").select("*").order("created_at", { ascending: false }),
        supabase.from("coach_profiles").select("*").order("display_name", { ascending: true }),
        supabase.from("coach_certifications").select("*").order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
        supabase.from("coach_training_venues").select("*").order("is_primary", { ascending: false }).order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
        supabase.from("clubs").select("id, short_name, name, accepting_members"),
        supabase.from("club_members").select(`user_id,status,clubs (id,short_name,name)`).eq("status", "accepted"),
        supabase.from("player_matches").select(`
          id, player_id, match_type, match_date, partner_name,
          opponent_name, opponent_name2, score1, score2, score3,
          result, created_at
        `).order("match_date", { ascending: false }).order("created_at", { ascending: false }),
        supabase
          .from("public_player_matches")
          .select(`
            *,
            public_players (
              id,
              name
            )
          `)
          .order("match_date", { ascending: false }),
        supabase.rpc("get_directory_visible_accounts"),
        // Read only the public-safe setup fields through an RPC.
        // This avoids player_setup RLS hiding other players' setup rows.
        supabase.rpc("get_public_player_setup_directory"),
        supabase
          .from("skill_verification_requests")
          .select("id, player_user_id, player_profile_id, is_active, created_at")
          .eq("is_active", true)
          .order("created_at", { ascending: false }),
        supabase
          .from("skill_verifications")
          .select(`
            id,
            request_id,
            verifier_user_id,
            verifier_role,
            verified_at,
            smash,
            defense,
            footwork,
            drop_shot,
            net_play,
            serve,
            feedback
          `)
          .order("verified_at", { ascending: false }),
        supabase
          .from("coach_reviews")
          .select(`
            id,
            coach_user_id,
            player_user_id,
            player_name,
            rating,
            review_text,
            created_at,
            updated_at
          `)
          .order("updated_at", { ascending: false }),
      ]);

      if (publicPlayerResult.error) console.error("Failed to load public players:", publicPlayerResult.error);
      if (profilePlayerResult.error) console.error("Failed to load registered player profiles:", profilePlayerResult.error);
      if (equipmentResult.error) console.error("Failed to load player equipment:", equipmentResult.error);
      if (skillResult.error) console.error("Failed to load player skills:", skillResult.error);
      if (playerMediaResult.error) console.error("Failed to load player profile media:", playerMediaResult.error);
      if (coachResult.error) console.error("Failed to load coaches:", coachResult.error);
      if (coachCertificatesResult.error) console.error("Failed to load coach certificates:", coachCertificatesResult.error);
      if (coachVenuesResult.error) console.error("Failed to load coach training venues:", coachVenuesResult.error);
      if (clubsResult.error) console.error("Failed to load clubs:", clubsResult.error);
      if (acceptedMembershipsResult.error) console.error("Failed to load accepted club memberships:", acceptedMembershipsResult.error);
      if (playerMatchesResult.error) console.error("Failed to load player matches:", playerMatchesResult.error);
      if (publicPlayerMatchesResult.error) console.error("Failed to load public player matches:", publicPlayerMatchesResult.error);
      if (directoryAccountsResult.error) console.error("Failed to load visible directory accounts:", directoryAccountsResult.error);
      if (playerSetupResult.error) console.error("Failed to load public player setup directory:", playerSetupResult.error);
      if (verificationRequestResult.error) console.error("Failed to load skill verification requests:", verificationRequestResult.error);
      if (verificationResult.error) console.error("Failed to load skill verifications:", verificationResult.error);
      if (coachReviewsResult.error) console.error("Failed to load coach reviews:", coachReviewsResult.error);

      const acceptedClubByUserId = new Map();
      (acceptedMembershipsResult.data || []).forEach((row) => {
        if (!row?.user_id) return;
        const userId = String(row.user_id);
        if (acceptedClubByUserId.has(userId)) return;
        const club = Array.isArray(row.clubs) ? row.clubs[0] : row.clubs;
        const clubName = String(club?.short_name || club?.name || "").trim();
        if (clubName) acceptedClubByUserId.set(userId, clubName);
      });

      const visibleDirectoryUserIds = new Set(
        (directoryAccountsResult.data || []).map((row) => row?.user_id && String(row.user_id)).filter(Boolean),
      );

      const setupByUserId = new Map();
      (playerSetupResult.data || []).forEach((setupRow) => {
        const setupUserId =
          setupRow?.user_id ||
          setupRow?.player_user_id ||
          null;

        if (!setupUserId) return;

        setupByUserId.set(String(setupUserId), setupRow);
      });

      // Player Profile fields can come from either player_setup or public_players.
      // player_setup has priority because it is the player's latest setup answers.
      const publicPlayerByUserId = new Map();
      const publicPlayerByName = new Map();

      (publicPlayerResult.data || []).forEach((publicPlayer) => {
        if (publicPlayer?.user_id) {
          publicPlayerByUserId.set(
            String(publicPlayer.user_id),
            publicPlayer
          );
        }

        const publicName = String(publicPlayer?.name || "")
          .trim()
          .toLowerCase();

        if (publicName && !publicPlayerByName.has(publicName)) {
          publicPlayerByName.set(publicName, publicPlayer);
        }
      });

      const matchesByProfileId = new Map();
      (playerMatchesResult.data || []).forEach((match) => {
        if (!match.player_id) return;
        const key = String(match.player_id);
        const current = matchesByProfileId.get(key) || [];
        current.push(match);
        matchesByProfileId.set(key, current);
      });

      const matchStatsByProfileId = new Map();
      matchesByProfileId.forEach((matches, profileId) => {
        matchStatsByProfileId.set(profileId, calculateMatchStats(matches));
      });

      const publicMatchesByPlayerId = new Map();
      const publicMatchesByPlayerName = new Map();

      (publicPlayerMatchesResult.data || []).forEach((match) => {
        const joinedPlayer = Array.isArray(match.public_players)
          ? match.public_players[0]
          : match.public_players;

        const linkedPlayerId =
          joinedPlayer?.id ||
          match.player_id;

        const linkedPlayerName = String(
          joinedPlayer?.name ||
          match.player_name ||
          ""
        )
          .trim()
          .toLowerCase();

        const normalizedMatch = {
          ...match,
          player_id: linkedPlayerId,
          player_name:
            joinedPlayer?.name ||
            match.player_name ||
            "",
          match_type:
            match.match_type ||
            "Singles",
        };

        if (linkedPlayerId) {
          const idKey = String(linkedPlayerId);
          const currentById =
            publicMatchesByPlayerId.get(idKey) || [];

          currentById.push(normalizedMatch);
          publicMatchesByPlayerId.set(
            idKey,
            currentById,
          );
        }

        if (linkedPlayerName) {
          const currentByName =
            publicMatchesByPlayerName.get(linkedPlayerName) || [];

          currentByName.push(normalizedMatch);
          publicMatchesByPlayerName.set(
            linkedPlayerName,
            currentByName,
          );
        }
      });

      const sortMatchesNewestFirst = (matches) =>
        [...matches].sort((a, b) => {
          const aDate = new Date(
            a.match_date || 0
          ).getTime();

          const bDate = new Date(
            b.match_date || 0
          ).getTime();

          return bDate - aDate;
        });

      publicMatchesByPlayerId.forEach(
        (matches, playerId) => {
          publicMatchesByPlayerId.set(
            playerId,
            sortMatchesNewestFirst(matches),
          );
        },
      );

      publicMatchesByPlayerName.forEach(
        (matches, playerName) => {
          publicMatchesByPlayerName.set(
            playerName,
            sortMatchesNewestFirst(matches),
          );
        },
      );

      const certificatesByCoachId = new Map();
      (coachCertificatesResult.data || []).forEach((certificate) => {
        if (!certificate.coach_user_id) return;
        const current = certificatesByCoachId.get(certificate.coach_user_id) || [];
        current.push(certificate);
        certificatesByCoachId.set(certificate.coach_user_id, current);
      });

      const venuesByCoachId = new Map();
      (coachVenuesResult.data || []).forEach((venue) => {
        if (!venue.coach_user_id) return;
        const current = venuesByCoachId.get(venue.coach_user_id) || [];
        current.push({
          id: venue.id,
          venueName: venue.venue_name || "",
          venueAddress: venue.venue_address || "",
          locationUrl: venue.location_url || "",
          isPrimary: venue.is_primary === true,
        });
        venuesByCoachId.set(venue.coach_user_id, current);
      });

      const ratingsByPlayerId = new Map();
      (skillResult.data || []).forEach((rating) => {
        [rating.player_id, rating.user_id, rating.profile_id, rating.id].filter(Boolean).forEach((key) => {
          ratingsByPlayerId.set(String(key), rating);
        });
      });

      // is_featured is used as the player's "show on public profile" flag.
      // Up to 3 selected videos are displayed in the Playing Videos popup.
      const publicVideosByPlayerId = new Map();
      (playerMediaResult.data || []).forEach((media) => {
        const playerId = media.player_id;
        const mediaUrl = media.media_url || media.file_url || "";
        const fileType = String(media.file_type || media.mime_type || "").toLowerCase();
        const fileName = String(media.file_name || "").toLowerCase();
        const isVideo = fileType.startsWith("video/") || /\.(mp4|mov|webm|m4v|avi)$/i.test(fileName) || /\.(mp4|mov|webm|m4v|avi)(\?|$)/i.test(mediaUrl);

        if (!playerId || !mediaUrl || !isVideo || media.is_featured !== true) return;

        const key = String(playerId);
        const currentVideos = publicVideosByPlayerId.get(key) || [];

        if (currentVideos.length >= 3) return;

        currentVideos.push({
          id: media.id,
          url: mediaUrl,
          title: media.title || media.file_name || `Playing video ${currentVideos.length + 1}`,
        });

        publicVideosByPlayerId.set(key, currentVideos);
      });

      let connectionData = [];
      let coachRelationshipData = [];
      let outgoingPartnerRequests = [];
      let ownClubMemberships = [];

      if (!user) {
        setIncomingPartnerRequests([]);
        setPendingOutgoingPartnerRequests([]);
      }
      if (user) {
        const [connectionResult, relationshipResult, partnerRequestResult, incomingPartnerResult, clubMembershipResult] = await Promise.all([
          supabase.from("player_connections").select("*").eq("user_id", user.id),
          supabase.from("coach_player_relationships").select("*").eq("player_user_id", user.id),
          supabase.from("player_partner_requests").select("*").eq("requester_user_id", user.id),
          supabase.from("player_partner_requests").select("*").eq("recipient_user_id", user.id).eq("status", "pending").order("created_at", { ascending: false }),
          supabase.from("club_members").select("*").eq("user_id", user.id),
        ]);
        if (connectionResult.error) console.error("Failed to load player connections:", connectionResult.error); else connectionData = connectionResult.data || [];
        if (relationshipResult.error) console.error("Failed to load coach relationships:", relationshipResult.error); else coachRelationshipData = relationshipResult.data || [];
        if (partnerRequestResult.error) {
          console.error("Failed to load partner requests:", partnerRequestResult.error);
          setPendingOutgoingPartnerRequests([]);
          setOutgoingPartnerError(partnerRequestResult.error.message || "Unable to load outgoing partner requests.");
        } else {
          setOutgoingPartnerError("");
          outgoingPartnerRequests = partnerRequestResult.data || [];
          setPendingOutgoingPartnerRequests(
            outgoingPartnerRequests
              .filter(request => request.status === "pending")
              .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
          );
        }
        if (incomingPartnerResult.error) {
          console.error("Failed to load incoming partner requests:", incomingPartnerResult.error);
          setIncomingPartnerError(incomingPartnerResult.error.message || "Unable to load incoming partner requests.");
        } else {
          setIncomingPartnerRequests(incomingPartnerResult.data || []);
          setIncomingPartnerError("");
        }
        if (clubMembershipResult.error) console.error("Failed to load club memberships:", clubMembershipResult.error); else ownClubMemberships = clubMembershipResult.data || [];
      }

      const equipmentByPlayerId = new Map();
      (equipmentResult.data || []).forEach((equipment) => {
        if (equipment?.player_id) equipmentByPlayerId.set(String(equipment.player_id), equipment);
      });

      const allRegisteredProfiles = profilePlayerResult.data || [];
      const allRegisteredNames = new Set(allRegisteredProfiles.map((player) => String(player.display_name || "").trim().toLowerCase()).filter(Boolean));
      const allRegisteredUserIds = new Set(allRegisteredProfiles.map((player) => player.user_id && String(player.user_id)).filter(Boolean));

      // Extra fallback: connect player_setup to a player by profile name.
      // This helps older/legacy directory rows where the direct user_id link
      // is missing from public_players or a profile row.
      const setupByPlayerName = new Map();

      allRegisteredProfiles.forEach((profile) => {
        const profileName = String(profile?.display_name || "")
          .trim()
          .toLowerCase();

        const profileUserId = profile?.user_id
          ? String(profile.user_id)
          : "";

        const setupRow = profileUserId
          ? setupByUserId.get(profileUserId) || null
          : null;

        if (profileName && setupRow && !setupByPlayerName.has(profileName)) {
          setupByPlayerName.set(profileName, setupRow);
        }
      });

      const currentPlayerProfile = user
        ? allRegisteredProfiles.find(
            (player) => String(player.user_id || "") === String(user.id)
          ) || null
        : null;

      const currentPlayerName =
        currentPlayerProfile?.display_name ||
        user?.user_metadata?.display_name ||
        user?.user_metadata?.full_name ||
        "";

      let ownSetup = null;

      if (user?.id) {
        const { data: ownSetupData, error: ownSetupError } = await supabase
          .from("player_setup")
          .select("preferred_event, playing_level, play_style, current_weakness")
          .eq("user_id", user.id)
          .maybeSingle();

        if (ownSetupError) {
          console.warn(
            "Failed to load current player's setup for partner matching:",
            ownSetupError,
          );
        } else {
          ownSetup = ownSetupData || null;
        }
      }

      const currentPlayerLevel =
        ownSetup?.playing_level ||
        currentPlayerProfile?.level ||
        currentPlayerProfile?.skill_level ||
        "";

      const currentPlayerStyle =
        ownSetup?.play_style ||
        currentPlayerProfile?.playing_style ||
        currentPlayerProfile?.play_style ||
        currentPlayerProfile?.style ||
        "";

      const currentPlayerState =
        currentPlayerProfile?.state ||
        currentPlayerProfile?.location ||
        "";

      const currentPlayerWeakness =
        ownSetup?.current_weakness ||
        currentPlayerProfile?.current_weakness ||
        currentPlayerProfile?.weakness ||
        "";

      const currentPlayerGender =
        currentPlayerProfile?.gender ||
        "";

      setCurrentPlayerMatchProfile({
        level: currentPlayerLevel,
        style: currentPlayerStyle,
        state: currentPlayerState,
        weakness: currentPlayerWeakness,
        gender: currentPlayerGender,
      });

      setPartnerCriteria((previous) => ({
        ...previous,
        level:
          previous.level === "Any" && currentPlayerLevel
            ? currentPlayerLevel
            : previous.level,
        state:
          previous.state === "Any" && currentPlayerState
            ? currentPlayerState
            : previous.state,
      }));

      const currentPlayerMatches = currentPlayerProfile?.id
        ? matchesByProfileId.get(String(currentPlayerProfile.id)) || []
        : [];

      const verificationRequestByUserId = new Map();
      const verificationRequestByProfileId = new Map();

      (verificationRequestResult.data || []).forEach((requestRow) => {
        if (requestRow.player_user_id) {
          const key = String(requestRow.player_user_id);
          if (!verificationRequestByUserId.has(key)) {
            verificationRequestByUserId.set(key, requestRow);
          }
        }

        if (requestRow.player_profile_id) {
          const key = String(requestRow.player_profile_id);
          if (!verificationRequestByProfileId.has(key)) {
            verificationRequestByProfileId.set(key, requestRow);
          }
        }
      });

      const verificationsByRequestId = new Map();

      (verificationResult.data || []).forEach((verificationRow) => {
        if (!verificationRow.request_id) return;

        const key = String(verificationRow.request_id);
        const current = verificationsByRequestId.get(key) || [];
        current.push(verificationRow);
        verificationsByRequestId.set(key, current);
      });

      const getVerificationInfo = (playerUserId, playerProfileId) => {
        const requestRow =
          (playerUserId
            ? verificationRequestByUserId.get(String(playerUserId))
            : null) ||
          (playerProfileId
            ? verificationRequestByProfileId.get(String(playerProfileId))
            : null) ||
          null;

        const details = requestRow?.id
          ? verificationsByRequestId.get(String(requestRow.id)) || []
          : [];

        return {
          details,
          playerCount: details.filter(
            (item) => item.verifier_role === "player"
          ).length,
          coachCount: details.filter(
            (item) => item.verifier_role === "coach"
          ).length,
        };
      };

      const registeredPlayers = allRegisteredProfiles
        .filter((player) => {
          if (user && player.user_id === user.id) return false;
          if (player.profile_public === false) return false;
          if (player.user_id && !visibleDirectoryUserIds.has(String(player.user_id))) return false;
          return true;
        })
        .map((player) => {
          const rating = ratingsByPlayerId.get(String(player.user_id)) || ratingsByPlayerId.get(String(player.id)) || null;
          const equipment = equipmentByPlayerId.get(String(player.id)) || null;
          const playerNameKey = String(player.display_name || "")
            .trim()
            .toLowerCase();

          const publicPlayer =
            (player.user_id
              ? publicPlayerByUserId.get(String(player.user_id))
              : null) ||
            publicPlayerByName.get(playerNameKey) ||
            null;

          const setup =
            (player.user_id
              ? setupByUserId.get(String(player.user_id))
              : null) ||
            (publicPlayer?.user_id
              ? setupByUserId.get(String(publicPlayer.user_id))
              : null) ||
            setupByPlayerName.get(playerNameKey) ||
            null;

          const playerMatchRecords = matchesByProfileId.get(String(player.id)) || [];
          const matchStats = matchStatsByProfileId.get(String(player.id)) || null;
          const latestMatches = playerMatchRecords.slice(0, 3);

          const viewerH2H = getHeadToHeadFromViewerMatches(
            currentPlayerMatches,
            player.display_name
          );

          const targetH2H = getHeadToHeadFromTargetMatches(
            playerMatchRecords,
            currentPlayerName
          );

          const automaticH2H =
            viewerH2H.count > 0 ? viewerH2H : targetH2H;

          const partner = connectionData.find((connection) => (connection.target_player_id === player.id || connection.target_player_id === player.user_id) && connection.type === "partner");
          const opponent = connectionData.find((connection) => (connection.target_player_id === player.id || connection.target_player_id === player.user_id) && connection.type === "opponent");
          const favourite = connectionData.find((connection) => (connection.target_player_id === player.id || connection.target_player_id === player.user_id) && connection.type === "favourite");
          const verificationInfo = getVerificationInfo(player.user_id, player.id);
          const mainEquipment = getMainEquipmentFromEquipment(
            equipment,
            player
          );

          return {
            id: player.id,
            userId: player.user_id || null,
            source: "registered",
            init: player.display_name?.charAt(0)?.toUpperCase() || "?",
            avatarUrl:
              player.profile_photo_url ||
              publicPlayer?.profile_photo_url ||
              publicPlayer?.avatar_url ||
              null,
            name: player.display_name || publicPlayer?.name || "Unknown",
            club:
              player.club ||
              acceptedClubByUserId.get(String(player.user_id)) ||
              publicPlayer?.club ||
              player.external_club ||
              "No club",
            state:
              player.state ||
              player.location ||
              publicPlayer?.state ||
              publicPlayer?.location ||
              "-",
            level:
              player.level ||
              player.skill_level ||
              setup?.playing_level ||
              "Not specified",
            preferredEvent:
              setup?.preferred_event ||
              player.player_category ||
              player.category ||
              publicPlayer?.preferred_event ||
              publicPlayer?.player_category ||
              null,
            style:
              setup?.play_style ||
              player.playing_style ||
              player.play_style ||
              player.style ||
              "All-round",
            setupStyle:
              setup?.play_style ||
              setup?.playing_style ||
              publicPlayer?.play_style ||
              publicPlayer?.playing_style ||
              publicPlayer?.style ||
              player.playing_style ||
              player.play_style ||
              player.style ||
              null,

            setupStrength:
              setup?.biggest_strength ||
              setup?.strength ||
              publicPlayer?.biggest_strength ||
              publicPlayer?.strength ||
              player.biggest_strength ||
              player.strength ||
              "—",

            setupPlayerType: (() => {
              const playerType =
                setup?.pressure_reaction ||
                setup?.player_type ||
                publicPlayer?.pressure_reaction ||
                publicPlayer?.player_type ||
                player.pressure_reaction ||
                player.player_type ||
                "";

              if (!playerType) return "—";

              return `${playerType}${
                String(playerType)
                  .toLowerCase()
                  .includes("player")
                  ? ""
                  : " Player"
              }`;
            })(),

            hand:
              player.dominant_hand ||
              player.playing_hand ||
              player.hand ||
              publicPlayer?.dominant_hand ||
              publicPlayer?.playing_hand ||
              publicPlayer?.hand ||
              "-",
            gender:
              (player.show_gender === true || publicPlayer?.show_gender === true)
                ? (player.gender || publicPlayer?.gender || null)
                : null,
            matchGender:
              player.gender ||
              publicPlayer?.gender ||
              null,
            showGender:
              player.show_gender === true ||
              publicPlayer?.show_gender === true,
            startedPlayingAge:
              player.started_playing_age !== null &&
              player.started_playing_age !== undefined
                ? Number(player.started_playing_age)
                : publicPlayer?.started_playing_age !== null &&
                    publicPlayer?.started_playing_age !== undefined
                  ? Number(publicPlayer.started_playing_age)
                  : null,
            experienceYears: calculateExperienceYears(
              player.date_of_birth || publicPlayer?.date_of_birth,
              player.started_playing_age ?? publicPlayer?.started_playing_age,
              player.experience_years ??
                player.years_experience ??
                publicPlayer?.experience_years ??
                publicPlayer?.years_experience ??
                0
            ),
            playingVideos:
              publicVideosByPlayerId.get(String(player.id)) ||
              (publicPlayer?.id
                ? publicVideosByPlayerId.get(String(publicPlayer.id))
                : []) ||
              [],
            videoUrl:
              publicVideosByPlayerId.get(String(player.id))?.[0]?.url ||
              (publicPlayer?.id
                ? publicVideosByPlayerId.get(String(publicPlayer.id))?.[0]?.url
                : null) ||
              publicPlayer?.video_url ||
              publicPlayer?.playing_video_url ||
              null,
            videoTitle:
              publicVideosByPlayerId.get(String(player.id))?.[0]?.title ||
              (publicPlayer?.id
                ? publicVideosByPlayerId.get(String(publicPlayer.id))?.[0]?.title
                : null) ||
              publicPlayer?.video_title ||
              "Playing video",
            ig: player.instagram || publicPlayer?.instagram || null,
            racket: mainEquipment.racket,
            stringName: mainEquipment.stringName,
            stringTension: mainEquipment.stringTension,
            shoes: mainEquipment.shoes,
            smash: Number(rating?.smash ?? 0),
            defense: Number(rating?.defense ?? 0),
            footwork: Number(rating?.footwork ?? 0),
            dropShot: Number(rating?.drop_shot ?? rating?.dropShot ?? 0),
            net: Number(rating?.net_play ?? rating?.net ?? 0),
            serve: Number(rating?.serve ?? 0),
            matches: Number(matchStats?.totalMatches ?? player.matches ?? 0),
            winRate: Number(matchStats?.winRate ?? player.win_rate ?? 0),
            streak: matchStats?.currentStreak || player.streak || "W0",
            latestMatches,
            verificationPlayerCount: verificationInfo.playerCount,
            verificationCoachCount: verificationInfo.coachCount,
            verificationDetails: verificationInfo.details,
            isPartner: Boolean(partner),
            partnerRequestStatus: outgoingPartnerRequests.find((request) => request.recipient_user_id === player.user_id && request.status === "pending")?.status || null,
            isOpp: Boolean(opponent),
            isFavourite: Boolean(favourite),
            hasHeadToHead:
              automaticH2H.count > 0 ||
              Boolean(opponent),
            w:
              automaticH2H.count > 0
                ? automaticH2H.wins
                : Number(opponent?.h2h_wins || 0),
            l:
              automaticH2H.count > 0
                ? automaticH2H.losses
                : Number(opponent?.h2h_losses || 0),
            last:
              automaticH2H.count > 0
                ? automaticH2H.lastPlayed
                : opponent?.last_played
                  ? formatPlayerMatchDate(opponent.last_played)
                  : "—",
          };
        });

      const publicPlayers = (publicPlayerResult.data || [])
        .filter((player) => {
          if (user && player.user_id === user.id) return false;
          const publicUserId = player.user_id ? String(player.user_id) : "";
          const name = String(player.name || "").trim().toLowerCase();
          if (!name) return false;
          if (publicUserId && !visibleDirectoryUserIds.has(publicUserId)) return false;
          if (publicUserId && allRegisteredUserIds.has(publicUserId)) return false;
          if (allRegisteredNames.has(name)) return false;
          return true;
        })
        .map((player) => {
          const rating = ratingsByPlayerId.get(String(player.id)) || (player.user_id ? ratingsByPlayerId.get(String(player.user_id)) : null);
          const equipment = equipmentByPlayerId.get(String(player.id)) || null;

          const publicNameKey = String(player.name || "")
            .trim()
            .toLowerCase();

          const setup =
            (player.user_id
              ? setupByUserId.get(String(player.user_id))
              : null) ||
            setupByPlayerName.get(publicNameKey) ||
            null;

          const playerIdKey =
            String(player.id);

          const playerNameKey =
            String(player.name || "")
              .trim()
              .toLowerCase();

          const playerMatchRecords =
            publicMatchesByPlayerId.get(playerIdKey) ||
            publicMatchesByPlayerName.get(playerNameKey) ||
            [];

          const matchStats =
            playerMatchRecords.length > 0
              ? calculateMatchStats(playerMatchRecords)
              : null;

          const latestMatches =
            playerMatchRecords.slice(0, 3);

          const viewerH2H = getHeadToHeadFromViewerMatches(
            currentPlayerMatches,
            player.name
          );

          const targetH2H = getHeadToHeadFromTargetMatches(
            playerMatchRecords,
            currentPlayerName
          );

          const automaticH2H =
            viewerH2H.count > 0 ? viewerH2H : targetH2H;

          const partner = connectionData.find((connection) => connection.target_player_id === player.id && connection.type === "partner");
          const opponent = connectionData.find((connection) => connection.target_player_id === player.id && connection.type === "opponent");
          const favourite = connectionData.find((connection) => connection.target_player_id === player.id && connection.type === "favourite");
          const verificationInfo = getVerificationInfo(player.user_id, player.id);
          const mainEquipment = getMainEquipmentFromEquipment(
            equipment,
            player
          );

          return {
            id: player.id,
            userId: player.user_id || null,
            source: "public",
            init: player.name?.charAt(0)?.toUpperCase() || "?",
            avatarUrl:
              player.profile_photo_url ||
              player.avatar_url ||
              null,
            name: player.name || "Unknown",
            club: player.club || "-",
            state: player.state || "-",
            level:
              player.level ||
              setup?.playing_level ||
              "Not specified",
            preferredEvent:
              setup?.preferred_event ||
              player.court ||
              player.preferred_event ||
              player.player_category ||
              player.category ||
              null,
            style: player.style || "All-round",
            setupStyle:
              setup?.play_style ||
              setup?.playing_style ||
              player.play_style ||
              player.playing_style ||
              player.style ||
              null,

            setupStrength:
              setup?.biggest_strength ||
              setup?.strength ||
              player.biggest_strength ||
              player.strength ||
              "—",

            setupPlayerType: (() => {
              const playerType =
                setup?.pressure_reaction ||
                setup?.player_type ||
                player.pressure_reaction ||
                player.player_type ||
                "";

              if (!playerType) return "—";

              return `${playerType}${
                String(playerType)
                  .toLowerCase()
                  .includes("player")
                  ? ""
                  : " Player"
              }`;
            })(),

            hand: player.hand || "-",
            gender:
              player.show_gender === true
                ? player.gender || null
                : null,
            matchGender: player.gender || null,
            showGender: player.show_gender === true,
            startedPlayingAge: player.started_playing_age !== null && player.started_playing_age !== undefined ? Number(player.started_playing_age) : null,
            experienceYears: calculatePlayerExperience(player),
            playingVideos:
              publicVideosByPlayerId.get(String(player.id)) ||
              ((player.video_url || player.playing_video_url)
                ? [{
                    url: player.video_url || player.playing_video_url,
                    title: player.video_title || "Playing video",
                  }]
                : []),
            videoUrl:
              publicVideosByPlayerId.get(String(player.id))?.[0]?.url ||
              player.video_url ||
              player.playing_video_url ||
              null,
            videoTitle:
              publicVideosByPlayerId.get(String(player.id))?.[0]?.title ||
              player.video_title ||
              "Playing video",
            ig: player.instagram || null,
            racket: mainEquipment.racket,
            stringName: mainEquipment.stringName,
            stringTension: mainEquipment.stringTension,
            shoes: mainEquipment.shoes,
            smash: Number(player.smash ?? rating?.smash ?? 0),
            defense: Number(player.defense ?? rating?.defense ?? 0),
            footwork: Number(player.footwork ?? rating?.footwork ?? 0),
            dropShot: Number(player.drop_shot ?? player.dropShot ?? rating?.drop_shot ?? rating?.dropShot ?? 0),
            net: Number(player.net_play ?? player.net ?? rating?.net_play ?? rating?.net ?? 0),
            serve: Number(player.serve ?? rating?.serve ?? 0),
            matches: Number(matchStats?.totalMatches ?? player.matches ?? 0),
            winRate: Number(matchStats?.winRate ?? player.win_rate ?? 0),
            streak: matchStats?.currentStreak || player.streak || "W0",
            latestMatches,
            verificationPlayerCount: verificationInfo.playerCount,
            verificationCoachCount: verificationInfo.coachCount,
            verificationDetails: verificationInfo.details,
            isPartner: Boolean(partner),
            partnerRequestStatus: outgoingPartnerRequests.find((request) => request.recipient_user_id === player.user_id && request.status === "pending")?.status || null,
            isOpp: Boolean(opponent),
            isFavourite: Boolean(favourite),
            hasHeadToHead:
              automaticH2H.count > 0 ||
              Boolean(opponent),
            w:
              automaticH2H.count > 0
                ? automaticH2H.wins
                : Number(opponent?.h2h_wins || 0),
            l:
              automaticH2H.count > 0
                ? automaticH2H.losses
                : Number(opponent?.h2h_losses || 0),
            last:
              automaticH2H.count > 0
                ? automaticH2H.lastPlayed
                : opponent?.last_played
                  ? formatPlayerMatchDate(opponent.last_played)
                  : "—",
          };
        });

      const formattedPlayers = [...registeredPlayers, ...publicPlayers].sort((a, b) => a.name.localeCompare(b.name));

      const clubsByShortName = new Map(
        (clubsResult.data || []).filter((club) => club.short_name).map((club) => [
          String(club.short_name).trim().toUpperCase(),
          { id: club.id, shortName: String(club.short_name).trim().toUpperCase(), name: club.name || "Unnamed club", acceptingMembers: club.accepting_members !== false },
        ]),
      );

      const reviewsByCoachUserId = new Map();
      (coachReviewsResult.data || []).forEach((review) => {
        if (!review?.coach_user_id) return;

        const key = String(review.coach_user_id);
        const current = reviewsByCoachUserId.get(key) || [];
        current.push(review);
        reviewsByCoachUserId.set(key, current);
      });

      const formattedCoaches = (coachResult.data || [])
        .filter((coach) => {
          if (user && coach.user_id === user.id) return false;
          if (coach.profile_public === false) return false;
          if (coach.user_id && !visibleDirectoryUserIds.has(String(coach.user_id))) return false;
          return true;
        })
        .map((coach) => {
          const relationship = coachRelationshipData.find(
            (item) => item.coach_user_id === coach.user_id,
          );
          const clubMatch =
            clubsByShortName.get(
              String(coach.club || "").trim().toUpperCase(),
            ) || null;
          const clubMembership = clubMatch
            ? ownClubMemberships.find(
                (membership) => membership.club_id === clubMatch.id,
              )
            : null;

          const coachReviews =
            reviewsByCoachUserId.get(String(coach.user_id)) || [];
          const reviewCount = coachReviews.length;
          const averageRating =
            reviewCount > 0
              ? coachReviews.reduce(
                  (total, review) => total + Number(review.rating || 0),
                  0,
                ) / reviewCount
              : 0;
          const myReview = user?.id
            ? coachReviews.find(
                (review) => String(review.player_user_id) === String(user.id),
              ) || null
            : null;

          return {
            id: coach.id,
            userId: coach.user_id,
            init: coach.display_name?.charAt(0)?.toUpperCase() || "?",
            avatarUrl: coach.avatar_url || null,
            name: coach.display_name || "Unknown coach",
            club: coach.club || "-",
            state: coach.state || "-",
            coachingLevel: coach.coaching_level || "Community Coach",
            yearsExperience: Number(coach.experience_years || 0),
            specialties: normaliseSpecialties(coach.specialties),
            bio: coach.bio || "",
            phone: coach.phone || "",
            instagram: coach.instagram || null,
            headline: coach.headline || "",
            playerLevels: Array.isArray(coach.player_levels) ? coach.player_levels : [],
            sessionTypes: Array.isArray(coach.session_types) ? coach.session_types : [],
            trainingVenue: coach.training_venue || "-",
            trainingVenues: venuesByCoachId.get(coach.user_id) || (coach.training_venue ? [{ id: `legacy-${coach.user_id}`, venueName: coach.training_venue, venueAddress: "", locationUrl: coach.training_venue_url || "", isPrimary: true }] : []),
            availability: coach.availability || "-",
            coachingPhilosophy: coach.coaching_philosophy || "",
            achievements: coach.achievements || "",
            certification: coach.certification || "-",
            certificationIssuer: coach.certification_issuer || "",
            certificationFileUrl: coach.certification_file_url || null,
            relevantCertificates: (certificatesByCoachId.get(coach.user_id) || []).filter((item) => item.certificate_name && item.file_url),
            isAccepting: Boolean(coach.accepting_players),
            maxPlayers: Number(coach.player_capacity || 10),
            requestStatus: relationship?.status || null,
            requestMessage: relationship?.message || "",
            requestedBy: String(relationship?.requested_by || "").trim().toLowerCase(),
            relationshipId: relationship?.id || null,
            clubMatch,
            clubMembershipStatus: clubMembership?.status || null,
            reviewCount,
            averageRating,
            latestReviews: coachReviews.slice(0, 2),
            myReview,
          };
        });

      setPlayers(formattedPlayers);
      setCoaches(formattedCoaches);
      setSelected((previous) => previous ? formattedPlayers.find((player) => player.id === previous.id) || null : null);
      setSelectedCoach((previous) => previous ? formattedCoaches.find((coach) => coach.id === previous.id) || null : null);
    } catch (error) {
      console.error("Unexpected loading error:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const mediaQuery = window.matchMedia("(max-width: 900px)");

    const updateMobileState = () => {
      setIsMobileDirectory(mediaQuery.matches);
    };

    updateMobileState();

    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener("change", updateMobileState);
    } else {
      mediaQuery.addListener(updateMobileState);
    }

    return () => {
      if (mediaQuery.removeEventListener) {
        mediaQuery.removeEventListener("change", updateMobileState);
      } else {
        mediaQuery.removeListener(updateMobileState);
      }
    };
  }, []);

  useEffect(() => {
    const isPartnerRequestLink = searchParams.get("requests") === "partner";
    if (!isPartnerRequestLink || loading) return;
    setTab("all");
    setSelected(null);
    setSelectedCoach(null);
    setShowMobilePlayerDetail(false);
    window.requestAnimationFrame(() => {
      incomingPartnerSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [searchParams, loading]);

  useEffect(() => {
    if (notificationTab !== "coach") return;
    setTab("coach");
    setSelected(null);
    if (!notificationCoachId || coaches.length === 0) return;
    const matchingCoach = coaches.find((coach) => String(coach.userId || "") === String(notificationCoachId) || String(coach.id || "") === String(notificationCoachId));
    if (matchingCoach) {
      setSelectedCoach(matchingCoach);
      setCoachSearch("");

      if (isMobileDirectory) {
        setShowMobileCoachDetail(true);
      }
    }
  }, [
    notificationTab,
    notificationCoachId,
    coaches,
    isMobileDirectory,
  ]);

  useEffect(() => {
    if (!qrPlayerUserId || players.length === 0) return;

    const matchingPlayer = players.find(
      (player) =>
        String(player.userId || "") === String(qrPlayerUserId) ||
        String(player.id || "") === String(qrPlayerUserId)
    );

    if (!matchingPlayer) return;

    setTab("all");
    setSelected(matchingPlayer);
    setSelectedCoach(null);
    setSearch("");

    if (isMobileDirectory) {
      setShowMobilePlayerDetail(true);
      setShowMobileCoachDetail(false);
    }

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("player");
    setSearchParams(nextParams, { replace: true });
  }, [
    qrPlayerUserId,
    players,
    isMobileDirectory,
    searchParams,
    setSearchParams,
  ]);

  useEffect(() => {
    let mounted = true;
    async function loadCurrentUserId() {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (error) return console.error("Failed to load current user for QR:", error);
      if (mounted) setCurrentUserId(user?.id || "");
    }
    loadCurrentUserId();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel(`players-privacy-${Date.now()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "player_profiles" }, () => fetchData())
      .on("postgres_changes", { event: "*", schema: "public", table: "coach_player_relationships", filter: currentUserId ? `player_user_id=eq.${currentUserId}` : undefined }, () => fetchData())
      .on("postgres_changes", { event: "*", schema: "public", table: "player_partner_requests", filter: currentUserId ? `recipient_user_id=eq.${currentUserId}` : undefined }, () => fetchData())
      .on("postgres_changes", { event: "*", schema: "public", table: "coach_profiles" }, () => fetchData())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "app_users" }, () => fetchData())
      .subscribe();
    const handleVisibilityUpdated = () => fetchData();
    window.addEventListener("profile-visibility-updated", handleVisibilityUpdated);
    return () => {
      window.removeEventListener("profile-visibility-updated", handleVisibilityUpdated);
      supabase.removeChannel(channel);
    };
  }, [fetchData, currentUserId]);

  const pool = players.filter((player) => {
    if (tab === "opp") return player.isOpp;
    if (tab === "fav") return player.isFavourite;
    return true;
  });

  const filtered = pool.filter((player) => {
    const matchesSearch = !search || [player.name, player.club, player.state].some((value) => String(value).toLowerCase().includes(search.toLowerCase()));
    return matchesSearch && (!levelFilter || player.level === levelFilter) && (!styleFilter || player.style === styleFilter);
  });

  const partnerRecommendations = useMemo(() => {
    const currentGender = normaliseMatchGender(
      currentPlayerMatchProfile.gender
    );

    return players
      .filter((player) => {
        // Apply event-specific partner eligibility before the existing match score.
        // Gender is used for matching only; public profile visibility is unchanged.
        const gameType = partnerCriteria.gameType;
        if (gameType !== "Singles") {
          const candidateGender = normaliseMatchGender(player.matchGender);

          // Men's and Women's Doubles are search categories, not restrictions
          // based on the current user's own gender.
          if (gameType === "Men's Doubles" && candidateGender !== "male") {
            return false;
          }

          if (gameType === "Women's Doubles" && candidateGender !== "female") {
            return false;
          }

          // Mixed Doubles recommends someone of the opposite recorded gender.
          // Do not guess gender if either player's gender is missing.
          if (gameType === "Mixed Doubles" &&
              (!currentGender || !candidateGender || candidateGender === currentGender)) {
            return false;
          }
        }

        // State is a hard filter when a specific state is selected.
        if (
          partnerCriteria.state !== "Any" &&
          player.state !== partnerCriteria.state
        ) {
          return false;
        }

        // Style is a hard filter when a specific style is selected.
        if (
          partnerCriteria.style !== "Any" &&
          player.style !== partnerCriteria.style
        ) {
          return false;
        }

        // Level is grouped:
        // Lower / normal / Upper Beginner = Beginner group
        // Lower / normal / Upper Intermediate = Intermediate group
        // Lower / normal / Upper Advanced = Advanced group
        if (partnerCriteria.level !== "Any") {
          const selectedLevelGroup = getPlayingLevelGroup(
            partnerCriteria.level
          );
          const playerLevelGroup = getPlayingLevelGroup(
            player.level
          );

          if (
            selectedLevelGroup &&
            playerLevelGroup !== selectedLevelGroup
          ) {
            return false;
          }

          if (
            !selectedLevelGroup &&
            player.level !== partnerCriteria.level
          ) {
            return false;
          }
        }

        return true;
      })
      .map((player) => {
        const match = getPartnerMatch(
          player,
          partnerCriteria,
          currentPlayerMatchProfile,
        );

        return {
          ...player,
          matchScore: match.score,
          reasons: match.reasons,
        };
      })
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 6);
  }, [players, partnerCriteria, currentPlayerMatchProfile]);

  const savedPartners = players.filter((player) => player.isPartner);
  const coachLevels = useMemo(() => [...new Set(coaches.map((coach) => coach.coachingLevel).filter(Boolean))].sort(), [coaches]);
  const coachStates = useMemo(() => [...new Set(coaches.map((coach) => coach.state).filter(Boolean))].sort(), [coaches]);
  const coachSpecialties = useMemo(() => [...new Set(coaches.flatMap((coach) => coach.specialties).filter(Boolean))].sort(), [coaches]);

  const filteredCoaches = useMemo(() => {
    const query = coachSearch.trim().toLowerCase();
    return coaches.filter((coach) => {
      const matchesSearch = !query || [coach.name, coach.club, coach.state, coach.coachingLevel, ...coach.specialties].some((value) => String(value).toLowerCase().includes(query));
      return matchesSearch && (!coachLevelFilter || coach.coachingLevel === coachLevelFilter) && (!coachStateFilter || coach.state === coachStateFilter) && (!coachSpecialtyFilter || coach.specialties.includes(coachSpecialtyFilter));
    });
  }, [coaches, coachSearch, coachLevelFilter, coachStateFilter, coachSpecialtyFilter]);

  function openPlayerDetail(player) {
    if (!player) return;

    setSelected(player);
    setSelectedCoach(null);

    if (isMobileDirectory || tab === "partner") {
      setShowMobilePlayerDetail(true);
      setShowMobileCoachDetail(false);
    }
  }

  function openCoachDetail(coach) {
    if (!coach) return;

    setSelectedCoach(coach);
    setSelected(null);

    if (isMobileDirectory) {
      setShowMobileCoachDetail(true);
      setShowMobilePlayerDetail(false);
    }
  }

  function openPlayerReport(player) {
    setReportTarget({ id: player.id, userId: player.userId || null, type: "player", name: player.name, source: player.source || "registered" });
  }

  function openCoachReport(coach) {
    setReportTarget({ id: coach.id, userId: coach.userId || null, type: "coach", name: coach.name, source: "registered" });
  }

  async function submitReport({ reason, details }) {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return alert("Please log in again.");
    if (!reportTarget) return;
    if (reportTarget.userId && reportTarget.userId === user.id) {
      alert("You cannot report your own profile.");
      setReportTarget(null);
      return;
    }
    setSubmittingReport(true);
    try {
      const { error } = await supabase.from("user_reports").insert({
        reporter_user_id: user.id,
        reported_user_id: reportTarget.userId,
        category: reportTarget.type,
        subject: reportTarget.name,
        description: [`Reason: ${reason}`, `Details: ${details || "No additional details provided."}`].join("\n"),
        status: "pending",
      });
      if (error) throw error;
      setReportTarget(null);
      alert(`Your ${reportTarget.type} report has been submitted for admin review.`);
    } catch (error) {
      console.error("Failed to submit report:", error);
      alert(error.message || "Failed to submit report.");
    } finally {
      setSubmittingReport(false);
    }
  }

  async function addConnection(player, type) {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return alert("Please log in again.");
    if (!player?.id) return alert("This player could not be identified.");
    if (!["partner", "opponent", "favourite"].includes(type)) return alert("Invalid connection type.");
    try {
      const { error } = await supabase.from("player_connections").upsert({
        user_id: user.id,
        target_player_id: player.id,
        type,
        h2h_wins: type === "opponent" ? Number(player.w || 0) : 0,
        h2h_losses: type === "opponent" ? Number(player.l || 0) : 0,
        last_played: type === "opponent" && player.last && player.last !== "—" ? player.last : null,
      }, { onConflict: "user_id,target_player_id,type" });
      if (error) throw error;
      await fetchData();
    } catch (error) {
      console.error(`Failed to save ${type}:`, error);
      alert(error?.message || `Failed to save ${type}.`);
    }
  }

  function openPartnerRequest(player) {
    setPartnerRequestTarget(player);
    setPartnerRequestMessage("");
    setPartnerRequestError("");
  }

  function closePartnerRequest() {
    if (sendingPartnerRequest) return;
    setPartnerRequestTarget(null);
    setPartnerRequestMessage("");
    setPartnerRequestError("");
  }

  async function submitPartnerRequest(event) {
    event.preventDefault();
    if (!partnerRequestTarget || sendingPartnerRequest) return;
    setSendingPartnerRequest(true);
    setPartnerRequestError("");
    try {
      const success = await requestPartner(partnerRequestTarget, partnerRequestMessage);
      if (success) {
        setPartnerRequestTarget(null);
        setPartnerRequestMessage("");
      } else {
        setPartnerRequestError("Unable to send request. Check the player account and try again.");
      }
    } catch (error) {
      setPartnerRequestError(error?.message || "Unable to send partner request.");
    } finally {
      setSendingPartnerRequest(false);
    }
  }

  function chatWithPlayer(player) {
    if (!player?.userId) {
      alert("This player is not linked to a registered ShuttleTrack account.");
      return;
    }
    // Messages opens or resumes a direct chat for this registered user.
    navigate(`/messages?user=${encodeURIComponent(player.userId)}`);
  }

  async function requestPartner(player, message = "") {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error("Please log in first.");
    if (!player?.userId) throw new Error("This public player is not linked to a registered account, so a partner request cannot be sent.");
    if (player.userId === user.id) throw new Error("You cannot send a partner request to yourself.");

    const { data: ownProfile } = await supabase.from("player_profiles")
      .select("display_name").eq("user_id", user.id).maybeSingle();
    const { error: requestError } = await supabase.from("player_partner_requests").upsert({
      requester_user_id: user.id,
      recipient_user_id: player.userId,
      requester_name: ownProfile?.display_name || user.user_metadata?.display_name || "A player",
      recipient_name: player.name,
      message: message.trim() || null,
      status: "pending",
      responded_at: null,
    }, { onConflict: "requester_user_id,recipient_user_id" });
    if (requestError) throw requestError;

    // The request is saved before the chat card is sent. If the chat delivery
    // fails, clearly report that the request itself was still successful.
    try {
      const { data: conversationId, error: openError } = await supabase.rpc("st_open_dm", { p_other: player.userId });
      if (openError) throw openError;
      const { error: chatError } = await supabase.rpc("st_send_dm", {
        p_conversation: conversationId,
        p_body: message.trim() || "Partner request from ShuttleTrack Players",
        p_kind: "invitation",
        p_invite_type: "partner",
        p_reference: null,
      });
      if (chatError) throw chatError;
      await fetchData();
      alert("Partner request sent. The player can accept or decline it in Messages.");
    } catch (chatError) {
      console.error("Partner request saved but chat invitation failed:", chatError);
      await fetchData();
      alert("Partner request was saved, but the chat invitation could not be delivered: " + (chatError?.message || "Unknown error"));
    }
    return true;
  }

  async function respondToIncomingPartnerRequest(request, nextStatus) {
    if (respondingPartnerId) return;
    setIncomingPartnerError("");
    setRespondingPartnerId(request.id);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user?.id) throw new Error("Please log in again.");
      const { data, error } = await supabase
        .from("player_partner_requests")
        .update({ status: nextStatus, responded_at: new Date().toISOString() })
        .eq("id", request.id)
        .eq("recipient_user_id", user.id)
        .eq("status", "pending")
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("This request is no longer pending. Refresh the page.");
      await fetchData();
    } catch (error) {
      console.error("Partner request response failed:", error);
      setIncomingPartnerError(error?.message || "Unable to update partner request.");
    } finally {
      setRespondingPartnerId(null);
    }
  }

  function viewIncomingPartnerProfile(request) {
    const player = players.find(item => String(item.userId || "") === String(request.requester_user_id));
    if (!player) {
      setIncomingPartnerError("This player profile is private or unavailable.");
      return;
    }
    setIncomingPartnerError("");
    openPlayerDetail(player);
  }

  async function cancelPartnerRequest(player) {
    if (!window.confirm(`Cancel your partner request to ${player.name}?`)) return;
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return alert("Please log in again.");
    if (!player.userId) return alert("This player is not linked to a registered account.");
    try {
      const { data: cancelledRequest, error: cancelError } = await supabase.from("player_partner_requests").update({ status: "cancelled", responded_at: new Date().toISOString() }).eq("requester_user_id", user.id).eq("recipient_user_id", player.userId).eq("status", "pending").select("id").maybeSingle();
      if (cancelError) throw cancelError;
      if (!cancelledRequest) throw new Error("No pending partner request was found. Refresh the page and try again.");
      const { error: notificationError } = await supabase.from("notifications").delete().eq("user_id", player.userId).eq("type", "partner_request_received").eq("source_id", cancelledRequest.id);
      if (notificationError) console.warn("Partner request cancelled, but notification cleanup was blocked:", notificationError);
      setPlayers((current) => current.map((item) => item.id === player.id ? { ...item, partnerRequestStatus: null } : item));
      setSelected((current) => current?.id === player.id ? { ...current, partnerRequestStatus: null } : current);
      await fetchData();
      alert("Partner request cancelled.");
    } catch (error) {
      console.error("Failed to cancel partner request:", error);
      alert(error.message || "Failed to cancel partner request.");
    }
  }

  async function removeConnection(player, type) {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return alert("Please log in again.");
    if (!player?.id) return alert("This player could not be identified.");
    try {
      const { error } = await supabase.from("player_connections").delete().eq("user_id", user.id).eq("target_player_id", player.id).eq("type", type);
      if (error) throw error;
      await fetchData();
    } catch (error) {
      console.error(`Failed to remove ${type}:`, error);
      alert(error?.message || `Failed to remove ${type}.`);
    }
  }

  function openCoachRequest(coach) {
    if (!coach?.isAccepting) return;
    setCoachRequestTarget(coach);
    setCoachRequestMessage("");
    setCoachRequestError("");
  }

  function closeCoachRequest() {
    if (sendingCoachRequest) return;
    setCoachRequestTarget(null);
    setCoachRequestMessage("");
    setCoachRequestError("");
  }

  async function submitCoachRequest(event) {
    event.preventDefault();
    if (!coachRequestTarget || sendingCoachRequest) return;
    setSendingCoachRequest(true);
    setCoachRequestError("");
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error("Please log in first.");
      if (coachRequestTarget.userId === user.id) throw new Error("You cannot request yourself as a coach.");
      if (!coachRequestTarget.isAccepting) throw new Error("This coach is not accepting players right now.");

      const { data: ownPlayerProfile, error: profileError } = await supabase
        .from("player_profiles").select("id").eq("user_id", user.id).maybeSingle();
      if (profileError) throw profileError;
      if (!ownPlayerProfile) throw new Error("A player profile is required before requesting a coach.");

      const { error } = await supabase.rpc("request_coach_with_notification", {
        target_coach_user_id: coachRequestTarget.userId,
        request_message: coachRequestMessage.trim() || null,
      });
      if (error) throw error;

      setCoachRequestTarget(null);
      setCoachRequestMessage("");
      await fetchData();
      alert("Coach request sent.");
    } catch (error) {
      console.error("Failed to request coach:", error);
      setCoachRequestError(error?.message || "Failed to send coach request.");
    } finally {
      setSendingCoachRequest(false);
    }
  }

  async function respondToIncomingCoachRequest(coach, nextStatus) {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return alert("Please log in again.");

    const { error } = await supabase.rpc(
      "respond_to_coach_request_with_notification",
      {
        target_coach_user_id: coach.userId,
        next_status: nextStatus,
      },
    );

    if (error) {
      console.error("Failed to respond to coach request:", error);
      return alert(error.message || "Failed to respond to the coach request.");
    }

    await fetchData();

    alert(
      nextStatus === "accepted"
        ? `${coach.name} is now your coach. The coach has been notified.`
        : `You declined ${coach.name}'s request. The coach has been notified.`,
    );
  }

  async function acceptIncomingCoachRequest(coach) { await respondToIncomingCoachRequest(coach, "accepted"); }
  async function declineIncomingCoachRequest(coach) { await respondToIncomingCoachRequest(coach, "rejected"); }

  async function cancelCoachRelationship(coach, isAccepted) {
    const actionText = isAccepted ? "remove this coach" : "cancel this request";
    if (!window.confirm(`Are you sure you want to ${actionText}?`)) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from("coach_player_relationships").update({ status: "cancelled", responded_at: null }).eq("player_user_id", user.id).eq("coach_user_id", coach.userId);
    if (error) {
      console.error("Failed to cancel coach relationship:", error);
      return alert(error.message || "Failed to update coach request.");
    }
    await fetchData();
  }

  async function requestCoachClub(coach) {
    const club = coach.clubMatch;
    if (!club) return alert("This coach is not linked to a registered club.");
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return alert("Please log in again.");
    const { error } = await supabase.from("club_members").upsert({
      club_id: club.id, user_id: user.id, status: "pending", member_role: "player", requested_at: new Date().toISOString(), responded_at: null,
    }, { onConflict: "club_id,user_id" });
    if (error) {
      console.error("Failed to request club membership:", error);
      return alert(error.message || "Failed to send club request.");
    }
    await fetchData();
    alert("Club join request sent.");
  }

  async function cancelCoachClubRequest(coach) {
    const club = coach.clubMatch;
    if (!club) return;
    if (!window.confirm(`Cancel your request to join ${club.name}?`)) return;
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return alert("Please log in again.");
    const { error } = await supabase.from("club_members").update({ status: "cancelled", responded_at: new Date().toISOString() }).eq("club_id", club.id).eq("user_id", user.id).eq("status", "pending");
    if (error) {
      console.error("Failed to cancel club request:", error);
      return alert(error.message || "Failed to cancel club request.");
    }
    await fetchData();
  }

  async function saveCoachReview(coach, { rating, reviewText }) {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new Error("Please log in again.");
    }

    if (!coach?.userId) {
      throw new Error("This coach could not be identified.");
    }

    const relationship = coach.requestStatus === "accepted";

    if (!relationship) {
      throw new Error("Only a current player of this coach can submit a review.");
    }

    const numericRating = Number(rating);

    if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
      throw new Error("Choose a rating from 1 to 5 stars.");
    }

    const { data: playerProfile, error: profileError } = await supabase
      .from("player_profiles")
      .select("display_name")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profileError) {
      console.warn("Unable to load player name for coach review:", profileError);
    }

    const playerName =
      playerProfile?.display_name ||
      user.user_metadata?.display_name ||
      user.user_metadata?.full_name ||
      "A player";

    const { error } = await supabase.rpc(
      "submit_coach_review_with_notification",
      {
        p_coach_user_id: coach.userId,
        p_rating: numericRating,
        p_review_text: reviewText || null,
        p_player_name: playerName,
      },
    );

    if (error) {
      console.error("Failed to save coach review:", error);
      throw error;
    }

    await fetchData();
  }

  const stopQrScanner = useCallback(async () => {
    if (scanCloseTimerRef.current) {
      window.clearTimeout(scanCloseTimerRef.current);
      scanCloseTimerRef.current = null;
    }
    const scanner = qrScannerRef.current;
    qrScannerRef.current = null;
    if (scanner) {
      try { if (scanner.isScanning) await scanner.stop(); } catch (error) { console.warn("Unable to stop QR scanner:", error); }
      try { await scanner.clear(); } catch (error) { console.warn("Unable to clear QR scanner:", error); }
    }
    setCameraActive(false);
    setScannerStarting(false);
  }, []);

  const closeScanner = useCallback(async () => {
    await stopQrScanner();
    setShowScanner(false);
    setScanSuccess(false);
    setScanSuccessLabel("");
    setScanError("");
  }, [stopQrScanner]);

  const processScannedValue = useCallback(async (decodedText) => {
    if (scanSuccess) return;

    const rawValue = String(decodedText || "").trim();

    // ------------------------------------------------------
    // TYPE 1: COACH QR
    // Supports:
    //   https://fyp-shutter-track.vercel.app/players?tab=coach&coach=<user-id>
    //   SHUTTLETRACK_COACH:<user-id>
    // ------------------------------------------------------
    let scannedCoachId = "";

    if (rawValue.startsWith("SHUTTLETRACK_COACH:")) {
      scannedCoachId = rawValue
        .slice("SHUTTLETRACK_COACH:".length)
        .trim();
    } else {
      try {
        const scannedUrl = rawValue.startsWith("/")
          ? new URL(rawValue, window.location.origin)
          : new URL(rawValue);

        scannedCoachId =
          scannedUrl.searchParams.get("coach") || "";
      } catch {
        scannedCoachId = "";
      }
    }

    if (scannedCoachId) {
      const scannedCoach = coaches.find(
        (coach) =>
          String(coach.userId || "") === String(scannedCoachId) ||
          String(coach.id || "") === String(scannedCoachId)
      );

      if (!scannedCoach) {
        setScanError(
          "Coach profile not found. The profile may be private or unavailable."
        );
        return;
      }

      setScanError("");
      setScanSuccess(true);
      setScanSuccessLabel("Coach found");
      setTab("coach");
      setSelected(null);
      setSelectedCoach(scannedCoach);

      if (isMobileDirectory) {
        setShowMobileCoachDetail(true);
        setShowMobilePlayerDetail(false);
      }

      if (qrScannerRef.current?.isScanning) {
        try {
          await qrScannerRef.current.pause(true);
        } catch (error) {
          console.warn("Unable to pause scanner after coach QR:", error);
        }
      }

      scanCloseTimerRef.current = window.setTimeout(async () => {
        await closeScanner();
      }, 900);

      return;
    }

    // ------------------------------------------------------
    // TYPE 2: PLAYER QR
    // Supports:
    //   SHUTTLETRACK_PLAYER:<user-id>
    //   URLs containing ?player=<user-id>, /player/, /p/, or /scan/
    // ------------------------------------------------------
    let scannedUserId = "";

    if (rawValue.startsWith("SHUTTLETRACK_PLAYER:")) {
      scannedUserId = rawValue
        .slice("SHUTTLETRACK_PLAYER:".length)
        .trim();
    } else {
      try {
        const scannedUrl = new URL(rawValue);
        const parts = scannedUrl.pathname.split("/").filter(Boolean);

        const playerFromQuery =
          scannedUrl.searchParams.get("player") || "";

        const playerMarkerIndex = parts.findIndex(
          (part) =>
            part === "player" ||
            part === "p" ||
            part === "scan"
        );

        scannedUserId =
          playerFromQuery ||
          (playerMarkerIndex >= 0
            ? parts[parts.length - 1] || ""
            : "");
      } catch {
        scannedUserId = "";
      }
    }

    if (!scannedUserId) {
      setScanError(
        "This is not a valid ShuttleTrack QR code. Scan a player QR or coach QR."
      );
      return;
    }

    if (currentUserId && scannedUserId === currentUserId) {
      setScanError(
        "This is your own player QR code. Scan another player's QR."
      );
      return;
    }

    const scannedPlayer = players.find(
      (player) =>
        String(player.userId || "") === scannedUserId ||
        String(player.id || "") === scannedUserId
    );

    if (!scannedPlayer) {
      setScanError(
        "Player profile not found. The profile may be private or unavailable."
      );
      return;
    }

    setScanError("");
    setScanSuccess(true);
    setScanSuccessLabel("Player found");
    setTab("all");
    setSelected(scannedPlayer);
    setSelectedCoach(null);

    if (isMobileDirectory) {
      setShowMobilePlayerDetail(true);
      setShowMobileCoachDetail(false);
    }

    if (qrScannerRef.current?.isScanning) {
      try {
        await qrScannerRef.current.pause(true);
      } catch (error) {
        console.warn("Unable to pause scanner after success:", error);
      }
    }

    scanCloseTimerRef.current = window.setTimeout(async () => {
      await closeScanner();
    }, 900);
  }, [
    closeScanner,
    coaches,
    currentUserId,
    isMobileDirectory,
    players,
    scanSuccess,
  ]);

  const startQrScanner = useCallback(async () => {
    if (scannerStarting || cameraActive || scanSuccess) return;
    setScanError("");
    try {
      await stopQrScanner();
      setScannerStarting(true);
      const readerElement = document.getElementById("shuttletrack-qr-reader");
      if (!readerElement) throw new Error("Scanner area is not ready. Please reopen the scanner.");
      const scanner = new Html5Qrcode("shuttletrack-qr-reader", { verbose: false });
      qrScannerRef.current = scanner;
      let cameraConfig = { facingMode: "environment" };
      try {
        const cameras = await Html5Qrcode.getCameras();
        if (cameras.length > 0) {
          const backCamera = cameras.find((camera) => /back|rear|environment/i.test(camera.label || ""));
          cameraConfig = backCamera?.id || cameras[0].id;
        }
      } catch (cameraListError) {
        console.warn("Unable to list cameras, using default camera:", cameraListError);
      }
      await scanner.start(
        cameraConfig,
        {
          fps: 10,
          qrbox: (viewfinderWidth, viewfinderHeight) => {
            // html5-qrcode requires every qrbox dimension to be at least 50px.
            // On some phones the scanner briefly reports a small viewfinder
            // while the camera is starting, which previously produced a box
            // smaller than 50px and crashed the scanner.
            const shortestSide = Math.min(
              Number(viewfinderWidth) || 0,
              Number(viewfinderHeight) || 0
            );

            const calculatedSize = Math.floor(shortestSide * 0.72);

            // Keep the scan area valid for html5-qrcode.
            // 220px is a comfortable target, but never return below 50px.
            const size = Math.max(
              50,
              Math.min(
                calculatedSize > 0 ? calculatedSize : 220,
                shortestSide >= 50 ? shortestSide : 220
              )
            );

            return {
              width: size,
              height: size,
            };
          },
          aspectRatio: 1,
        },
        processScannedValue,
        () => {}
      );
      setCameraActive(true);
    } catch (error) {
      console.error("Failed to start QR scanner:", error);
      setScanError(error?.message || "Camera could not start. Allow camera permission and try again.");
      await stopQrScanner();
    } finally {
      setScannerStarting(false);
    }
  }, [cameraActive, processScannedValue, scanSuccess, scannerStarting, stopQrScanner]);

  useEffect(() => {
    if (!showScanner) return undefined;
    const timer = window.setTimeout(() => startQrScanner(), 150);
    return () => window.clearTimeout(timer);
  }, [showScanner, startQrScanner]);

  useEffect(() => {
    return () => {
      if (scanCloseTimerRef.current) window.clearTimeout(scanCloseTimerRef.current);
      const scanner = qrScannerRef.current;
      qrScannerRef.current = null;
      if (scanner?.isScanning) scanner.stop().catch(() => {});
    };
  }, []);

  function switchTab(nextTab) {
    setTab(nextTab);
    setSelected(null);
    setSelectedCoach(null);
    setShowMobilePlayerDetail(false);
    setShowMobileCoachDetail(false);
  }

  if (loading && !showLoader) return null;
  if (showLoader) return <div className={styles.card}><Loader text="Loading player directory..." /></div>;

  return (
    <div className={styles.playerReadablePage}>
      <style>{`
        /*
         * Desktop keeps the existing split list/detail layout.
         * Mobile uses the popup detail view so users do not have to
         * scroll through a long directory before reaching the profile.
         */
        @media (max-width: 900px) {
          .playersDirectoryDesktopDetail {
            display: none !important;
          }
        }
      `}</style>

      <div className={styles.pageHead} style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14 }}>
        <div>
          <div className={styles.pageTitle}>Players, Opponents & Coaches</div>
          <div className={styles.pageSub}>Search players, find partners, review opponents and connect with a coach</div>
        </div>

        {!isMobileDirectory && (
          <NotificationBell
            supabase={supabase}
            title="Notifications"
            mode="players"
            includePartnerRequests
            onPartnerChanged={fetchData}
          />
        )}
      </div>

      <style>{`@media (max-width: 900px) {
        .players-directory-header-actions {
          margin-left: 0 !important;
          justify-content: flex-start !important;
          width: 100%;
        }
      }`}</style>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, marginBottom: 16, flexWrap: "wrap" }}>
        <div className={styles.tabs} style={{ marginBottom: 0, width: "fit-content", flex: "0 1 auto", minWidth: 0 }}>
          <button className={`${styles.tab} ${tab === "all" ? styles.tabActive : ""}`} onClick={() => switchTab("all")}>All players</button>
          <button className={`${styles.tab} ${tab === "partner" ? styles.tabActive : ""}`} onClick={() => switchTab("partner")}>Find partner</button>
          <button className={`${styles.tab} ${tab === "opp" ? styles.tabActive : ""}`} onClick={() => switchTab("opp")}>My opponents</button>
          <button className={`${styles.tab} ${tab === "fav" ? styles.tabActive : ""}`} onClick={() => switchTab("fav")}>My favourites</button>
          <button className={`${styles.tab} ${tab === "coach" ? styles.tabActive : ""}`} onClick={() => switchTab("coach")}>Find coach</button>
        </div>

        <div
          className="players-directory-header-actions"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginLeft: "auto",
            flexShrink: 0,
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={() => setShowMyQr(true)}
            style={{ whiteSpace: "nowrap" }}
          >
            My QR
          </button>

          <button
            type="button"
            className={styles.btnOutline}
            onClick={() => {
              setScanError("");
              setScanSuccess(false);
              setScanSuccessLabel("");
              setShowScanner(true);
            }}
            style={{ whiteSpace: "nowrap" }}
          >
            Scan QR
          </button>

          {isMobileDirectory && (
            <NotificationBell
              supabase={supabase}
              title="Notifications"
              mode="players"
              includePartnerRequests
              onPartnerChanged={fetchData}
            />
          )}
        </div>
      </div>

      {(tab === "all" || tab === "partner") && (
        <section ref={incomingPartnerSectionRef} id="incoming-partner-requests" className={styles.card} style={{ marginBottom: 16, scrollMarginTop: 24 }}>
          <div className={styles.cardTitle}>Partner Requests ({incomingPartnerRequests.length + pendingOutgoingPartnerRequests.length})</div>
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 12 }}>Review incoming requests and track requests you've sent.</div>
          {incomingPartnerRequests.length === 0 && pendingOutgoingPartnerRequests.length === 0 && !incomingPartnerError && !outgoingPartnerError && (
            <div style={{ padding: 12, color: C.muted, fontSize: 12 }}>No pending partner requests.</div>
          )}
          {incomingPartnerRequests.length > 0 && (
            <div style={{ fontSize: 12, fontWeight: 800, color: C.text, marginBottom: 10 }}>Received ({incomingPartnerRequests.length})</div>
          )}
          {incomingPartnerError && <div role="alert" style={{ marginBottom: 12, padding: 10, borderRadius: 10, color: "#B91C1C", background: "#FEF2F2" }}>{incomingPartnerError}</div>}
          {incomingPartnerRequests.map(request => {
            const highlighted = String(searchParams.get("request") || "") === String(request.id) || String(searchParams.get("requester") || "") === String(request.requester_user_id);
            return (
              <div key={request.id} style={{ border: highlighted ? "2px solid #1A5FFF" : `1px solid ${C.line}`, borderRadius: 12, padding: 14, marginBottom: 10, background: highlighted ? C.soft : C.card }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 130 }}>
                    <div style={{ color: C.text, fontSize: 14, fontWeight: 800 }}>{request.requester_name || "A player"}</div>
                    <div style={{ color: C.muted, fontSize: 11 }}>Wants to connect as your badminton partner</div>
                  </div>
                  <button type="button" className={styles.btnOutline} onClick={() => viewIncomingPartnerProfile(request)}>View Profile</button>
                  <button type="button" className={styles.btnOutline} disabled={Boolean(respondingPartnerId)} onClick={() => respondToIncomingPartnerRequest(request, "rejected")}>Decline</button>
                  <button type="button" className={styles.btnPrimary} disabled={Boolean(respondingPartnerId)} onClick={() => respondToIncomingPartnerRequest(request, "accepted")}>{respondingPartnerId === request.id ? "Saving..." : "Accept"}</button>
                </div>
                {request.message && <div style={{ marginTop: 10, padding: 11, borderRadius: 9, background: C.soft, color: C.text, fontSize: 12, lineHeight: 1.6, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><strong>Message:</strong> {request.message}</div>}
              </div>
            );
          })}
          <div id="outgoing-partner-requests" style={{ scrollMarginTop: 24 }}>
            {pendingOutgoingPartnerRequests.length > 0 && (
              <div style={{ fontSize: 12, fontWeight: 800, color: C.text, marginTop: incomingPartnerRequests.length > 0 ? 18 : 0, marginBottom: 10 }}>Sent · Pending ({pendingOutgoingPartnerRequests.length})</div>
            )}
          </div>
          {outgoingPartnerError && <div role="alert" style={{ marginBottom: 12, padding: 10, borderRadius: 10, color: "#B91C1C", background: "#FEF2F2" }}>{outgoingPartnerError}</div>}
          {pendingOutgoingPartnerRequests.map(request => {
            const recipient = players.find(player =>
              String(player.userId || "") === String(request.recipient_user_id)
            );
            const recipientName = recipient?.name || request.recipient_name || "Player";
            return (
              <div key={request.id} style={{ border: `1px solid ${C.line}`, borderRadius: 12, padding: 14, marginBottom: 10, background: C.card }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 140 }}>
                    <div style={{ color: C.text, fontSize: 14, fontWeight: 800 }}>{recipientName}</div>
                    <div style={{ color: C.muted, fontSize: 11, marginTop: 3 }}>
                      Sent {request.created_at ? new Date(request.created_at).toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" }) : "recently"}
                    </div>
                  </div>
                  <span className={styles.badgeAmber}>Pending</span>
                  {recipient && (
                    <button type="button" className={styles.btnOutline} onClick={() => openPlayerDetail(recipient)}>View Profile</button>
                  )}
                  <button
                    type="button"
                    className={styles.btnOutline}
                    style={{ color: "#DC2626", borderColor: "#FECACA", background: "#FEF2F2" }}
                    onClick={() => cancelPartnerRequest(recipient || { id: request.recipient_user_id, userId: request.recipient_user_id, name: recipientName })}
                  >
                    Cancel Request
                  </button>
                </div>
                {request.message && (
                  <div style={{ marginTop: 10, padding: 11, borderRadius: 9, background: C.soft, color: C.text, fontSize: 12, lineHeight: 1.6, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                    <strong>Your message:</strong> {request.message}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {tab !== "partner" && tab !== "coach" && (
        <div className={styles.g2}>
          <div>
            <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
              <input className={styles.formInput} style={{ flex: 1, minWidth: 160 }} placeholder="Search by name, club or state..." value={search} onChange={(event) => setSearch(event.target.value)} />
              <select className={styles.formSelect} style={{ width: 130 }} value={levelFilter} onChange={(event) => setLevelFilter(event.target.value)}>
                <option value="">All levels</option>
                {PLAYING_LEVEL_OPTIONS.map((level) => (
                  <option key={level} value={level}>{level}</option>
                ))}
              </select>
              <select className={styles.formSelect} style={{ width: 130 }} value={styleFilter} onChange={(event) => setStyleFilter(event.target.value)}>
                <option value="">All styles</option><option>Aggressive</option><option>Defensive</option><option>All-round</option><option>Attacking</option>
              </select>
            </div>

            <div style={{ fontSize: 12, color: C.muted, marginBottom: 10, fontWeight: 600 }}>{filtered.length} player{filtered.length !== 1 ? "s" : ""} found</div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 8,
                maxHeight: "600px",
                overflowY: "auto",
                overflowX: "hidden",
                paddingRight: 6,
                paddingBottom: 4,
                overscrollBehavior: "contain",
              }}
            >
              {filtered.length === 0 && <div className={styles.card} style={{ textAlign: "center", padding: 40, color: C.muted }}>{tab === "fav" ? "You have not added any favourite players yet." : "No players match your search."}</div>}
              {filtered.map((player) => {
                const isSelected = selected?.id === player.id;
                return (
                  <div key={player.id} onClick={() => openPlayerDetail(player)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderRadius: 16, cursor: "pointer", background: isSelected ? C.soft : C.card, border: isSelected ? "2px solid #1A5FFF" : `1.5px solid ${C.line}` }}>
                    {player.avatarUrl ? (
                      <img
                        src={player.avatarUrl}
                        alt={`${player.name} profile`}
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: "50%",
                          objectFit: "cover",
                          flexShrink: 0,
                        }}
                      />
                    ) : (
                      <div className={styles.av}>{player.init}</div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 13, color: C.text }}>{player.name}</div>
                      <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{player.club} · {player.state}</div>
                      <div style={{ marginTop: 6, display: "flex", gap: 4, flexWrap: "wrap" }}>
                        <span className={styles.badgeBlue}>{player.level}</span>
                        <span className={styles.badgeGray}>{player.style}</span>
                        {player.isOpp && <span className={styles.badgeAmber}>Opponent</span>}
                        {player.isPartner && <span className={styles.badgeGreen}>Partner</span>}
                        {player.isFavourite && <span className={styles.badgeBlue}>Favourite</span>}
                      </div>
                    </div>
                    {player.hasHeadToHead && <span className={styles.badgeAmber}>H2H {player.w}W {player.l}L</span>}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="playersDirectoryDesktopDetail">
            {!selected ? (
              <div className={styles.card} style={{ height: 200, display: "flex", alignItems: "center", justifyContent: "center", color: C.muted }}>Select a player</div>
            ) : (
              <PlayerDetail
                key={`${selected.id}-${selected.isOpp}-${selected.isPartner}-${selected.isFavourite}`}
                p={selected}
                isPartner={selected.isPartner}
                onAddOpponent={(player) => { addConnection(player, "opponent"); setTab("opp"); }}
                onRemoveOpponent={(player) => { removeConnection(player, "opponent"); setTab("all"); }}
                onAddPartner={openPartnerRequest}
                onCancelPartnerRequest={cancelPartnerRequest}
                onRemovePartner={(player) => removeConnection(player, "partner")}
                onAddFavourite={(player) => addConnection(player, "favourite")}
                onRemoveFavourite={(player) => removeConnection(player, "favourite")}
                onReport={openPlayerReport}
                onChatPlayer={chatWithPlayer}
              />
            )}
          </div>
        </div>
      )}

      {tab === "partner" && (
        <div className={styles.g2}>
          <div>
            <div className={styles.card}>
              <div className={styles.cardTitle}>Find suitable partner</div>
              <FormSelect label="Game type" value={partnerCriteria.gameType} onChange={(value) => setPartnerCriteria((previous) => ({ ...previous, gameType: value }))} options={["Singles", "Men's Doubles", "Women's Doubles", "Mixed Doubles"]} />
              {partnerCriteria.gameType === "Mixed Doubles" && !normaliseMatchGender(currentPlayerMatchProfile.gender) && (
                <div style={{ fontSize: 12, color: C.muted, marginBottom: 12 }}>
                  Add your gender in My Profile to receive opposite-gender Mixed Doubles recommendations.
                </div>
              )}
              <FormSelect
                label="Partner level"
                value={partnerCriteria.level}
                onChange={(value) =>
                  setPartnerCriteria((previous) => ({
                    ...previous,
                    level: value,
                  }))
                }
                options={["Any", ...PLAYING_LEVEL_OPTIONS]}
              />
              <FormSelect label="Partner style" value={partnerCriteria.style} onChange={(value) => setPartnerCriteria((previous) => ({ ...previous, style: value }))} options={["Any", "Aggressive", "Defensive", "All-round", "Attacking"]} />
              <FormSelect label="State" value={partnerCriteria.state} onChange={(value) => setPartnerCriteria((previous) => ({ ...previous, state: value }))} options={["Any", "Penang", "Selangor", "Kuala Lumpur", "Johor"]} />
              <FormSelect label="Goal" value={partnerCriteria.goal} onChange={(value) => setPartnerCriteria((previous) => ({ ...previous, goal: value }))} options={["Casual", "Training", "Tournament"]} />

            </div>

            <div className={styles.card} style={{ marginTop: 12 }}>
              <div className={styles.cardTitle}>Saved partners</div>
              {savedPartners.length === 0 && <div style={{ fontSize: 13, color: C.muted }}>No saved partners yet.</div>}
              {savedPartners.map((player) => (
                <div key={player.id} className={styles.listRow}>
                  <div className={styles.av}>{player.init}</div>
                  <div style={{ flex: 1 }}><div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{player.name}</div><div style={{ fontSize: 11, color: C.muted }}>{player.club} · {player.level} · {player.style}</div></div>
                  <button className={styles.btnOutline} style={{ fontSize: 11, padding: "5px 10px", color: "#DC2626", borderColor: "#FECACA", background: "#FEF2F2" }} onClick={() => removeConnection(player, "partner")}>Remove</button>
                </div>
              ))}
            </div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardTitle}>Recommended partners</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {partnerRecommendations.length === 0 && (
                <div
                  style={{
                    padding: 28,
                    textAlign: "center",
                    color: C.muted,
                    fontSize: 12,
                  }}
                >
                  No eligible partners are currently available.
                </div>
              )}
              {partnerRecommendations.map((player) => (
                <div
                  key={player.id}
                  onClick={() => openPlayerDetail(player)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      openPlayerDetail(player);
                    }
                  }}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "44px minmax(0,1fr) 76px 110px",
                    gap: 12,
                    alignItems: "center",
                    padding: "12px 0",
                    borderBottom: `1px solid ${C.line}`,
                    cursor: "pointer",
                  }}
                >
                  <div className={styles.av}>{player.init}</div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: C.text }}>{player.name}</div>
                    <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{player.club} · {player.state}</div>
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 6 }}>
                      <span className={styles.badgeBlue}>{player.level}</span><span className={styles.badgeGray}>{player.style}</span>
                      {player.reasons.map((reason) => <span key={reason} className={styles.badgeAmber}>{reason}</span>)}
                    </div>
                  </div>
                  <div style={{ textAlign: "center" }}><div style={{ fontSize: 10, color: C.muted }}>Match</div><div style={{ fontSize: 20, fontWeight: 900, color: player.matchScore >= 75 ? "#00976C" : "#1A5FFF" }}>{player.matchScore}%</div></div>
                  {player.isPartner ? (
                    <button
                      className={styles.btnOutline}
                      style={{
                        color: "#DC2626",
                        borderColor: "#FECACA",
                        background: "#FEF2F2",
                      }}
                      onClick={(event) => {
                        event.stopPropagation();
                        removeConnection(player, "partner");
                      }}
                    >
                      Remove
                    </button>
                  ) : player.partnerRequestStatus === "pending" ? (
                    <button
                      className={styles.btnOutline}
                      onClick={(event) => {
                        event.stopPropagation();
                        cancelPartnerRequest(player);
                      }}
                      style={{
                        color: "#DC2626",
                        borderColor: "#FECACA",
                        background: "#FEF2F2",
                      }}
                    >
                      Cancel
                    </button>
                  ) : (
                    <button
                      className={styles.btnPrimary}
                      style={{
                        justifyContent: "center",
                        textAlign: "center",
                      }}
                      onClick={(event) => {
                        event.stopPropagation();
                        openPartnerRequest(player);
                      }}
                    >
                      Request
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "coach" && (
        <div className={styles.g2}>
          <div>
            <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
              <input className={styles.formInput} style={{ flex: 1, minWidth: 180 }} placeholder="Search coach, club, state or specialty..." value={coachSearch} onChange={(event) => setCoachSearch(event.target.value)} />
              <select className={styles.formSelect} style={{ width: 150 }} value={coachLevelFilter} onChange={(event) => setCoachLevelFilter(event.target.value)}><option value="">All coaching levels</option>{coachLevels.map((level) => <option key={level}>{level}</option>)}</select>
              <select className={styles.formSelect} style={{ width: 135 }} value={coachStateFilter} onChange={(event) => setCoachStateFilter(event.target.value)}><option value="">All states</option>{coachStates.map((state) => <option key={state}>{state}</option>)}</select>
              <select className={styles.formSelect} style={{ width: 150 }} value={coachSpecialtyFilter} onChange={(event) => setCoachSpecialtyFilter(event.target.value)}><option value="">All specialties</option>{coachSpecialties.map((specialty) => <option key={specialty}>{specialty}</option>)}</select>
            </div>

            <div style={{ fontSize: 12, color: C.muted, marginBottom: 10, fontWeight: 600 }}>{filteredCoaches.length} coach{filteredCoaches.length !== 1 ? "es" : ""} found</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {filteredCoaches.length === 0 && <div className={styles.card} style={{ textAlign: "center", padding: 40, color: C.muted }}>No coaches match your search.</div>}
              {filteredCoaches.map((coach) => {
                const isSelected = selectedCoach?.id === coach.id;
                return (
                  <div key={coach.id} onClick={() => openCoachDetail(coach)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderRadius: 16, cursor: "pointer", background: isSelected ? C.soft : C.card, border: isSelected ? "2px solid #1A5FFF" : `1.5px solid ${C.line}` }}>
                    {coach.avatarUrl ? <img src={coach.avatarUrl} alt={`${coach.name} profile`} style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} /> : <div className={styles.av}>{coach.init}</div>}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 13, color: C.text }}>{coach.name}</div>
                      <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{coach.club} · {coach.state} · {coach.yearsExperience} year{coach.yearsExperience === 1 ? "" : "s"} experience</div>
                      <div style={{ marginTop: 6, display: "flex", gap: 4, flexWrap: "wrap" }}><span className={styles.badgeBlue}>{coach.coachingLevel}</span>{coach.specialties.slice(0, 2).map((specialty) => <span key={specialty} className={styles.badgeGray}>{specialty}</span>)}</div>
                    </div>
                    {coach.requestStatus === "accepted" ? <span className={styles.badgeGreen}>My coach</span> : coach.requestStatus === "pending" ? <span className={styles.badgeAmber}>Request pending</span> : coach.isAccepting ? <span className={styles.badgeGreen}>Available</span> : <span className={styles.badgeGray}>Unavailable</span>}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="playersDirectoryDesktopDetail">
            {!selectedCoach ? <div className={styles.card} style={{ height: 200, display: "flex", alignItems: "center", justifyContent: "center", color: C.muted }}>Select a coach</div> : <CoachDetail
                key={`${selectedCoach.id}-${selectedCoach.requestStatus}-${selectedCoach.reviewCount}-${selectedCoach.myReview?.updated_at || ""}`}
                coach={selectedCoach}
                onRequest={openCoachRequest}
                onCancel={cancelCoachRelationship}
                onAcceptIncoming={acceptIncomingCoachRequest}
                onDeclineIncoming={declineIncomingCoachRequest}
                onReport={openCoachReport}
                onRequestClub={requestCoachClub}
                onCancelClubRequest={cancelCoachClubRequest}
                onSaveReview={saveCoachReview}
              />}
          </div>
        </div>
      )}

      {(isMobileDirectory || tab === "partner") && showMobilePlayerDetail && selected && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowMobilePlayerDetail(false);
            }
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 2500,
            background: "rgba(13, 27, 62, 0.5)",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            padding: 12,
            overflowY: "auto",
          }}
        >
          <div
            style={{
              width: "min(760px, 100%)",
              maxHeight: "calc(100vh - 24px)",
              overflowY: "auto",
              background: C.card,
              borderRadius: 18,
              boxShadow: "0 24px 60px rgba(13,27,62,0.28)",
            }}
          >
            <div
              style={{
                position: "sticky",
                top: 0,
                zIndex: 5,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                padding: "12px 14px",
                background: C.card,
                borderBottom: `1px solid ${C.line}`,
              }}
            >
              <div
                style={{
                  minWidth: 0,
                  fontSize: 14,
                  fontWeight: 700,
                  color: C.text,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {selected.name}
              </div>

              <button
                type="button"
                className={styles.btnOutline}
                onClick={() => setShowMobilePlayerDetail(false)}
                style={{ flexShrink: 0 }}
              >
                Close
              </button>
            </div>

            <div style={{ padding: 12 }}>
              <PlayerDetail
                key={`mobile-${selected.id}-${selected.isOpp}-${selected.isPartner}-${selected.isFavourite}`}
                p={selected}
                isPartner={selected.isPartner}
                onAddOpponent={(player) => {
                  addConnection(player, "opponent");
                  setTab("opp");
                }}
                onRemoveOpponent={(player) => {
                  removeConnection(player, "opponent");
                  setTab("all");
                }}
                onAddPartner={openPartnerRequest}
                onCancelPartnerRequest={cancelPartnerRequest}
                onRemovePartner={(player) =>
                  removeConnection(player, "partner")
                }
                onAddFavourite={(player) =>
                  addConnection(player, "favourite")
                }
                onRemoveFavourite={(player) =>
                  removeConnection(player, "favourite")
                }
                onReport={openPlayerReport}
                onChatPlayer={chatWithPlayer}
              />
            </div>
          </div>
        </div>
      )}

      {isMobileDirectory && showMobileCoachDetail && selectedCoach && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowMobileCoachDetail(false);
            }
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 2500,
            background: "rgba(13, 27, 62, 0.5)",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            padding: 12,
            overflowY: "auto",
          }}
        >
          <div
            style={{
              width: "min(760px, 100%)",
              maxHeight: "calc(100vh - 24px)",
              overflowY: "auto",
              background: C.card,
              borderRadius: 18,
              boxShadow: "0 24px 60px rgba(13,27,62,0.28)",
            }}
          >
            <div
              style={{
                position: "sticky",
                top: 0,
                zIndex: 5,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                padding: "12px 14px",
                background: C.card,
                borderBottom: `1px solid ${C.line}`,
              }}
            >
              <div
                style={{
                  minWidth: 0,
                  fontSize: 14,
                  fontWeight: 700,
                  color: C.text,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {selectedCoach.name}
              </div>

              <button
                type="button"
                className={styles.btnOutline}
                onClick={() => setShowMobileCoachDetail(false)}
                style={{ flexShrink: 0 }}
              >
                Close
              </button>
            </div>

            <div style={{ padding: 12 }}>
              <CoachDetail
                key={`mobile-${selectedCoach.id}-${selectedCoach.requestStatus}`}
                coach={selectedCoach}
                onRequest={openCoachRequest}
                onCancel={cancelCoachRelationship}
                onAcceptIncoming={acceptIncomingCoachRequest}
                onDeclineIncoming={declineIncomingCoachRequest}
                onReport={openCoachReport}
                onRequestClub={requestCoachClub}
                onCancelClubRequest={cancelCoachClubRequest}
                onSaveReview={saveCoachReview}
              />
            </div>
          </div>
        </div>
      )}

      {showMyQr && (
        <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowMyQr(false); }} style={{ position: "fixed", inset: 0, zIndex: 3200, background: "rgba(13, 27, 62, 0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }}>
          <div style={{ width: "min(420px, 100%)", background: C.card, borderRadius: 20, padding: 24, textAlign: "center", boxShadow: "0 24px 60px rgba(13,27,62,0.28)" }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 18, textAlign: "left" }}>
              <div><div style={{ fontSize: 20, fontWeight: 800, color: C.text }}>My Player QR</div><div style={{ marginTop: 4, fontSize: 12, color: C.muted }}>Let another ShuttleTrack player or coach scan this code.</div></div>
              <button type="button" aria-label="Close QR" onClick={() => setShowMyQr(false)} style={{ width: 34, height: 34, borderRadius: 999, border: `1px solid ${C.line}`, background: C.card, color: C.muted, cursor: "pointer", fontSize: 18, flexShrink: 0 }}>×</button>
            </div>
            {!currentUserId ? <div style={{ padding: 30, color: C.muted }}>Loading your QR code...</div> : <><div style={{ display: "inline-block", padding: 14, background: "#FFFFFF", border: `1px solid ${C.line}`, borderRadius: 16 }}><QRCodeCanvas
                    value={`${APP_ORIGIN}${window.location.pathname}?player=${encodeURIComponent(
                      currentUserId
                    )}`}
                    size={240}
                    level="H"
                    includeMargin
                  /></div><div style={{ marginTop: 16, fontSize: 12, lineHeight: 1.6, color: C.muted }}>This QR opens your ShuttleTrack player profile. It contains your ShuttleTrack player identifier in the link, not your password or private account information.</div></>}
          </div>
        </div>
      )}

      {showScanner && (
        <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeScanner(); }} style={{ position: "fixed", inset: 0, zIndex: 3200, background: "rgba(13, 27, 62, 0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }}>
          <div style={{ width: "min(520px, 100%)", maxHeight: "calc(100vh - 36px)", overflowY: "auto", background: C.card, borderRadius: 20, padding: 20, boxShadow: "0 24px 60px rgba(13,27,62,0.28)" }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
              <div><div style={{ fontSize: 20, fontWeight: 800, color: C.text }}>Scan ShuttleTrack QR</div><div style={{ marginTop: 4, fontSize: 12, color: C.muted }}>Scan a player QR or coach QR.</div></div>
              <button type="button" aria-label="Close QR scanner" onClick={closeScanner} style={{ width: 34, height: 34, borderRadius: 999, border: `1px solid ${C.line}`, background: C.card, color: C.muted, cursor: "pointer", fontSize: 18, flexShrink: 0 }}>×</button>
            </div>

            <div style={{ position: "relative", overflow: "hidden", borderRadius: 18, border: scanSuccess ? "4px solid #16A34A" : scanError ? "3px solid #EF4444" : "3px solid #D9E2F2", background: scanSuccess ? "#F0FDF4" : "#0F172A", minHeight: 300, transition: "border-color 0.2s ease, background 0.2s ease", boxShadow: scanSuccess ? "0 0 0 6px rgba(22,163,74,0.13)" : "none" }}>
              <div id="shuttletrack-qr-reader" style={{ width: "100%", minHeight: 300, background: "#0F172A" }} />
              {!cameraActive && !scannerStarting && !scanSuccess && <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, padding: 24, textAlign: "center", background: "linear-gradient(180deg,#172554,#0F172A)", color: "#FFFFFF" }}><div style={{ fontSize: 38 }}>📷</div><div style={{ fontSize: 13, lineHeight: 1.6, opacity: 0.85 }}>Camera did not start automatically. Press the button below and allow camera permission.</div><button type="button" className={styles.btnPrimary} onClick={startQrScanner}>Start camera</button></div>}
              {scannerStarting && <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(15,23,42,0.8)", color: "#FFFFFF", fontSize: 13, fontWeight: 800 }}>Starting camera...</div>}
              {scanSuccess && <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, background: "rgba(240,253,244,0.94)", color: "#166534", fontWeight: 900 }}><div style={{ width: 70, height: 70, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center", background: "#16A34A", color: "#FFFFFF", fontSize: 38 }}>✓</div>{scanSuccessLabel || "QR found"}</div>}
            </div>

            {scanError && <div style={{ marginTop: 12, padding: 12, borderRadius: 11, background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", fontSize: 12, lineHeight: 1.5 }}>{scanError}</div>}
            <div style={{ marginTop: 12, padding: 12, borderRadius: 11, background: C.soft, color: C.muted, fontSize: 11, lineHeight: 1.6 }}>This scanner accepts player QR codes and coach QR codes. Chrome must have camera permission enabled.</div>
          </div>
        </div>
      )}

      {partnerRequestTarget && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closePartnerRequest();
          }}
          style={{ position: "fixed", inset: 0, zIndex: 3800, background: "rgba(13, 27, 62, 0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }}
        >
          <form
            onSubmit={submitPartnerRequest}
            role="dialog"
            aria-modal="true"
            aria-labelledby="partner-request-dialog-title"
            style={{ width: "min(520px, 100%)", maxHeight: "90vh", overflowY: "auto", background: C.card, border: `1px solid ${C.line}`, borderRadius: 18, padding: 20, boxShadow: "0 24px 60px rgba(13,27,62,0.28)" }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 16 }}>
              <div>
                <div id="partner-request-dialog-title" style={{ fontSize: 18, fontWeight: 800, color: C.text }}>Request Partner</div>
                <div style={{ marginTop: 5, color: C.muted, fontSize: 12 }}>Send a partner request to {partnerRequestTarget.name}.</div>
              </div>
              <button type="button" aria-label="Close partner request" onClick={closePartnerRequest} disabled={sendingPartnerRequest} style={{ width: 32, height: 32, borderRadius: 999, border: `1px solid ${C.line}`, background: C.card, color: C.muted, cursor: "pointer", fontSize: 18 }}>×</button>
            </div>
            <label htmlFor="partner-request-message" style={{ display: "block", fontSize: 12, color: C.text, fontWeight: 700, marginBottom: 7 }}>Message (optional)</label>
            <textarea
              id="partner-request-message"
              className={styles.formInput}
              rows={4}
              maxLength={500}
              value={partnerRequestMessage}
              onChange={(event) => setPartnerRequestMessage(event.target.value)}
              disabled={sendingPartnerRequest}
              placeholder="Hi! Would you like to train or play badminton together?"
              style={{ width: "100%", boxSizing: "border-box", resize: "vertical", fontFamily: "inherit" }}
            />
            <div style={{ textAlign: "right", fontSize: 11, color: C.muted, marginTop: 5 }}>{partnerRequestMessage.length}/500</div>
            {partnerRequestError && <div role="alert" style={{ marginTop: 12, padding: 10, borderRadius: 9, background: "#FEF2F2", color: "#B91C1C", fontSize: 12 }}>{partnerRequestError}</div>}
            <div style={{ marginTop: 18, display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className={styles.btnOutline} disabled={sendingPartnerRequest} onClick={closePartnerRequest}>Cancel</button>
              <button type="submit" className={styles.btnPrimary} disabled={sendingPartnerRequest}>{sendingPartnerRequest ? "Sending..." : "Send Request"}</button>
            </div>
          </form>
        </div>
      )}

      {coachRequestTarget && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeCoachRequest();
          }}
          style={{ position: "fixed", inset: 0, zIndex: 3900, background: "rgba(13, 27, 62, 0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }}
        >
          <form
            onSubmit={submitCoachRequest}
            role="dialog"
            aria-modal="true"
            aria-labelledby="coach-request-dialog-title"
            style={{ width: "min(520px, 100%)", maxHeight: "90vh", overflowY: "auto", background: C.card, border: `1px solid ${C.line}`, borderRadius: 18, padding: 20, boxShadow: "0 24px 60px rgba(13,27,62,0.28)" }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 16 }}>
              <div>
                <div id="coach-request-dialog-title" style={{ fontSize: 18, fontWeight: 800, color: C.text }}>Request Coach</div>
                <div style={{ marginTop: 5, color: C.muted, fontSize: 12 }}>Send a coaching request to {coachRequestTarget.name}.</div>
              </div>
              <button type="button" aria-label="Close coach request" onClick={closeCoachRequest} disabled={sendingCoachRequest} style={{ width: 32, height: 32, borderRadius: 999, border: `1px solid ${C.line}`, background: C.card, color: C.muted, cursor: "pointer", fontSize: 18 }}>×</button>
            </div>
            <label htmlFor="coach-request-message" style={{ display: "block", fontSize: 12, color: C.text, fontWeight: 700, marginBottom: 7 }}>Message (optional)</label>
            <textarea
              id="coach-request-message"
              className={styles.formInput}
              rows={4}
              maxLength={500}
              value={coachRequestMessage}
              onChange={(event) => setCoachRequestMessage(event.target.value)}
              disabled={sendingCoachRequest}
              placeholder="Hi Coach! I'd like help improving my footwork and match consistency."
              style={{ width: "100%", boxSizing: "border-box", resize: "vertical", fontFamily: "inherit" }}
            />
            <div style={{ textAlign: "right", fontSize: 11, color: C.muted, marginTop: 5 }}>{coachRequestMessage.length}/500</div>
            {coachRequestError && <div role="alert" style={{ marginTop: 12, padding: 10, borderRadius: 9, background: "#FEF2F2", color: "#B91C1C", fontSize: 12 }}>{coachRequestError}</div>}
            <div style={{ marginTop: 18, display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className={styles.btnOutline} disabled={sendingCoachRequest} onClick={closeCoachRequest}>Cancel</button>
              <button type="submit" className={styles.btnPrimary} disabled={sendingCoachRequest}>{sendingCoachRequest ? "Sending..." : "Send Request"}</button>
            </div>
          </form>
        </div>
      )}

      <ReportModal target={reportTarget} submitting={submittingReport} onClose={() => { if (!submittingReport) setReportTarget(null); }} onSubmit={submitReport} />
    </div>
  );
}