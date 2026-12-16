/* APX Tools Bear Hunt Optimizer v2.5.0 RC1 Source
   Created by Valdrak. Production build is app.min.js. */

const VERSION = '2.5.0 RC1';
const ENGINE_VERSION = '2.5.0';
const BUILD_DATE = '2026-12-16';
const ENGINE_NAME = 'Adaptive Formation Engine';
const ENGINE_MODEL = 'Unified Candidate Pool + Flexible Leader Targets';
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


function floorStep(n, step = STEP) {
  return Math.max(0, Math.floor(n / step) * step);
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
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

function buildBestLeaderMarch(leaderSize, available, joinerRatio = 0, joinerCapUse = 0, targets) {
  // v2.3.10: Rally Leader reference uses the target size as an ideal, not a hard display size.
  // When joiners are optimized first, test smaller practical Leader targets so the reference
  // does not become a full-size Cavalry/Infantry dump just because the entered target was larger.
  const requestedLeader = floorStep(leaderSize);

  const joinersAreProtected = joinerRatio >= ARCHER_IDEAL;
  const joinersAreMature = joinerRatio >= JOINER_SHARED_ARCHER_THRESHOLD;
  const joinersAreNearCap = joinerCapUse >= 0.95;

  let best = null;
  let bestScore = -Infinity;

  const allowAdvanced = joinersAreProtected && joinersAreMature && joinersAreNearCap;
  for (const target of targets) {
    // Fill and size are bounded by target/requested. Even a perfect ratio
    // earns at most 15 + 5, plus 3 if advanced is allowed. First tie wins.
    const fill = target / requestedLeader;
    const upper = fill * 45 + fill * 40 + 15 + 5 + (allowAdvanced ? 3 : 0);
    if (bestScore >= upper) continue;
    for (let i = 0; i < LEADER_FLEX_TARGETS.length + Number(allowAdvanced); i++) {
      const leader = buildLeaderMarch(leaderSize, available, {
        advanced: i === LEADER_FLEX_TARGETS.length,
        maxLeaderSize: target,
        archerTarget: LEADER_FLEX_TARGETS[i],
      });
      if (!leader || leader.total <= 0) continue;

      // Advanced Leader only inherits true surplus after joiners are mature and near cap.
      if (leader.mode === 'advanced') {
        const advancedIsUsable = leader.fillRatio >= LEADER_ADVANCED_MIN_FILL && leader.ratio >= LEADER_ARCHER_IDEAL;
        if (!advancedIsUsable) continue;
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

      // Standard score cannot exceed 105. An advanced bonus is possible
      // only for mature, near-cap joiners. Strict comparisons keep first ties.
      if (score === 105 && !allowAdvanced) return leader;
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
  // Both other troop types must be <= archers in a valid formation.
  if (3 * maxArch < size) return null;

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

function scoreCandidate(candidate, input, m) {
  const weights = STRATEGY_WEIGHTS[input.strategy] || STRATEGY_WEIGHTS.joiners;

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

function prepareLeaders(input) {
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

  // Identical mode and troop counts imply identical remaining inventory and
  // target list. Keep the first metadata, just like the original per-size Set.
  const seen = new Set();
  const leaders = [];
  for (const leader of leaderOptions) {
    const key = [leader.mode, leader.infantry, leader.cavalry, leader.archers].join('/');
    if (!leader.total || seen.has(key)) continue;
    seen.add(key);
    leaders.push({leader, available: subtractTroops(input.troops, leader)});
  }
  return {leaders, leaderTargets};
}

function batch(input, {leaders, leaderTargets}, joiners, size, joinersOnly) {
  const candidates = [];
  if (3 * Math.floor(input.troops.archers / joiners) < size || input.troops.infantry < joiners) return candidates;
  function add(path, comp, leader) {
    candidates.push({path, joiners, size, comp, leader, totalOutput: comp.total * joiners,
      belowFloor: size < DEFAULT_FLOOR, score: 0});
  }
  // Path A: Joiner-first. Build joiners from full troop pool, then build a
  // practical Rally Leader reference from remaining troops.
  const joinerOptions = [
    ...JOINER_FLEX_TARGETS.map(target => buildJoinerComp(size, joiners, input.troops, { allowAdvanced: false, archerTarget: target })),
    buildJoinerComp(size, joiners, input.troops, { allowAdvanced: true, archerTarget: JOINER_ARCHER_ELITE_CEILING }),
  ];

  const seenJoinerComps = new Set();
  for (const comp of joinerOptions) {
    if (!comp) continue;
    const compKey = `${comp.infantry}-${comp.cavalry}-${comp.archers}`;
    if (seenJoinerComps.has(compKey)) continue;
    seenJoinerComps.add(compKey);

    const remaining = subtractTroops(input.troops, comp, joiners);
    const leader = input.leaderSize > 0
      ? buildBestLeaderMarch(input.leaderSize, remaining, comp.ratio, size / input.cap, leaderTargets)
      : null;

    // Advanced joiners may compete, but not if they completely destroy the
    // Leader reference. This preserves the v2.3 lesson without making Leader
    // construction branch-specific.
    if (comp.mode === 'advanced' && leader && leader.total > 0) {
      if (leader.ratio < 0.20 && leader.fillRatio < 0.95) continue;
    }

    add('joiner-first', comp, leader);
  }

  if (!joinersOnly) for (const {leader, available} of leaders) {
    const maxArch = Math.floor(available.archers / joiners);
    if (3 * maxArch < size) continue;
    const advanced = leader.mode === 'advanced';
    if (advanced && (size / input.cap < 0.95 || leader.fillRatio < LEADER_ADVANCED_MIN_FILL)) continue;
    // Standard targets descend. Once capped by inventory, smaller ceilings
    // can only repeat the same archer count or decrease it. With the same
    // first Archer allocation the deterministic backfill is identical.
    let lastArchers = -1;
    // A ceiling >= inventory cannot affect any allocation. Evaluate only
    // the first such ceiling, even if the resulting composition is invalid.
    let inventoryBound = false;
    for (let i = 0; i < (advanced ? 1 : JOINER_FLEX_TARGETS.length); i++) {
      const target = advanced ? JOINER_SHARED_ARCHER_THRESHOLD : JOINER_FLEX_TARGETS[i];
      if (size * target >= maxArch) {
        if (inventoryBound) continue;
        inventoryBound = true;
      }
      // Standard allocation only adds troops. If the final counts still
      // fit, every earlier min() allocation also fits and is unchanged.
      // Advanced readiness depends on inventory, so always rebuild it.
      const full = joinerOptions[i];
      const comp = !advanced && full && canPay(full, joiners, available)
        ? full : buildJoinerComp(size, joiners, available, {allowAdvanced: advanced, archerTarget: target});
      if (!comp || comp.archers === lastArchers) continue;
      lastArchers = comp.archers;
      if (advanced && comp.ratio < JOINER_SHARED_ARCHER_THRESHOLD) continue;
      add('leader-first', comp, leader);
    }
  }
  return candidates;
}

function choose(best, cur, input) {
  if (!best) return cur;
  if (cur.belowFloor !== best.belowFloor) return best.belowFloor ? cur : best;
  if (cur.belowFloor && cur.size !== best.size) return cur.size > best.size ? cur : best;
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
}

// The reference has a second, winner-dependent safety pass. Replay only
// strictly larger sizes for this joiner count. The first qualifying size
// dominates every smaller size, even when the entire pool is below floor.
function filled(input, prepared, winner, forced, stats) {
  if (!winner) return null;
  const minQuality = qualityLeader(winner.leader) - 0.08;
  for (let size = floorStep(input.cap); size > winner.size; size -= MARCH_SIZE_STEP) {
    const start = performance.now();
    const candidates = batch(input, prepared, winner.joiners, size, forced && input.strategy === 'joiners');
    const ready = performance.now();
    stats.generationMs += ready - start;
    let best = null;
    for (const c of candidates) {
      if (c.comp.ratio < Math.max(0.58, winner.comp.ratio - 0.08) ||
          qualityLeader(c.leader) < minQuality ||
          (winner.leader && c.leader && c.leader.ratio < Math.max(0.20, winner.leader.ratio - 0.12))) continue;
      c.score = scoreCandidate(c, input, candidateMetrics(c, input));
      if (c.score < winner.score - 6) continue;
      if (!best || c.score > best.score || (c.score === best.score && c.comp.ratio > best.comp.ratio)) best = c;
    }
    stats.scoringMs += performance.now() - ready;
    if (best) return best;
  }
  return winner;
}

function optimize(input) {
  const start = performance.now();
  const prepared = prepareLeaders(input);
  const alternate = {...input, includeLeader: !input.includeLeader, strategy: input.includeLeader ? 'joiners' : 'leader'};
  const modes = [input, alternate].map(config => ({config, top: [], winner: null, max: null, ratio: null}));
  const stats = {generationMs: performance.now() - start, scoringMs: 0};
  let candidateCount = 0, rejectedCount = 0;
  for (let n = MIN_MARCHES; n <= input.maxMarches; n++) {
    for (let size = floorStep(input.cap); size >= STEP; size -= MARCH_SIZE_STEP) {
      const begin = performance.now();
      const candidates = batch(input, prepared, n, size, false);
      const ready = performance.now();
      stats.generationMs += ready - begin;
      candidateCount += candidates.length;
      if (size < DEFAULT_FLOOR) rejectedCount += candidates.length;
      for (const c of candidates) {
        const metrics = candidateMetrics(c, input);
        for (const mode of modes) {
          const {config, top} = mode;
          c.score = scoreCandidate(c, config, metrics);
          const win = choose(mode.winner, c, config) === c;
          const max = n === input.maxMarches && (config.includeLeader || c.path === 'joiner-first') &&
            choose(mode.max, c, config) === c;
          const ratio = c.comp.ratio <= JOINER_ARCHER_COACH_CEILING && (!mode.ratio || c.comp.ratio > mode.ratio.comp.ratio);
          const ranked = top.length < 12 || c.score > top[11].score;
          if (!(win || max || ratio || ranked)) continue;
          // Snapshot before the other priority overwrites the scratch score.
          const saved = {...c};
          if (win) mode.winner = saved;
          if (max) mode.max = saved;
          if (ratio) mode.ratio = saved;
          if (ranked) {
            top.push(saved);
            top.sort((a,b) => b.score - a.score);
            if (top.length > 12) top.pop();
          }
        }
      }
      stats.scoringMs += performance.now() - ready;
    }
  }
  const entries = modes.map(({config, winner, max, top, ratio}) => {
    const recommended = filled(config, prepared, winner, false, stats);
    const maxMarchSetup = recommended?.joiners === input.maxMarches
      ? {...recommended, sameAsRecommendation: true} : filled(config, prepared, max, true, stats);
    const bestByRatio = recommended && ratio && ratio.comp.ratio > recommended.comp.ratio + 0.03 ? ratio : null;
    return [JSON.stringify(config), {recommended, maxMarchSetup, allCandidates: top, bestByRatio, candidateCount, rejectedCount}];
  });
  return {entries, stats, elapsed: performance.now() - start, engine: ENGINE_VERSION};
}

self.onmessage = ({data}) => {
  try { self.postMessage(optimize(data)); }
  catch (error) { self.postMessage({error: String(error)}); }
};
