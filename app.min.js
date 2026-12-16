/* APX Tools Bear Hunt Optimizer v2.5.0 RC1 Source
   Created by Valdrak. Production build is app.min.js. */

const VERSION = '2.5.0 RC1';
const ENGINE_VERSION = '2.5.0';
const BUILD_DATE = '2026-12-16';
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
let DEVELOPER_MODE = new URLSearchParams(window.location.search).get('dev') === '1';
try { DEVELOPER_MODE ||= localStorage.getItem('apxDeveloperMode') === 'true'; }
catch { /* Storage may be unavailable in private browsing. */ }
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

const els = {
  infantry: document.getElementById('infantry'),
  cavalry: document.getElementById('cavalry'),
  archers: document.getElementById('archers'),
  maxMarches: document.getElementById('maxMarches'),
  allianceCap: document.getElementById('allianceCap'),
  includeLeader: document.getElementById('includeLeader'),
  leaderSettings: document.getElementById('leaderSettings'),
  leaderSize: document.getElementById('leaderSize'),
  qualityStars: document.getElementById('qualityStars'),
  qualityLabel: document.getElementById('qualityLabel'),
  gradeBadge: document.getElementById('gradeBadge'),
  recJoiners: document.getElementById('recJoiners'),
  recSize: document.getElementById('recSize'),
  recOutput: document.getElementById('recOutput'),
  recRatio: document.getElementById('recRatio'),
  recSummary: document.getElementById('recSummary'),
  goButton: document.getElementById('goButton'),
  resetButton: document.getElementById('resetButton'),
  copyButton: document.getElementById('copyButton'),
  copyStatus: document.getElementById('copyStatus'),
  details: document.getElementById('details'),
  joinArchers: document.getElementById('joinArchers'),
  joinCavalry: document.getElementById('joinCavalry'),
  joinInfantry: document.getElementById('joinInfantry'),
  joinSize: document.getElementById('joinSize'),
  joinTotal: document.getElementById('joinTotal'),
  leaderBreakdownCard: document.getElementById('leaderBreakdownCard'),
  leaderArchers: document.getElementById('leaderArchers'),
  leaderArchersPct: document.getElementById('leaderArchersPct'),
  leaderCavalry: document.getElementById('leaderCavalry'),
  leaderCavalryPct: document.getElementById('leaderCavalryPct'),
  leaderInfantry: document.getElementById('leaderInfantry'),
  leaderInfantryPct: document.getElementById('leaderInfantryPct'),
  leaderTotal: document.getElementById('leaderTotal'),
  leaderStatus: document.getElementById('leaderStatus'),
  maxJoiners: document.getElementById('maxJoiners'),
  maxSize: document.getElementById('maxSize'),
  maxOutput: document.getElementById('maxOutput'),
  maxRatio: document.getElementById('maxRatio'),
  maxArchers: document.getElementById('maxArchers'),
  maxCavalry: document.getElementById('maxCavalry'),
  maxInfantry: document.getElementById('maxInfantry'),
  maxStatus: document.getElementById('maxStatus'),
  maxLeaderBreakdownCard: document.getElementById('maxLeaderBreakdownCard'),
  maxLeaderArchers: document.getElementById('maxLeaderArchers'),
  maxLeaderArchersPct: document.getElementById('maxLeaderArchersPct'),
  maxLeaderCavalry: document.getElementById('maxLeaderCavalry'),
  maxLeaderCavalryPct: document.getElementById('maxLeaderCavalryPct'),
  maxLeaderInfantry: document.getElementById('maxLeaderInfantry'),
  maxLeaderInfantryPct: document.getElementById('maxLeaderInfantryPct'),
  maxLeaderTotal: document.getElementById('maxLeaderTotal'),
  maxLeaderStatus: document.getElementById('maxLeaderStatus'),
  report: document.getElementById('report'),
  coach: document.getElementById('coach'),
  insights: document.getElementById('insights'),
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

function gradeFromScore(score) {
  if (score >= 96) return { grade: 'S+', label: 'Excellent', stars: '★★★★★' };
  if (score >= 91) return { grade: 'S', label: 'Excellent', stars: '★★★★☆' };
  if (score >= 83) return { grade: 'A', label: 'Very Good', stars: '★★★★☆' };
  if (score >= 73) return { grade: 'B', label: 'Good', stars: '★★★☆☆' };
  if (score >= 62) return { grade: 'C', label: 'Fair', stars: '★★☆☆☆' };
  return { grade: 'D', label: 'Limited', stars: '★☆☆☆☆' };
}



function formationQualityGrade(candidate, input) {
  if (!candidate) return { grade: 'D', label: 'Limited', stars: '★☆☆☆☆', score: 0 };
  const ratio = candidate.comp.ratio || 0;
  const capUse = input && input.cap ? candidate.size / input.cap : 0;

  // v2.4.7 RC1: Visible quality is now a JOINER FORMATION grade.
  // The hidden optimizer score can still consider Leader quality, but the badge shown to players
  // should not downgrade elite/full-cap joiners because the Leader reference is weaker.
  let quality = 0;
  if (ratio >= 0.90) quality += 60;
  else if (ratio >= 0.80) quality += 50;
  else if (ratio >= 0.70) quality += 40;
  else if (ratio >= 0.60) quality += 30;
  else if (ratio >= 0.50) quality += 20;
  else quality += 8;

  if (capUse >= 0.98) quality += 25;
  else if (capUse >= 0.90) quality += 20;
  else if (capUse >= 0.80) quality += 14;
  else if (capUse >= 0.70) quality += 8;
  else quality += 3;

  if (candidate.comp.cavalry <= candidate.comp.archers) quality += 8;
  if (candidate.comp.infantry <= (INFANTRY_SOFT_CAP + 0.03)) quality += 7;
  else if (candidate.comp.infantry <= 0.20) quality += 3;

  quality = Math.min(100, Math.round(quality));
  if (quality >= 93) return { grade: 'S', label: 'Excellent', stars: '★★★★★', score: quality };
  if (quality >= 82) return { grade: 'A', label: 'Very Good', stars: '★★★★☆', score: quality };
  if (quality >= 70) return { grade: 'B', label: 'Good', stars: '★★★☆☆', score: quality };
  if (quality >= 58) return { grade: 'C', label: 'Fair', stars: '★★☆☆☆', score: quality };
  return { grade: 'D', label: 'Limited', stars: '★☆☆☆☆', score: quality };
}

function strategyLabel(value) {
  if (value === 'leader') return 'Prioritize Rally Leader Formation';
  return 'Prioritize Joiners';
}

function ratingText(ratio) {
  if (ratio >= ARCHER_EXCELLENT) return 'Recommended';
  if (ratio >= ARCHER_OPTIMAL) return 'Recommended';
  return 'Playable, but Not Optimal';
}

function statusRatingText(ratio) {
  if (ratio >= ARCHER_EXCELLENT) return 'Recommended';
  if (ratio >= ARCHER_OPTIMAL) return 'Recommended';
  return 'Playable, but Not Optimal';
}

function buildReport(result, input) {
  if (!result) return [{ type: 'bad', text: 'No supported setup found with the current inputs.' }];
  const report = [];
  if (result.comp.ratio >= 0.85) report.push({ type: 'good', text: '🏹 Elite Archer-heavy Formation for high-end Bear Hunt damage.' });
  else if (result.comp.ratio >= ARCHER_EXCELLENT) report.push({ type: 'good', text: '🏹 Excellent Archer ratio for strong Bear Hunt damage.' });
  else if (result.comp.ratio >= ARCHER_OPTIMAL) report.push({ type: 'good', text: '🏹 Archer ratio is in the optimal range.' });
  else report.push({ type: 'warn', text: '🏹 Archer ratio is below optimal. Participate anyway, but train more Archers.' });

  if (result.comp.infRatio <= INFANTRY_SOFT_CAP + 0.01) report.push({ type: 'good', text: '🛡️ Infantry stayed near the 10% soft cap.' });
  else report.push({ type: 'warn', text: '🛡️ Infantry exceeded the 10% soft cap because it was needed to build a usable Formation.' });

  if (result.comp.cavRatio >= CAVALRY_FLOOR - 0.01) report.push({ type: 'good', text: '🐎 Cavalry maintained the 10% Formation floor.' });
  else report.push({ type: 'warn', text: '🐎 Cavalry fell below 10% because available Cavalry was limited.' });

  const capUse = result.size / input.cap;
  if (capUse >= 0.95) report.push({ type: 'good', text: '⚔️ Joiner Formation is close to the Alliance Rally Cap Limit.' });
  else if (capUse >= 0.70) report.push({ type: 'warn', text: '⚔️ Joiner Formation is below the Alliance Rally Cap Limit but still usable.' });
  else report.push({ type: 'warn', text: '⚔️ Joiner Formation is significantly below the Alliance Rally Cap Limit.' });

  if (result.comp.ratio < ARCHER_IDEAL && capUse >= 0.95 && result.comp.cavRatio >= CAVALRY_FLOOR) {
    report.push({ type: 'good', text: '🐎 Cavalry backfilled open space to improve total march output, even though it lowered Archer percentage.' });
  }

  if (result.leader) {
    if (result.leader.mode === 'advanced') report.push({ type: 'good', text: '👑 Advanced Rally Leader milestone detected automatically.' });
    else if (result.leader.fillRatio >= 0.95) report.push({ type: 'good', text: '👑 Rally Leader Formation is strongly supported.' });
    else report.push({ type: 'warn', text: '👑 Rally Leader Formation is shown from remaining troops after joiner optimization.' });
  }
  return report;
}

function buildCoach(result, input) {
  if (!result) return 'Train more troops across all three types, with extra focus on Archers.';
  const eliteArchPer = floorStep(result.size * JOINER_ARCHER_COACH_CEILING);
  const archGap = Math.max(0, eliteArchPer - result.comp.archers) * result.joiners;
  if (result.comp.ratio < ARCHER_IDEAL && archGap > 0) return `Focus speedups on Archers. About ${fmt(archGap)} more Archers would move this setup closer to the 70%+ viable joiner target.`;
  if (result.comp.ratio >= ARCHER_IDEAL && result.comp.ratio < JOINER_ARCHER_COACH_CEILING && archGap > 0) return `Strong Formation. Additional Archers can improve future recommendations, but APX Coach will not chase beyond the 90% joiner milestone.`;
  if (result.comp.ratio >= JOINER_ARCHER_COACH_CEILING) return 'Elite Archer-heavy Formation. Do not reduce marches just to chase 100% Archers; this setup is already beyond the practical joiner target.';
  if (result.comp.infRatio > INFANTRY_SOFT_CAP + 0.03) return 'Your setup needed extra Infantry. Future training should emphasize Archers and Cavalry for better Bear Hunt efficiency.';
  if (input.includeLeader && input.strategy === 'leader' && result.joiners < input.maxMarches) return 'Rally Leader Priority reduced joiner count to strengthen your Rally Leader Formation while keeping joiners viable.';
  if (result.leader && result.leader.mode === 'advanced') return 'Advanced Rally Leader milestone achieved while preserving 70%+ Archer joiners. Maintain Archer growth to keep this setup viable.';
  if (result.size < input.cap) return 'Your troop composition is solid, but unused Rally Cap space remains. More Archers and Cavalry will improve future recommendations.';
  if (result.comp.ratio < ARCHER_IDEAL) return 'Cavalry was used to fill march space for stronger overall output. Continue training Archers to raise future Archer percentage without shrinking march size.';
  return 'Excellent setup. Keep all troop queues running while maintaining Archer-heavy march composition.';
}

function buildInsights(result, maxSetup, input, allCandidates, ratioWinner) {
  const insights = [];
  if (!result) return [{ type: 'warn', text: 'No viable insights because no setup was found.' }];

  // v2.3: Do not encourage dropping marches once the current Formation is already elite.
  // March reduction advice should help weak/solid setups reach viability, not chase 100% Archers.
  if (result.comp.ratio < JOINER_SHARED_ARCHER_THRESHOLD) {
    const ratioCandidates = [...allCandidates]
      .filter(c => c.comp.ratio <= JOINER_ARCHER_COACH_CEILING && c.comp.ratio > result.comp.ratio + 0.03)
      .sort((a, b) => b.comp.ratio - a.comp.ratio);
    const bestByRatio = ratioWinner || ratioCandidates[0];
    if (bestByRatio && bestByRatio.joiners !== result.joiners) {
      insights.push({ type: 'warn', text: `Reducing to ${bestByRatio.joiners} marches would improve Archer ratio to ${pct(bestByRatio.comp.ratio)} without chasing beyond the 90% joiner target.` });
    }
  }

  if (maxSetup && maxSetup.joiners !== result.joiners) {
    insights.push({ type: 'warn', text: `Using all ${input.maxMarches} marches is possible, but APX recommends ${result.joiners} based on overall quality and output.` });
  } else if (maxSetup) {
    insights.push({ type: 'good', text: `Your selected Maximum Marches aligns with the APX Recommendation.` });
  }

  if (result.leader && input.leaderSize > 0) {
    insights.push({ type: 'good', text: `Your Rally Leader uses ${pct(result.leader.archers / Math.max(1, input.troops.archers))} of your available Archers.` });
  }

  if (insights.length < 2) insights.push({ type: 'good', text: `Your account currently performs best with ${result.joiners} joiner marches.` });
  return insights;
}

function renderList(container, items) {
  container.innerHTML = '';
  for (const item of items) {
    const div = document.createElement('div');
    div.className = item.type || 'good';
    div.textContent = `${item.type === 'warn' ? '⚠' : item.type === 'bad' ? '✖' : '✓'} ${item.text}`;
    container.appendChild(div);
  }
}

function setStatus(el, text, type = 'neutral') {
  if (!el) return;
  el.textContent = text;
  el.classList.remove('status-ready', 'status-caution', 'status-danger', 'status-neutral');
  el.classList.add(`status-${type}`);
}

function leaderStatusType(status) {
  if (!status || status === '—') return 'neutral';
  if (/not supported|no go|n\/a/i.test(status)) return 'danger';
  if (/limited|substituted|archer-light/i.test(status)) return 'caution';
  return 'ready';
}

function maxStatusType(status, setup) {
  if (!status || /n\/a|no go|not enough/i.test(status)) return 'danger';
  if (setup && setup.belowFloor) return 'danger';
  if (/participate|lower quality|below|limited/i.test(status)) return 'caution';
  return 'ready';
}

function renderMaxSetup(setup, recommendation, input) {
  const showLeader = input && input.leaderSize > 0;
  if (els.maxLeaderBreakdownCard) els.maxLeaderBreakdownCard.style.display = showLeader ? 'block' : 'none';

  if (!setup) {
    els.maxJoiners.textContent = 'N/A';
    els.maxSize.textContent = '—';
    els.maxOutput.textContent = '—';
    els.maxRatio.textContent = '—';
    if (els.maxArchers) els.maxArchers.textContent = '—';
    if (els.maxCavalry) els.maxCavalry.textContent = '—';
    if (els.maxInfantry) els.maxInfantry.textContent = '—';
    setStatus(els.maxStatus, 'N/A — not enough troops to support this march count. Use the APX Recommended Setup.', 'danger');
    if (showLeader && els.maxLeaderArchers) {
      els.maxLeaderArchers.textContent = '—';
      if (els.maxLeaderArchersPct) els.maxLeaderArchersPct.textContent = '—';
      els.maxLeaderCavalry.textContent = '—';
      if (els.maxLeaderCavalryPct) els.maxLeaderCavalryPct.textContent = '—';
      els.maxLeaderInfantry.textContent = '—';
      if (els.maxLeaderInfantryPct) els.maxLeaderInfantryPct.textContent = '—';
      els.maxLeaderTotal.textContent = '—';
      setStatus(els.maxLeaderStatus, 'N/A', 'danger');
    }
    return;
  }

  els.maxJoiners.textContent = fmt(setup.joiners);
  els.maxSize.textContent = fmt(setup.size);
  els.maxOutput.textContent = fmt(setup.totalOutput);
  els.maxRatio.textContent = pct(setup.comp.ratio);
  if (els.maxArchers) els.maxArchers.textContent = fmt(setup.comp.archers);
  if (els.maxCavalry) els.maxCavalry.textContent = fmt(setup.comp.cavalry);
  if (els.maxInfantry) els.maxInfantry.textContent = fmt(setup.comp.infantry);

  let status = statusRatingText(setup.comp.ratio);
  if (setup.sameAsRecommendation) {
    status = 'Same as APX Recommendation.';
  } else if (setup.belowFloor) {
    status = 'Not Recommended — below the 32,000 preferred floor. Use the APX Recommended Setup.';
  } else {
    if (recommendation && setup.score + 5 < recommendation.score) status += ' — lower quality than APX Recommendation.';
  }
  setStatus(els.maxStatus, status, maxStatusType(status, setup));

  if (showLeader && setup.leader && els.maxLeaderArchers) {
    els.maxLeaderArchers.textContent = fmt(setup.leader.archers);
    if (els.maxLeaderArchersPct) els.maxLeaderArchersPct.textContent = formationPct(setup.leader.archers, setup.leader.total);
    els.maxLeaderCavalry.textContent = fmt(setup.leader.cavalry);
    if (els.maxLeaderCavalryPct) els.maxLeaderCavalryPct.textContent = formationPct(setup.leader.cavalry, setup.leader.total);
    els.maxLeaderInfantry.textContent = fmt(setup.leader.infantry);
    if (els.maxLeaderInfantryPct) els.maxLeaderInfantryPct.textContent = formationPct(setup.leader.infantry, setup.leader.total);
    els.maxLeaderTotal.textContent = fmt(setup.leader.total);
    setStatus(els.maxLeaderStatus, setup.leader.status, leaderStatusType(setup.leader.status));
  }
}


function candidateRejectReason(c) {
  if (!c) return 'No candidate';
  if (c.belowFloor) return 'Below 32,000 preferred floor';
  if (c.comp.cavalry > c.comp.archers) return 'Cavalry exceeds Archers';
  if (c.comp.infantry > c.comp.archers && c.comp.infantry > c.comp.cavalry) return 'Infantry dominant';
  return 'Valid candidate';
}

function renderDeveloperMode(allCandidates, recommended, maxMarchSetup, input, elapsedMs, candidateCount, belowFloorCount) {
  if (!DEVELOPER_MODE) return;
  let panel = document.getElementById('developerModePanel');
  if (!panel) {
    panel = document.createElement('section');
    panel.id = 'developerModePanel';
    panel.className = 'card report-card';
    panel.innerHTML = '<h2>🛠 Developer Mode</h2><p class="note">Toggle with Ctrl + Shift + D</p><div id="developerModeBody" class="report-list"></div>';
    document.querySelector('.app-shell').appendChild(panel);
  }
  const body = document.getElementById('developerModeBody');
  const sorted = [...allCandidates].sort((a, b) => b.score - a.score).slice(0, 12);
  const rejectedCount = belowFloorCount;
  body.innerHTML = '';
  const summary = document.createElement('div');
  summary.className = 'good';
  summary.textContent = `UI ${VERSION} | Engine ${ENGINE_VERSION} | Build ${BUILD_DATE} | Priority ${strategyLabel(input.strategy)} | Candidates ${candidateCount} | Rejected/Below Floor ${rejectedCount} | Winner Score ${recommended ? recommended.score : 'N/A'} | Calc ${elapsedMs.toFixed(2)} ms`;
  body.appendChild(summary);
  for (const c of sorted) {
    const div = document.createElement('div');
    const marker = c === recommended ? '🏆 Winner' : c === maxMarchSetup ? '⚔ Max Marches' : 'Candidate';
    div.className = c.belowFloor ? 'warn' : 'good';
    div.textContent = `${marker}: ${c.joiners} marches @ ${fmt(c.size)} | score ${c.score}/100 | ratio ${pct(c.comp.ratio)} | output ${fmt(c.totalOutput)} | ${candidateRejectReason(c)}`;
    body.appendChild(div);
  }
}

const analysisCache = new Map();

function analysisCacheKey(input) {
  return JSON.stringify(input);
}

let activeWorker = null;
let workerTimeout = null;
const progress = document.getElementById('analysisProgress');
const diagnostics = document.getElementById('diagnostics');
let hits = 0, misses = 0, started = 0, lastCalculationMs = 0;
let lastRun = '';
function reportRun(message = lastRun) {
  if (!DEVELOPER_MODE) return;
  lastRun = message;
  diagnostics.hidden = false;
  diagnostics.textContent = `UI ${VERSION} · Engine ${ENGINE_VERSION} · Cache hits ${hits}, misses ${misses} · ${message}`;
}

function clearResults() {
  analysisCache.clear();
  els.details.classList.add('hidden');
  els.copyButton.disabled = true;
  document.getElementById('developerModePanel')?.remove();
  for (const key of ['recJoiners', 'recSize', 'recOutput', 'recRatio', 'gradeBadge']) els[key].textContent = '—';
  els.qualityStars.textContent = '☆☆☆☆☆';
  els.qualityLabel.textContent = 'Ready';
  els.recSummary.textContent = 'Press the fire button to generate a recommendation.';
}

document.getElementById('cancelAnalysis').addEventListener('click', () => {
  failCalculation('Analysis cancelled. You can try again.');
});

function stopCalculation() {
  if (activeWorker) activeWorker.terminate();
  activeWorker = null;
  clearTimeout(workerTimeout);
  progress.hidden = true;
  els.goButton.disabled = false;
  setGoButtonState('idle');
}
function failCalculation(message) {
  stopCalculation();
  clearResults();
  reportRun(message + ' (' + Math.round(performance.now() - started) + ' ms)');
  if (els.copyStatus) els.copyStatus.textContent = message;
}
function render() {
  const input = getInputs();
  els.leaderSettings.style.display = 'block';
  els.leaderBreakdownCard.style.display = input.leaderSize > 0 ? 'block' : 'none';


  const key = analysisCacheKey(input);
  if (!analysisCache.has(key)) return;
  const cachedAnalysis = { result: analysisCache.get(key) };
  const { recommended, maxMarchSetup, allCandidates, bestByRatio, candidateCount, rejectedCount } = cachedAnalysis.result;
  const analysisElapsed = lastCalculationMs;

  if (!recommended) {
    const grade = gradeFromScore(0);
    els.qualityStars.textContent = grade.stars;
    els.qualityLabel.textContent = 'No Setup';
    els.gradeBadge.textContent = grade.grade;
    els.recJoiners.textContent = '—';
    els.recSize.textContent = '—';
    els.recOutput.textContent = '—';
    els.recRatio.textContent = '—';
    els.recSummary.textContent = 'No supported setup found. Lower requirements or train more troops.';
    renderList(els.report, buildReport(null, input));
    els.coach.textContent = buildCoach(null, input);
    renderList(els.insights, []);
    for (const key of ['joinArchers','joinCavalry','joinInfantry','joinSize','joinTotal']) els[key].textContent = '—';
    els.leaderBreakdownCard.style.display = 'none';
    renderMaxSetup(null, null, input);
    renderDeveloperMode(allCandidates, null, null, input, analysisElapsed, candidateCount, rejectedCount);
    return;
  }

  const grade = formationQualityGrade(recommended, input);
  els.qualityStars.textContent = grade.stars;
  els.qualityLabel.textContent = `${grade.grade} Rank · ${grade.label}`;
  els.gradeBadge.textContent = grade.grade;
  els.recJoiners.textContent = fmt(recommended.joiners);
  els.recSize.textContent = fmt(recommended.size);
  els.recOutput.textContent = fmt(recommended.totalOutput);
  els.recRatio.textContent = pct(recommended.comp.ratio);
  els.recSummary.textContent = `${statusRatingText(recommended.comp.ratio)} Formation selected using ${strategyLabel(input.strategy)}. Formation Quality: ${grade.score}/100. Optimizer Score: ${recommended.score}/100.`;

  els.joinArchers.textContent = fmt(recommended.comp.archers);
  els.joinCavalry.textContent = fmt(recommended.comp.cavalry);
  els.joinInfantry.textContent = fmt(recommended.comp.infantry);
  els.joinSize.textContent = fmt(recommended.size);
  els.joinTotal.textContent = fmt(recommended.totalOutput);

  if (recommended.leader) {
    els.leaderArchers.textContent = fmt(recommended.leader.archers);
    if (els.leaderArchersPct) els.leaderArchersPct.textContent = formationPct(recommended.leader.archers, recommended.leader.total);
    els.leaderCavalry.textContent = fmt(recommended.leader.cavalry);
    if (els.leaderCavalryPct) els.leaderCavalryPct.textContent = formationPct(recommended.leader.cavalry, recommended.leader.total);
    els.leaderInfantry.textContent = fmt(recommended.leader.infantry);
    if (els.leaderInfantryPct) els.leaderInfantryPct.textContent = formationPct(recommended.leader.infantry, recommended.leader.total);
    els.leaderTotal.textContent = fmt(recommended.leader.total);
    setStatus(els.leaderStatus, recommended.leader.status, leaderStatusType(recommended.leader.status));
  }

  renderMaxSetup(maxMarchSetup, recommended, input);
  renderDeveloperMode(allCandidates, recommended, maxMarchSetup, input, analysisElapsed, candidateCount, rejectedCount);
  renderList(els.report, buildReport(recommended, input));
  els.coach.textContent = buildCoach(recommended, input);
  renderList(els.insights, buildInsights(recommended, maxMarchSetup, input, allCandidates, bestByRatio));
}


function formatFormationForCopy(title, comp, totalLabel = 'Total') {
  if (!comp) return [`${title}: N/A`];
  const total = comp.total || (comp.archers + comp.cavalry + comp.infantry);
  return [
    title,
    `🏹 Archers: ${fmt(comp.archers)}${total ? ` (${formationPct(comp.archers, total)})` : ''}`,
    `🐎 Cavalry: ${fmt(comp.cavalry)}${total ? ` (${formationPct(comp.cavalry, total)})` : ''}`,
    `🛡 Infantry: ${fmt(comp.infantry)}${total ? ` (${formationPct(comp.infantry, total)})` : ''}`,
    `${totalLabel}: ${fmt(total)}`,
    comp.status ? `Status: ${comp.status}` : null,
  ].filter(Boolean);
}

function formatJoinerSetupForCopy(title, setup, input, recommendation = null) {
  if (!setup) {
    return [
      title,
      'N/A — not enough troops to support this setup.',
    ];
  }
  const grade = formationQualityGrade(setup, input);
  let status = statusRatingText(setup.comp.ratio);
  if (setup.belowFloor) {
    status = 'Not Recommended — below the 32,000 preferred floor.';
  } else if (recommendation && setup.score + 5 < recommendation.score) {
    status += ' — lower quality than APX Recommendation.';
  }
  return [
    title,
    `Quality: ${grade.grade} Rank · ${grade.label}`,
    `Joiners: ${fmt(setup.joiners)}`,
    `Troops per Joiner: ${fmt(setup.size)}`,
    `Total Joiner Output: ${fmt(setup.totalOutput)}`,
    `Archer Ratio: ${pct(setup.comp.ratio)}`,
    `Status: ${status}`,
    ...formatFormationForCopy('Joiner Formation', setup.comp, 'Per Joiner Total'),
  ];
}

function buildCopyRecommendationText() {
  const input = getInputs();
  const cached = analysisCache.get(analysisCacheKey(input));
  if (!cached) return null;
  const { recommended, maxMarchSetup } = cached;
  if (!recommended) {
    return 'APX Tools could not generate a supported Bear Hunt recommendation with the current inputs.';
  }

  const lines = [
    '🐻 APX Tools - Bear Hunt Optimizer Output',
    `Version: ${VERSION}`,
    `Engine: ${ENGINE_VERSION} (${ENGINE_NAME})`,
    `Priority: ${strategyLabel(input.strategy)}`,
    '',
    'Inputs',
    `🛡 Infantry: ${fmt(input.troops.infantry)}`,
    `🐎 Cavalry: ${fmt(input.troops.cavalry)}`,
    `🏹 Archers: ${fmt(input.troops.archers)}`,
    `Maximum Marches: ${fmt(input.maxMarches)}`,
    `Alliance Rally Cap: ${fmt(input.cap)}`,
    `Rally Leader Target Size: ${fmt(input.leaderSize)}`,
    '',
    ...formatJoinerSetupForCopy('🏆 APX Recommended Setup', recommended, input),
  ];

  if (recommended.leader) {
    lines.push('', ...formatFormationForCopy('👑 Recommended Rally Leader Formation', recommended.leader, 'Leader Total'));
  }

  lines.push('', ...formatJoinerSetupForCopy('⚔️ Maximum Marches Setup', maxMarchSetup, input, recommended));

  if (maxMarchSetup && maxMarchSetup.leader) {
    lines.push('', ...formatFormationForCopy('👑 Maximum Marches Rally Leader Formation', maxMarchSetup.leader, 'Leader Total'));
  } else if (input.leaderSize > 0) {
    lines.push('', '👑 Maximum Marches Rally Leader Formation', 'N/A');
  }

  lines.push('', 'Generated by APX Tools');
  return lines.join('\n');
}
async function copyRecommendation() {
  const text = buildCopyRecommendationText();
  if (text === null) {
    if (els.copyStatus) els.copyStatus.textContent = 'Calculate a recommendation first.';
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    if (text !== buildCopyRecommendationText()) return;
    if (els.copyStatus) els.copyStatus.textContent = 'Copied recommendation to clipboard.';
    if (els.copyButton) {
      els.copyButton.classList.add('is-complete');
      els.copyButton.textContent = '✔ Copied!';
      setTimeout(() => {
        els.copyButton.classList.remove('is-complete');
        els.copyButton.textContent = '📋 Copy Recommendation';
      }, 1200);
    }
  } catch (error) {
    if (text !== buildCopyRecommendationText()) return;
    if (els.copyStatus) els.copyStatus.textContent = 'Copy failed. You can still screenshot or manually copy the recommendation.';
  }
}

function markResultsDirty() {
  stopCalculation();
  clearResults();
  if (els.copyStatus) els.copyStatus.textContent = "Inputs changed. Press LET'S GOOOO! to update the results.";
}

for (const key of ['infantry', 'cavalry', 'archers', 'maxMarches', 'allianceCap', 'leaderSize']) {
  els[key].addEventListener('input', markResultsDirty);
  els[key].addEventListener('change', markResultsDirty);
}

for (const key of ['infantry', 'cavalry', 'archers', 'leaderSize']) {
  els[key].addEventListener('blur', () => {
    formatInputValue(els[key]);
  });
}

els.includeLeader.addEventListener('change', () => {
  if (!analysisCache.has(analysisCacheKey(getInputs()))) return;
  hits++;
  reportRun();
  els.copyStatus.textContent = '';
  render();
});


els.resetButton.addEventListener('click', () => {
  stopCalculation();
  clearResults();
  applyDefaults();
  if (els.copyStatus) els.copyStatus.textContent = 'Calculate a recommendation first.';
});

if (els.copyButton) {
  els.copyButton.addEventListener('click', copyRecommendation);
}

function setGoButtonState(state) {
  els.goButton.classList.remove('is-working', 'is-complete');
  if (state === 'working') {
    els.goButton.classList.add('is-working');
    els.goButton.textContent = '⚙️ Optimizing...';
  } else if (state === 'complete') {
    els.goButton.classList.add('is-complete');
    els.goButton.textContent = '✔ Optimized!';
  } else {
    els.goButton.textContent = '🔥 LET\'S GOOO!';
  }
}

els.goButton.addEventListener('click', () => {
  if (activeWorker) return;
  const input = getInputs();
  clearResults();
  started = performance.now();
  misses++;
  reportRun('Running');
  progress.hidden = false;
  els.qualityLabel.textContent = 'Analyzing formations…';
  els.recSummary.textContent = 'Edit a troop count or cancel to stop.';
  setGoButtonState('working');
  els.goButton.disabled = true;
  if (els.copyStatus) els.copyStatus.textContent = 'Calculating both priority modes…';
  try {
    const worker = new Worker('./optimizer-worker.js?v=2.5.0-rc1');
    activeWorker = worker;
    workerTimeout = setTimeout(() => {
      if (activeWorker === worker) failCalculation('Calculation timed out. Please try again.');
    }, 30000);
    worker.onmessageerror = worker.onerror = () => {
      if (activeWorker === worker) failCalculation('Optimizer could not run. Please reload and try again.');
    };
    worker.onmessage = ({data}) => {
      if (activeWorker !== worker) return;
      if (data?.error || data?.engine !== ENGINE_VERSION || data?.entries?.length !== 2) {
        failCalculation('Optimization failed. Reload and try again.');
        return;
      }
      try {
        stopCalculation();
        lastCalculationMs = data.elapsed;
        for (const [key, result] of data.entries) analysisCache.set(key, result);
        const other = {...input, includeLeader: !input.includeLeader, strategy: input.includeLeader ? 'joiners' : 'leader'};
        if (![input, other, getInputs()].every(i => analysisCache.get(analysisCacheKey(i)))) {
          throw Error('Unexpected worker result');
        }
        render();
        els.copyButton.disabled = !analysisCache.get(analysisCacheKey(getInputs())).recommended;
        if (DEVELOPER_MODE) {
          const {generationMs, scoringMs} = data.stats;
          const bytes = new TextEncoder().encode(JSON.stringify(data)).length;
          reportRun(`Total ${Math.round(performance.now()-started)} ms · Worker ${Math.round(data.elapsed)} ms · Generation ${Math.round(generationMs)} ms · Scoring ${Math.round(scoringMs)} ms · JSON ${bytes} B`);
        }
        els.details.classList.remove('hidden');
        els.details.scrollIntoView({behavior: 'smooth', block: 'start'});
        if (els.copyStatus) els.copyStatus.textContent = '';
        setGoButtonState('complete');
        setTimeout(() => { if (!activeWorker) setGoButtonState('idle'); }, 1200);
      } catch(error) { failCalculation('Could not display results. Please try again.'); }
    };
    worker.postMessage(input);
  } catch(error) { failCalculation('Optimizer could not start. Please reload and try again.'); }
});

// Hidden Developer Mode toggle for future testing/debugging.
// Press Ctrl + Shift + D to toggle, or add ?dev=1 to the URL.
document.addEventListener('keydown', (event) => {
  if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'd') {
    const next = localStorage.getItem('apxDeveloperMode') !== 'true';
    localStorage.setItem('apxDeveloperMode', next ? 'true' : 'false');
    window.location.reload();
  }
});

// Apply APX baseline defaults on initial load.
applyDefaults();
markResultsDirty();
