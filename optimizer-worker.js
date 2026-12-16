/* APX Tools Bear Hunt Optimizer v2.4.10 RC4 Source
   Created by Valdrak. Production build is app.min.js. */

const VERSION = '2.4.10 RC4';
const ENGINE_VERSION = '2.4.10';
const BUILD_DATE = '2026-07-09';
const ENGINE_NAME = 'Adaptive Formation Engine';
const ENGINE_MODEL = 'Unified Candidate Pool + Flexible Leader Targets';
const APP_CONFIG = {
  productName: 'APX Tools',
  toolName: 'Bear Hunt Optimizer',
  organization: 'APX',
  community: 'Kingdom 1886',
  website: 'apxtools.org',
  attribution: 'Originally developed by APX and Valdrak.',
};
const DEFAULTS = {
  infantry: 100000,
  cavalry: 100000,
  archers: 100000,
  maxMarches: 4,
  allianceCap: 70000,
  includeLeader: false,
  leaderSize: 100000,
};
const STEP = 1; // v2.4.3: exact troop allocation; formatting handles readability.
const MARCH_SIZE_STEP = 50; // Candidate sizes scan in practical increments; troop allocation itself remains exact.
const MIN_MARCHES = 3;
const MAX_MARCHES = 6;
const DEFAULT_FLOOR = 32000;
const INFANTRY_SOFT_CAP = 0.10;
const MIN_INFANTRY_PER_FORMATION = 1;
const CAVALRY_FLOOR = 0.10;
const ARCHER_IDEAL = 0.70;
const JOINER_FLEX_TARGETS = [0.70, 0.65, 0.60, 0.55, 0.50]; // v2.3.13: evaluate lower Archer ratios when they preserve Leader/reference viability and fill cap.
const JOINER_ARCHER_ELITE_CEILING = 0.90;
const JOINER_ARCHER_COACH_CEILING = 0.90;
const ARCHER_EXCELLENT = 0.68;
const ARCHER_OPTIMAL = 0.50;
const LEADER_ARCHER_IDEAL = 0.80;
const LEADER_FLEX_TARGETS = [0.80, 0.75, 0.70, 0.65, 0.60, 0.55, 0.50];
const LEADER_ARCHER_ADVANCED = 0.90;
const LEADER_INF_TARGET = 0.10;
const LEADER_CAV_TARGET = 0.10;
const JOINER_SHARED_ARCHER_THRESHOLD = 0.80;
const LEADER_ADVANCED_MIN_FILL = 0.70; // Advanced Leader mode requires a meaningful Leader size.
const LEADER_REFERENCE_MIN_ARCHER = 0.45; // Joiner-priority advanced joiners must still leave a usable Leader reference.
const LEADER_REFERENCE_MIN_FILL = 0.70;
const UNDERFILLED_CAP_PENALTY_THRESHOLD = 0.95;

const STRATEGY_WEIGHTS = {
  joiners: {
    totalOutput: 38,
    archerRatio: 16,
    infantryDiscipline: 9,
    capUse: 19,
    leaderQuality: 14,
    joinerCount: 4,
  },
  leader: {
    // v2.4.3 AFE: Rally Leader Priority changes scoring weights only.
    // It strongly values Leader quality while still protecting viable joiner output.
    totalOutput: 26,
    archerRatio: 10,
    infantryDiscipline: 8,
    capUse: 12,
    leaderQuality: 40,
    joinerCount: 4,
  },
};


function parseNumber(value) {
  const cleaned = String(value || '').replace(/[^0-9]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function num(el) {
  return parseNumber(el.value);
}

function setFormattedInput(el, value) {
  el.value = Number(value || 0).toLocaleString('en-US');
}

function formatInputValue(el) {
  const value = parseNumber(el.value);
  el.value = value ? value.toLocaleString('en-US') : '';
}

function fmt(n) {
  if (!Number.isFinite(n)) return '—';
  return Math.floor(n).toLocaleString('en-US');
}

function pct(n, decimals = 1) {
  if (!Number.isFinite(n)) return '—';
  return `${(n * 100).toFixed(decimals)}%`;
}

function formationPct(part, total) {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return '—';
  return pct(part / total, 1);
}

function floorStep(n, step = STEP) {
  return Math.max(0, Math.floor(n / step) * step);
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function applyDefaults() {
  setFormattedInput(els.infantry, DEFAULTS.infantry);
  setFormattedInput(els.cavalry, DEFAULTS.cavalry);
  setFormattedInput(els.archers, DEFAULTS.archers);
  els.maxMarches.value = DEFAULTS.maxMarches;
  els.allianceCap.value = DEFAULTS.allianceCap;
  els.includeLeader.checked = DEFAULTS.includeLeader;
  setFormattedInput(els.leaderSize, DEFAULTS.leaderSize);
}

function getInputs() {
  const prioritizeLeader = els.includeLeader.checked;
  return {
    troops: {
      infantry: num(els.infantry),
      cavalry: num(els.cavalry),
      archers: num(els.archers),
    },
    maxMarches: clamp(Number(els.maxMarches.value) || MIN_MARCHES, MIN_MARCHES, MAX_MARCHES),
    cap: num(els.allianceCap),
    includeLeader: prioritizeLeader,
    leaderSize: num(els.leaderSize),
    strategy: prioritizeLeader ? 'leader' : 'joiners',
  };
}

function canPay(comp, count, troops) {
  return comp.infantry * count <= troops.infantry
    && comp.cavalry * count <= troops.cavalry
    && comp.archers * count <= troops.archers;
}

function subtractTroops(troops, comp, count = 1) {
  return {
    infantry: Math.max(0, troops.infantry - comp.infantry * count),
    cavalry: Math.max(0, troops.cavalry - comp.cavalry * count),
    archers: Math.max(0, troops.archers - comp.archers * count),
  };
}

function troopTotal(troops) {
  return troops.infantry + troops.cavalry + troops.archers;
}

function buildLeaderMarch(leaderSize, available, options = {}) {
  const requestedSize = floorStep(leaderSize);
  if (requestedSize <= 0) {
    return { infantry: 0, cavalry: 0, archers: 0, total: 0, ratio: 0, fillRatio: 0, status: 'Not configured', mode: 'standard', targetArcherRatio: clamp(Number(options.archerTarget || LEADER_ARCHER_IDEAL), 0.20, LEADER_ARCHER_IDEAL) };
  }

  const advanced = options.advanced === true;
  const availableTotal = floorStep(troopTotal(available));
  let targetSize = Math.min(requestedSize, availableTotal);
  if (options.maxLeaderSize) targetSize = Math.min(targetSize, floorStep(options.maxLeaderSize));

  let infantry = 0;
  let cavalry = 0;
  let archers = 0;
  let cavalrySubstituted = false;
  let infantrySubstituted = false;

  if (advanced) {
    // Advanced milestone: 1 Infantry, ~10% Cavalry, remainder Archers (roughly 90%).
    // This mode is only selected automatically when joiners can remain 70%+ Archers.
    const infTarget = available.infantry >= 1 ? 1 : 0;
    const cavTarget = floorStep(targetSize * LEADER_CAV_TARGET);
    const archTarget = Math.max(0, targetSize - infTarget - cavTarget);

    infantry = infTarget;
    cavalry = Math.min(floorStep(available.cavalry), cavTarget);
    archers = Math.min(floorStep(available.archers), floorStep(archTarget));

    let gap = targetSize - infantry - cavalry - archers;
    if (gap > 0) {
      const addArch = Math.min(floorStep(gap), Math.max(0, floorStep(available.archers - archers)));
      archers += addArch;
      gap -= addArch;
    }
    if (gap > 0) {
      const addCav = Math.min(floorStep(gap), Math.max(0, floorStep(available.cavalry - cavalry)));
      if (addCav > 0) cavalrySubstituted = true;
      cavalry += addCav;
      gap -= addCav;
    }

    const total = infantry + cavalry + archers;
    const ratio = total ? archers / total : 0;
    const fillRatio = requestedSize ? total / requestedSize : 0;
    let status = 'Advanced milestone';
    if (total <= 0) status = 'Not supported';
    else if (fillRatio < 0.95) status = 'Advanced milestone limited';
    else if (ratio < LEADER_ARCHER_ADVANCED - 0.02) status = 'Advanced milestone, Archer-light';

    return { infantry, cavalry, archers, total, ratio, fillRatio, requestedSize, targetSize, status, cavalrySubstituted, infantrySubstituted, mode: 'advanced', targetArcherRatio: LEADER_ARCHER_ADVANCED };
  }

  const leaderArcherTarget = clamp(Number(options.archerTarget || LEADER_ARCHER_IDEAL), 0.20, LEADER_ARCHER_IDEAL);
  const infTarget = floorStep(targetSize * LEADER_INF_TARGET);
  const cavTarget = floorStep(targetSize * LEADER_CAV_TARGET);
  const archTarget = floorStep(targetSize * leaderArcherTarget);

  infantry = Math.min(floorStep(available.infantry), infTarget);
  cavalry = Math.min(floorStep(available.cavalry), cavTarget);
  archers = Math.min(floorStep(available.archers), archTarget);

  let gap = targetSize - infantry - cavalry - archers;

  // v2.3.18: 10/10/80 is an ideal target, not a hard shrink rule.
  // If Archers cannot reach 80%, Cavalry may safely backfill toward the
  // requested Leader target as long as Cavalry does not overtake Archers.
  if (gap > 0) {
    const addCav = Math.min(
      floorStep(gap),
      Math.max(0, floorStep(available.cavalry - cavalry)),
      Math.max(0, archers - cavalry)
    );
    if (addCav > 0) cavalrySubstituted = true;
    cavalry += addCav;
    gap -= addCav;
  }

  // Infantry substitution is allowed only after safe Cavalry backfill. This
  // keeps the Leader more viable without forcing a tiny perfect-ratio march.
  if (gap > 0) {
    const addInf = Math.min(
      floorStep(gap),
      Math.max(0, floorStep(available.infantry - infantry)),
      Math.max(0, Math.max(archers, cavalry) - infantry)
    );
    if (addInf > 0) infantrySubstituted = true;
    infantry += addInf;
    gap -= addInf;
  }

  // If safe fill still left a small remainder, allow exact Cavalry then
  // Infantry fill inside the same guardrails.
  if (gap > 0 && gap < STEP) {
    const addCavExact = Math.min(gap, Math.max(0, available.cavalry - cavalry), Math.max(0, archers - cavalry));
    if (addCavExact > 0) cavalrySubstituted = true;
    cavalry += addCavExact;
    gap -= addCavExact;
  }
  if (gap > 0 && gap < STEP) {
    const addInfExact = Math.min(gap, Math.max(0, available.infantry - infantry), Math.max(0, Math.max(archers, cavalry) - infantry));
    if (addInfExact > 0) infantrySubstituted = true;
    infantry += addInfExact;
    gap -= addInfExact;
  }

  const tinyArcherThreshold = Math.max(500, Math.floor(targetSize * 0.005));
  if (archers > 0 && archers < tinyArcherThreshold) {
    let tinyGap = archers;
    archers = 0;
    const addCavTiny = Math.min(floorStep(tinyGap), Math.max(0, floorStep(available.cavalry - cavalry)));
    cavalry += addCavTiny;
    tinyGap -= addCavTiny;
    const addInfTiny = Math.min(floorStep(tinyGap), Math.max(0, floorStep(available.infantry - infantry)));
    infantry += addInfTiny;
  }

  const total = infantry + cavalry + archers;
  const ratio = total ? archers / total : 0;
  const fillRatio = requestedSize ? total / requestedSize : 0;
  let status = 'Ideal';
  if (total <= 0) {
    status = 'Not supported';
  } else if (total < requestedSize) {
    status = 'Limited';
  } else if (archers < archTarget && cavalrySubstituted && infantrySubstituted) {
    status = 'Archer-light, Cavalry and Infantry substituted';
  } else if (archers < archTarget && cavalrySubstituted) {
    status = 'Archer-light, Cavalry substituted';
  } else if (archers < archTarget && infantrySubstituted) {
    status = 'Archer-light, Infantry substituted';
  }

  return { infantry, cavalry, archers, total, ratio, fillRatio, requestedSize, targetSize, status, cavalrySubstituted, infantrySubstituted, mode: 'standard', targetArcherRatio: leaderArcherTarget };
}

function buildBestLeaderMarch(leaderSize, available, joinerRatio = 0, joinerCapUse = 0) {
  // v2.3.10: Rally Leader reference uses the target size as an ideal, not a hard display size.
  // When joiners are optimized first, test smaller practical Leader targets so the reference
  // does not become a full-size Cavalry/Infantry dump just because the entered target was larger.
  const requestedLeader = floorStep(leaderSize);
  const fractions = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5];
  const targets = [...new Set(fractions.map(f => floorStep(requestedLeader * f)).filter(v => v > 0))];
  if (requestedLeader > DEFAULT_FLOOR) targets.push(DEFAULT_FLOOR);

  const joinersAreProtected = joinerRatio >= ARCHER_IDEAL;
  const joinersAreMature = joinerRatio >= JOINER_SHARED_ARCHER_THRESHOLD;
  const joinersAreNearCap = joinerCapUse >= 0.95;

  let best = null;
  let bestScore = -Infinity;

  for (const target of targets) {
    const options = [
      ...LEADER_FLEX_TARGETS.map(archerTarget => buildLeaderMarch(leaderSize, available, { advanced: false, maxLeaderSize: target, archerTarget })),
      buildLeaderMarch(leaderSize, available, { advanced: true, maxLeaderSize: target })
    ];

    for (const leader of options) {
      if (!leader || leader.total <= 0) continue;

      // Advanced Leader only inherits true surplus after joiners are mature and near cap.
      if (leader.mode === 'advanced') {
        const advancedIsUsable = leader.fillRatio >= LEADER_ADVANCED_MIN_FILL && leader.ratio >= LEADER_ARCHER_IDEAL;
        if (!(joinersAreProtected && joinersAreMature && joinersAreNearCap && advancedIsUsable)) continue;
      }

      // v2.3.18: Leader reference scoring now favors practical viability.
      // A fuller Leader Formation with safe Cavalry backfill should beat a tiny
      // perfect-ratio Leader when it creates a stronger usable rally option.
      const ratioScore = clamp(leader.ratio / LEADER_ARCHER_IDEAL, 0, 1);
      const fillScore = clamp(leader.fillRatio, 0, 1);
      const sizeScore = requestedLeader ? clamp(leader.total / requestedLeader, 0, 1) : 0;
      let score = fillScore * 45 + sizeScore * 40 + ratioScore * 15;

      if (leader.ratio >= LEADER_REFERENCE_MIN_ARCHER) score += 5;
      if (leader.ratio < 0.20) score -= 45;
      if (leader.total < DEFAULT_FLOOR) score -= 10;
      if (leader.mode === 'advanced') score += 3;

      if (score > bestScore) {
        bestScore = score;
        best = leader;
      }
    }
  }

  return best || buildLeaderMarch(leaderSize, available, { advanced: false });
}

function buildJoinerComp(size, joiners, available, options = {}) {
  const maxInf = Math.floor(available.infantry / joiners);
  const maxCav = floorStep(available.cavalry / joiners);
  const maxArch = floorStep(available.archers / joiners);

  // v2.3 Formation Integrity:
  // - Every Formation needs at least 1 Infantry when Infantry is available.
  // - Cavalry should be at least 10% when the player has enough Cavalry.
  // - Archers consume as much remaining capacity as possible, up to the practical 90% joiner milestone.
  if (maxInf < MIN_INFANTRY_PER_FORMATION) return null;

  const cavFloor = floorStep(size * CAVALRY_FLOOR);

  // v2.3.6: 1-Infantry joiners are an advanced tactic, not the default.
  // Use the 1-Infantry approach only when the account can support an
  // 80%+ Archer joiner formation after keeping Cavalry near 10%.
  // Otherwise, keep a standard ~10% Infantry floor so smaller accounts do
  // not appear to be in advanced mode simply because they barely reached 70%.
  const maxArcherWithAdvancedInf = Math.min(maxArch, Math.max(0, size - MIN_INFANTRY_PER_FORMATION - Math.min(cavFloor, maxCav)));
  const allowAdvancedJoiner = options.allowAdvanced !== false;
  const advancedJoinerReady = allowAdvancedJoiner && (maxArcherWithAdvancedInf / size) >= JOINER_SHARED_ARCHER_THRESHOLD;
  let infantry = advancedJoinerReady ? MIN_INFANTRY_PER_FORMATION : Math.min(floorStep(size * INFANTRY_SOFT_CAP), maxInf);
  if (infantry < MIN_INFANTRY_PER_FORMATION) infantry = MIN_INFANTRY_PER_FORMATION;

  let cavalry = Math.min(cavFloor, maxCav);
  let archers = 0;

  let gap = size - infantry - cavalry;
  if (gap < 0) return null;

  // v2.3.10: Standard joiners target the 70% viable Archer core, then Cavalry backfills toward cap.
  // Advanced joiners may climb toward the practical 90% ceiling only when truly supported.
  const requestedArcherTarget = clamp(Number(options.archerTarget || ARCHER_IDEAL), ARCHER_OPTIMAL, JOINER_ARCHER_ELITE_CEILING);
  const standardArcherTarget = Math.min(ARCHER_IDEAL, requestedArcherTarget);
  const archerCeiling = floorStep(size * (advancedJoinerReady ? JOINER_ARCHER_ELITE_CEILING : standardArcherTarget));
  const firstArch = Math.min(gap, maxArch, archerCeiling);
  archers += floorStep(firstArch);
  gap = size - infantry - cavalry - archers;

  // Cavalry fills dead space, while respecting Cavalry <= Archers whenever possible.
  if (gap > 0) {
    const addCav = Math.min(floorStep(gap), Math.max(0, maxCav - cavalry), Math.max(0, archers - cavalry));
    cavalry += addCav;
    gap -= addCav;
  }

  // More Archers can unlock more Cavalry filler and improve the Formation.
  if (gap > 0) {
    const addArch = Math.min(floorStep(gap), Math.max(0, maxArch - archers), Math.max(0, archerCeiling - archers));
    archers += addArch;
    gap -= addArch;
  }
  if (gap > 0) {
    const addCav = Math.min(floorStep(gap), Math.max(0, maxCav - cavalry), Math.max(0, archers - cavalry));
    cavalry += addCav;
    gap -= addCav;
  }

  // Infantry above 1 is a last resort. Keep it below or near 10% whenever possible.
  if (gap > 0) {
    const infSoft = floorStep(size * INFANTRY_SOFT_CAP);
    const addInfSoft = Math.min(floorStep(gap), Math.max(0, Math.min(maxInf, infSoft) - infantry));
    infantry += addInfSoft;
    gap -= addInfSoft;
  }

  // Final fill if otherwise the candidate cannot exist.
  if (gap > 0) {
    const addArch = Math.min(floorStep(gap), Math.max(0, maxArch - archers), Math.max(0, archerCeiling - archers));
    archers += addArch;
    gap -= addArch;
  }
  if (gap > 0) {
    const addCav = Math.min(floorStep(gap), Math.max(0, maxCav - cavalry), Math.max(0, archers - cavalry));
    cavalry += addCav;
    gap -= addCav;
  }
  if (gap > 0) {
    const addInf = Math.min(floorStep(gap), Math.max(0, maxInf - infantry));
    infantry += addInf;
    gap -= addInf;
  }

  // v2.3.1: With the 1-Infantry minimum and 10-troop rounding, exact march sizes
  // can leave a tiny remainder such as 9 troops. Fill that tiny remainder exactly
  // so high-Archer formations are not rejected just because 1 + rounded values
  // cannot equal a clean cap number.
  if (gap > 0 && gap < STEP) {
    const addArchExact = Math.min(gap, Math.max(0, maxArch - archers), Math.max(0, archerCeiling - archers));
    archers += addArchExact;
    gap -= addArchExact;
  }
  if (gap > 0 && gap < STEP) {
    const addCavExact = Math.min(gap, Math.max(0, maxCav - cavalry), Math.max(0, archers - cavalry));
    cavalry += addCavExact;
    gap -= addCavExact;
  }
  if (gap > 0 && gap < STEP) {
    const addInfExact = Math.min(gap, Math.max(0, maxInf - infantry));
    infantry += addInfExact;
    gap -= addInfExact;
  }

  const total = infantry + cavalry + archers;
  if (total < size) return null;
  if (infantry < MIN_INFANTRY_PER_FORMATION) return null;
  if (maxCav >= cavFloor && cavalry < cavFloor) return null;
  if (cavalry > archers) return null;
  if (infantry > archers && infantry > cavalry) return null;
  const comp = { infantry, cavalry, archers, total, ratio: archers / total, infRatio: infantry / total, cavRatio: cavalry / total, mode: advancedJoinerReady ? 'advanced' : 'standard' };
  if (!canPay(comp, joiners, available)) return null;
  return comp;
}
function candidateMetrics(candidate, input) {
  const capUse = input.cap ? candidate.size / input.cap : 0;
  const archerRatio = candidate.comp.ratio;
  const infDiscipline = 1 - clamp((candidate.comp.infRatio - INFANTRY_SOFT_CAP) / 0.20, 0, 1);
  const leaderQuality = (input.leaderSize > 0 && candidate.leader) ? qualityLeader(candidate.leader) : 1;
  const totalPossibleOutput = input.maxMarches * input.cap;
  const totalOutputScore = totalPossibleOutput ? candidate.totalOutput / totalPossibleOutput : 0;
  const joinerCountScore = input.maxMarches ? candidate.joiners / input.maxMarches : 0;

  return {
    capUse: clamp(capUse, 0, 1),
    archerRatio: clamp(archerRatio / JOINER_ARCHER_ELITE_CEILING, 0, 1),
    rawArcherRatio: archerRatio,
    infDiscipline: clamp(infDiscipline, 0, 1),
    leaderQuality: clamp(leaderQuality, 0, 1),
    totalOutputScore: clamp(totalOutputScore, 0, 1),
    joinerCountScore: clamp(joinerCountScore, 0, 1),
  };
}

function qualityLeader(leader) {
  if (!leader || !leader.requestedSize) return 1;
  const fill = clamp(leader.fillRatio, 0, 1);
  const ratio = clamp(leader.ratio / (leader.targetArcherRatio || LEADER_ARCHER_IDEAL), 0, 1);
  const cavalrySafe = leader.cavalry <= leader.archers ? 1 : 0;
  const usefulArcher = clamp(leader.ratio / LEADER_REFERENCE_MIN_ARCHER, 0, 1);
  // AFE v2.4.3: Leader quality favors usable/full formations first, then Archer strength.
  // This prevents tiny perfect-ratio Leaders from beating fuller practical Leaders.
  return fill * 0.46 + ratio * 0.28 + usefulArcher * 0.18 + cavalrySafe * 0.08;
}

function scoreCandidate(candidate, input) {
  const weights = STRATEGY_WEIGHTS[input.strategy] || STRATEGY_WEIGHTS.joiners;
  const m = candidateMetrics(candidate, input);
  let score =
    m.totalOutputScore * weights.totalOutput +
    m.archerRatio * weights.archerRatio +
    m.infDiscipline * weights.infantryDiscipline +
    m.capUse * weights.capUse +
    m.leaderQuality * weights.leaderQuality +
    m.joinerCountScore * weights.joinerCount;

  // v2.3.3: Advanced Leader candidates should not shrink joiners just to
  // preserve an 80%+ joiner Archer ratio. Once joiners remain viable at 70%+,
  // reward the advanced Leader path and let total output/cap usage compete.
  // This keeps joiners closer to the Alliance Rally Cap when Cavalry can fill.
  if (input.includeLeader && candidate.leader && candidate.leader.mode === 'advanced' && candidate.comp.ratio >= JOINER_SHARED_ARCHER_THRESHOLD && candidate.size / input.cap >= 0.95) {
    score += input.strategy === 'leader' ? 8 : 5;
  }

  // v2.3.12: Archer % is a scoring checkpoint, not a hard stop.
  // A fuller march with safe Cavalry backfill should be allowed to beat a cleaner
  // 70% Archer march when the total Bear Hunt contribution is stronger.
  if (candidate.comp.ratio < ARCHER_OPTIMAL) score -= input.strategy === 'leader' ? 24 : 18;
  else if (candidate.comp.ratio < 0.60) score -= input.strategy === 'leader' ? 12 : 8;
  else if (candidate.comp.ratio < 0.65) score -= input.strategy === 'leader' ? 5 : 4;
  else if (candidate.comp.ratio < ARCHER_IDEAL) score -= input.strategy === 'leader' ? 1.5 : 1;

  // Penalize candidates that leave useful Alliance Rally Cap space unused.
  // This is intentionally separate from Archer ratio so a clean 70% setup does not
  // receive an inflated score by leaving safe Cavalry fill unused.
  const capUseForPenalty = input.cap ? candidate.size / input.cap : 1;
  if (capUseForPenalty < 0.99) {
    score -= (0.99 - capUseForPenalty) * 70;
  }

  // If a Rally Leader Formation is being displayed, prevent the winner from
  // treating it as garbage leftovers when a slightly smaller joiner setup
  // would support a meaningful Leader reference.
  if (candidate.leader && input.leaderSize > 0 && candidate.leader.total > 0) {
    if (candidate.leader.ratio < 0.20) score -= 18;
    else if (candidate.leader.ratio < LEADER_REFERENCE_MIN_ARCHER) score -= 8;
    if (candidate.leader.fillRatio < 0.50) score -= 5;
    if (input.strategy === 'leader') {
      const lq = qualityLeader(candidate.leader);
      // v2.4.3: Leader Priority favors a meaningful, fuller Leader Formation.
      // Ratio matters, but it should not trap the engine into a tiny 10/10/80 march.
      score += lq * 28;
      score += clamp(candidate.leader.fillRatio, 0, 1) * 18;
      score += clamp(candidate.leader.total / Math.max(1, input.leaderSize), 0, 1) * 18;
      if (candidate.path === 'leader-first') score += 10;
      if (candidate.leader.fillRatio >= 0.70) score += 8;
      if (candidate.leader.fillRatio >= 0.85) score += 6;
      if (candidate.leader.ratio >= LEADER_REFERENCE_MIN_ARCHER) score += 3;
      if (candidate.leader.fillRatio < LEADER_ADVANCED_MIN_FILL) score -= 34;
      if (candidate.leader.ratio < LEADER_REFERENCE_MIN_ARCHER) score -= 20;
    }

    // v2.3.9: In Joiner Priority, do not let 1/10/90-style advanced joiners
    // consume Archers so aggressively that the Rally Leader reference becomes
    // a Cavalry/Infantry dump. Advanced joiners are allowed only when the
    // Leader reference remains meaningful.
    if (input.strategy === 'joiners' && candidate.comp.mode === 'advanced') {
      if (candidate.leader.ratio < LEADER_REFERENCE_MIN_ARCHER) score -= 24;
      if (candidate.leader.fillRatio < LEADER_REFERENCE_MIN_FILL) score -= 10;
    }
  }

  return Math.round(score * 100) / 100;
}

function generateCandidates(input, forceJoiners = null) {
  // v2.4.0 Refactor: candidate construction is unified.
  // The engine now generates both joiner-first and leader-first candidate paths
  // whenever a Rally Leader Target Size is provided. The Rally Leader toggle no
  // longer changes how formations are built; it only changes how candidates are
  // scored through STRATEGY_WEIGHTS.
  const candidates = [];
  const min = forceJoiners || MIN_MARCHES;
  const max = forceJoiners || input.maxMarches;
  const requestedLeader = floorStep(input.leaderSize || 0);
  const leaderFractions = requestedLeader > 0
    ? [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5]
    : [];
  const leaderTargets = requestedLeader > 0
    ? [...new Set(leaderFractions.map(f => floorStep(requestedLeader * f)).filter(v => v > 0))]
    : [];
  if (requestedLeader > DEFAULT_FLOOR) leaderTargets.push(DEFAULT_FLOOR);

  const leaderOptions = leaderTargets.flatMap(leaderTarget => [
    ...LEADER_FLEX_TARGETS.map(archerTarget => buildLeaderMarch(input.leaderSize, input.troops, { advanced: false, maxLeaderSize: leaderTarget, archerTarget })),
    buildLeaderMarch(input.leaderSize, input.troops, { advanced: true, maxLeaderSize: leaderTarget }),
  ].filter(Boolean));

  function pushCandidate(candidate, keySet) {
    if (!candidate || !candidate.comp || candidate.comp.total <= 0) return;
    const leaderKey = candidate.leader ? `${candidate.leader.mode}-${candidate.leader.total}-${candidate.leader.infantry}-${candidate.leader.cavalry}-${candidate.leader.archers}` : 'noLeader';
    const key = `${candidate.path}-${candidate.joiners}-${candidate.size}-${candidate.comp.mode}-${candidate.comp.infantry}-${candidate.comp.cavalry}-${candidate.comp.archers}-${leaderKey}`;
    if (keySet.has(key)) return;
    keySet.add(key);
    candidate.score = scoreCandidate(candidate, input);
    candidates.push(candidate);
  }

  for (let joiners = min; joiners <= max; joiners++) {
    for (let size = floorStep(input.cap); size >= STEP; size -= MARCH_SIZE_STEP) {
      const seen = new Set();

      // Path A: Joiner-first. Build joiners from full troop pool, then build a
      // practical Rally Leader reference from remaining troops.
      const joinerOptions = [
        ...JOINER_FLEX_TARGETS.map(target => buildJoinerComp(size, joiners, input.troops, { allowAdvanced: false, archerTarget: target })),
        buildJoinerComp(size, joiners, input.troops, { allowAdvanced: true, archerTarget: JOINER_ARCHER_ELITE_CEILING }),
      ].filter(Boolean);

      const seenJoinerComps = new Set();
      for (const comp of joinerOptions) {
        const compKey = `${comp.infantry}-${comp.cavalry}-${comp.archers}`;
        if (seenJoinerComps.has(compKey)) continue;
        seenJoinerComps.add(compKey);

        const remaining = subtractTroops(input.troops, comp, joiners);
        const leader = requestedLeader > 0
          ? buildBestLeaderMarch(input.leaderSize, remaining, comp.ratio, size / input.cap)
          : null;

        // Advanced joiners may compete, but not if they completely destroy the
        // Leader reference. This preserves the v2.3 lesson without making Leader
        // construction branch-specific.
        if (comp.mode === 'advanced' && leader && leader.total > 0) {
          if (leader.ratio < 0.20 && leader.fillRatio < 0.95) continue;
        }

        pushCandidate({
          path: 'joiner-first',
          joiners,
          size,
          comp,
          leader,
          totalOutput: comp.total * joiners,
          belowFloor: size < DEFAULT_FLOOR,
        }, seen);
      }

      // Path B: Leader-first. Build a Leader Formation first using the same
      // Leader builder/backfill logic, then build joiners from what remains.
      // The toggle does not enable/disable this path; it only makes these
      // candidates score higher when Rally Leader Priority is ON.
      // v2.4.3: When showing Maximum Marches with Joiner Priority, do not let
      // the comparison steal from forced joiners just to make a stronger Leader reference.
      if (requestedLeader > 0 && !(forceJoiners !== null && input.strategy === 'joiners')) {
        {
          for (const leader of leaderOptions) {
            if (!leader || leader.total <= 0) continue;
            const availableForJoiners = subtractTroops(input.troops, leader, 1);

            const joinerTargets = leader.mode === 'advanced'
              ? [JOINER_SHARED_ARCHER_THRESHOLD]
              : JOINER_FLEX_TARGETS;

            const seenLeaderFirstComps = new Set();
            for (const target of joinerTargets) {
              const comp = buildJoinerComp(size, joiners, availableForJoiners, {
                allowAdvanced: leader.mode === 'advanced',
                archerTarget: target,
              });
              if (!comp) continue;
              const compKey = `${comp.infantry}-${comp.cavalry}-${comp.archers}`;
              if (seenLeaderFirstComps.has(compKey)) continue;
              seenLeaderFirstComps.add(compKey);

              // Advanced Leader should inherit surplus from mature/near-cap joiners,
              // not outrun them. Standard Leader candidates remain available.
              if (leader.mode === 'advanced') {
                if (comp.ratio < JOINER_SHARED_ARCHER_THRESHOLD) continue;
                if ((size / input.cap) < 0.95) continue;
                if (leader.fillRatio < LEADER_ADVANCED_MIN_FILL) continue;
              }

              pushCandidate({
                path: 'leader-first',
                joiners,
                size,
                comp,
                leader,
                totalOutput: comp.total * joiners,
                belowFloor: size < DEFAULT_FLOOR,
              }, seen);
            }
          }
        }
      }
    }
  }
  return candidates;
}

function bestCandidate(candidates, input) {
  if (!candidates.length) return null;

  // V2.0.2: Do not discard lower-ratio candidates too early.
  // Cavalry filler may intentionally lower Archer % while increasing total useful output.
  // Bad compositions are rejected in buildJoinerComp; scoring decides among valid options.
  const aboveFloor = candidates.filter(c => !c.belowFloor);
  const pool = aboveFloor.length ? aboveFloor : candidates;

  const scoreWinner = pool.reduce((best, cur) => {
    // If every candidate is below floor, choose the setup closest to the floor first.
    // This prevents 6 tiny marches from beating fewer, more usable marches.
    if (!aboveFloor.length && cur.size !== best.size) return cur.size > best.size ? cur : best;
    if (cur.score !== best.score) return cur.score > best.score ? cur : best;
    if (input.strategy === 'leader' && cur.leader && best.leader) {
      const curL = qualityLeader(cur.leader);
      const bestL = qualityLeader(best.leader);
      if (Math.abs(curL - bestL) > 0.02) return curL > bestL ? cur : best;
      if (Math.abs(curL - bestL) <= 0.02 && cur.leader.total !== best.leader.total) return cur.leader.total > best.leader.total ? cur : best;
    }
    if (cur.totalOutput !== best.totalOutput) return cur.totalOutput > best.totalOutput ? cur : best;
    if (cur.comp.ratio !== best.comp.ratio) return cur.comp.ratio > best.comp.ratio ? cur : best;
    return cur.size > best.size ? cur : best;
  }, pool[0]);

  // v2.3.12: Filled-variant safety pass.
  // If the score winner is an underfilled 70-ish Archer candidate, allow a fuller
  // same-joiner candidate to beat it when the Archer drop is modest and the Leader
  // reference is not meaningfully worse. This prevents APX Recommended from clinging
  // to a clean ratio while the Maximum Marches path correctly fills toward cap.
  const winnerLeaderQuality = qualityLeader(scoreWinner.leader);
  const filledVariant = pool
    .filter(c =>
      c.joiners === scoreWinner.joiners &&
      c.size > scoreWinner.size &&
      c.comp.ratio >= Math.max(0.58, scoreWinner.comp.ratio - 0.08) &&
      qualityLeader(c.leader) >= winnerLeaderQuality - 0.08 &&
      (!scoreWinner.leader || !c.leader || c.leader.ratio >= Math.max(0.20, scoreWinner.leader.ratio - 0.12)) &&
      c.score >= scoreWinner.score - 6
    )
    .sort((a, b) => {
      if (b.size !== a.size) return b.size - a.size;
      if (b.score !== a.score) return b.score - a.score;
      return b.comp.ratio - a.comp.ratio;
    })[0];

  return filledVariant || scoreWinner;
}

function cloneCandidate(candidate, extra = {}) {
  if (!candidate) return null;
  return {
    ...candidate,
    comp: candidate.comp ? { ...candidate.comp } : null,
    leader: candidate.leader ? { ...candidate.leader } : null,
    ...extra,
  };
}

function analyze(input, sharedCandidates = null) {
  const allCandidates = sharedCandidates || generateCandidates(input);
  if (sharedCandidates) for (const c of allCandidates) c.score = scoreCandidate(c, input);
  const recommended = bestCandidate(allCandidates, input);
  const maxMarchCandidates = allCandidates.filter(c => c.joiners === input.maxMarches && (input.strategy !== 'joiners' || c.path === 'joiner-first'));
  let maxMarchSetup = bestCandidate(maxMarchCandidates, input);

  // v2.4.7: If the APX Recommendation already uses the selected Maximum Marches,
  // the Maximum Marches comparison must be the same package. Do not rebuild a
  // separate Leader/Joiner split that can conflict with the recommendation.
  if (recommended && recommended.joiners === input.maxMarches) {
    maxMarchSetup = cloneCandidate(recommended, { sameAsRecommendation: true });
  }

  const top = [];
  let bestByRatio = null, rejectedCount = 0;
  for (const c of allCandidates) {
    if (c.belowFloor) rejectedCount++;
    if (recommended && c.comp.ratio <= JOINER_ARCHER_COACH_CEILING && c.comp.ratio > recommended.comp.ratio + 0.03 && (!bestByRatio || c.comp.ratio > bestByRatio.comp.ratio)) bestByRatio = c;
    if (top.length < 12 || c.score > top[11].score) {
      top.push(c); top.sort((a,b) => b.score-a.score); if (top.length > 12) top.pop();
    }
  }
  return { recommended: cloneCandidate(recommended), maxMarchSetup: cloneCandidate(maxMarchSetup), allCandidates: top.map(c => cloneCandidate(c)), bestByRatio: cloneCandidate(bestByRatio), candidateCount: allCandidates.length, rejectedCount };
}


self.onmessage = ({data: input}) => { try { const start = performance.now(); const alternate = {...input, includeLeader: !input.includeLeader, strategy: input.includeLeader ? 'joiners' : 'leader'}; const shared = generateCandidates(input); const entries = [input, alternate].map(i => [JSON.stringify(i), analyze(i, shared)]); self.postMessage({entries, elapsed: performance.now()-start}); } catch(error) { self.postMessage({error: String(error)}); } };
