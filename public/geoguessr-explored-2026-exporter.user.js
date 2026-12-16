// ==UserScript==
// @name         GeoGuessr Explored 2026 Exporter
// @namespace    https://wrappedexporter.trausi.dev/
// @version      1.0.1
// @description  Export a customizable PNG overview of GeoGuessr Explored 2026 stats.
// @match        https://www.geoguessr.com/*
// @downloadURL  https://raw.githubusercontent.com/Lonanche/wrappedexporter/main/public/geoguessr-explored-2026-exporter.user.js
// @updateURL    https://raw.githubusercontent.com/Lonanche/wrappedexporter/main/public/geoguessr-explored-2026-exporter.user.js
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const STORAGE_KEY = 'gg_explored_exporter_v1';
  const BTN_ID = 'gg-explored-export-btn';
  const MODAL_ID = 'gg-explored-export-modal';
  const STYLE_ID = 'gg-explored-export-style';
  const FONT = '"Inter", "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';

  // Geo Midnight palette
  const T = {
    bg: '#12162A',
    card: '#1B213B',
    cardAlt: '#232A4A',
    border: 'rgba(218, 230, 255, 0.095)',
    text: '#F0F4FC',
    muted: '#94A0C2',
    accent: '#64E6C5',
    accentSoft: 'rgba(100, 230, 197, 0.14)',
    accent2: '#FA8470',
    accent2Soft: 'rgba(250, 132, 112, 0.14)',
    violet: '#A48BFF',
    violetSoft: 'rgba(121, 80, 229, 0.20)',
    gold: '#F2C665',
    goldSoft: 'rgba(242, 198, 101, 0.15)',
    barTrack: 'rgba(218, 230, 255, 0.09)',
    watermark: 'rgba(218, 230, 255, 0.05)',
  };

  const GROUPS = [
    {
      id: 'overview',
      title: 'Overview & Activity',
      items: [
        { id: 'header', label: 'Player header & profile', hint: 'Avatar, nick, flag, level' },
        { id: 'coreTotals', label: 'Core highlights', hint: 'Locations, days, top mode, avg time' },
        { id: 'overallRegions', label: 'Best & worst overall regions', hint: 'Highest & lowest avg score' },
        { id: 'rhythm', label: 'Activity rhythm & monthly chart', hint: 'Top day, longest session, Jan–Dec' },
        { id: 'fiveKSplit', label: '5k & 0-pt split (Classic vs Duels)', hint: 'Includes 4,999 close calls' },
      ],
    },
    {
      id: 'classic',
      title: 'Classic',
      items: [
        { id: 'classicCore', label: 'Core stats & 25k games', hint: 'Score, avg, rounds, steps, 25ks' },
        { id: 'classicFavorites', label: 'Most played map & region', hint: 'Top map & most-seen country' },
        { id: 'classicRegions', label: 'Best & worst Classic regions', hint: 'Classic-only best & worst' },
        { id: 'classicMilestones', label: '5k milestones', hint: 'First 5k date & fastest 5k' },
      ],
    },
    {
      id: 'duels',
      title: 'Duels (Ranked + Unranked)',
      items: [
        { id: 'duelsSolo', label: 'Solo Duels breakdown', hint: 'Moving, No Move, NMPZ W–L' },
        { id: 'duelsTeam', label: 'Team Duels breakdown', hint: 'Moving, No Move, NMPZ W–L' },
        { id: 'duelsPacing', label: 'Duels score & pacing', hint: 'Avg score, avg round time, longest round' },
        { id: 'duelsRegions', label: 'Best & worst Duels regions', hint: 'Duels-only best & worst' },
        { id: 'duelsHighlights', label: 'Highlights & damage', hint: 'Flawless, comebacks, 1-shots, streaks, dmg' },
        { id: 'duelsSocial', label: 'Rivals & teammates', hint: 'Nemesis + games, teammate + games' },
      ],
    },
    {
      id: 'daily',
      title: 'Daily Challenge',
      items: [
        { id: 'dailyStats', label: 'Daily Challenge stats', hint: 'Days, avg score, gold & platinum' },
      ],
    },
  ];

  const ALL_IDS = GROUPS.flatMap((g) => g.items.map((i) => i.id));

  const PRESETS = {
    all: ALL_IDS,
    minimal: ['header', 'coreTotals', 'overallRegions', 'fiveKSplit', 'classicCore', 'duelsSolo', 'duelsRegions'],
    classic: ['header', 'coreTotals', 'rhythm', 'fiveKSplit', 'classicCore', 'classicFavorites', 'classicRegions', 'classicMilestones', 'dailyStats'],
    duels: ['header', 'coreTotals', 'fiveKSplit', 'duelsSolo', 'duelsTeam', 'duelsPacing', 'duelsRegions', 'duelsHighlights', 'duelsSocial'],
  };

  const MODE_META = {
    single_player: { name: 'Single Player', count: (w) => w.classicSinglePlayerGames, unit: 'games' },
    challenge: { name: 'Challenges', count: (w) => w.classicChallengeGames, unit: 'games' },
    infinity: { name: 'Infinity', count: (w) => w.classicInfinityGames, unit: 'games' },
    daily: { name: 'Daily Challenge', count: (w) => w.dailyGames, unit: 'games' },
    duels: { name: 'Solo Duels', count: (w) => w.duelsSoloGames, unit: 'duels' },
    team_duels: { name: 'Team Duels', count: (w) => w.duelsTeamGames, unit: 'duels' },
    streak: { name: 'Streaks', count: (w) => w.streakGames, unit: 'games' },
  };

  const dataCache = new Map();
  const imgCache = new Map();
  let currentRouteKey = null;
  let currentBundle = null;

  const numFmt = new Intl.NumberFormat('en-US');
  let regionNames = null;
  try {
    regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
  } catch { /* fallback to ISO code */ }

  function loadSelected() {
    const defaults = Object.fromEntries(ALL_IDS.map((id) => [id, true]));
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return saved && typeof saved === 'object' ? { ...defaults, ...saved } : defaults;
    } catch {
      return defaults;
    }
  }

  function saveSelected(selected) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(selected));
    } catch { /* ignore */ }
  }

  const fmtNum = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : numFmt.format(Math.round(Number(n))));

  function fmtCompact(n) {
    if (n == null || Number.isNaN(Number(n))) return '—';
    const v = Number(n);
    if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
    if (Math.abs(v) >= 1e5) return `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
    return numFmt.format(Math.round(v));
  }

  function fmtSeconds(sec) {
    if (sec == null || Number.isNaN(Number(sec))) return '—';
    const s = Number(sec);
    if (s < 59.95) return `${s < 10 ? s.toFixed(1) : Math.round(s * 10) / 10}s`;
    const total = Math.round(s);
    const mins = Math.floor(total / 60);
    const rem = total % 60;
    return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  }

  function fmtMinutes(min) {
    if (min == null || Number.isNaN(Number(min))) return '—';
    const m = Math.round(Number(min));
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
  }

  function fmtCountry(cc) {
    if (!cc) return '—';
    try {
      return regionNames?.of(cc.toUpperCase()) || cc.toUpperCase();
    } catch {
      return cc.toUpperCase();
    }
  }

  function fmtWeekday(i) {
    if (i == null || Number.isNaN(Number(i))) return '—';
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return days[((Number(i) % 7) + 7) % 7] ?? '—';
  }

  function fmtShortDate(iso) {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
    } catch {
      return String(iso).slice(0, 10);
    }
  }

  const fmtBytes = (b) => (!b ? '—' : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(2)} MB`);

  function getModeDisplay(w) {
    const key = w.mostPlayedMode;
    if (!key) return { name: '—', sub: '' };
    const meta = MODE_META[key];
    if (!meta) return { name: key.replaceAll('_', ' '), sub: '' };
    const cnt = meta.count(w);
    return { name: meta.name, sub: cnt > 0 ? `${fmtNum(cnt)} ${meta.unit}` : '' };
  }

  function getDuelsModes(w, kind) {
    const modes = [
      { key: 'NoMove', label: 'No Move' },
      { key: 'Nmpz', label: 'NMPZ' },
      { key: 'Moving', label: 'Moving' },
    ].map((m) => ({
      label: m.label,
      games: Number(w[`duels${m.key}${kind}Games`] ?? 0),
      wins: Number(w[`duels${m.key}${kind}Wins`] ?? 0),
      losses: Number(w[`duels${m.key}${kind}Losses`] ?? 0),
    })).sort((a, b) => b.games - a.games);

    const totalWins = modes.reduce((a, m) => a + m.wins, 0);
    const totalLosses = modes.reduce((a, m) => a + m.losses, 0);
    let winPct = null;
    if (totalWins + totalLosses > 0) {
      const raw = Math.round((totalWins / (totalWins + totalLosses)) * 100);
      winPct = Math.min(Math.max(raw, totalWins > 0 ? 1 : 0), totalLosses > 0 ? 99 : 100);
    }
    return { modes, totalWins, totalLosses, winPct };
  }

  function parseExploredRoute() {
    const m = location.pathname.match(/^\/explored(?:\/([a-zA-Z0-9_-]+))?\/?$/i);
    return m ? { userId: m[1] || null, key: m[1] ? `public:${m[1]}` : 'self' } : null;
  }

  function loadImage(url) {
    if (!url) return Promise.resolve(null);
    if (imgCache.has(url)) return imgCache.get(url);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imgCache.set(url, p);
    return p;
  }

  const avatarUrl = (pin) => (!pin ? null : /^https?:\/\//.test(pin) ? pin : `https://www.geoguessr.com/images/resize:auto:144:144/gravity:ce/plain/${pin}`);

  async function fetchExploredBundle(route) {
    if (dataCache.has(route.key)) return dataCache.get(route.key);

    const url = route.userId ? `/api/v4/wrapped/2026/${encodeURIComponent(route.userId)}` : '/api/v4/wrapped/2026';
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) {
      throw new Error(res.status === 404 ? 'Explored 2026 recap not found or private.' : `Failed to fetch Explored data (HTTP ${res.status}).`);
    }
    const wrapped = await res.json();

    let user = null;
    const uid = wrapped.userId || route.userId;
    if (uid) {
      try {
        const uRes = await fetch(`/api/v3/users/${encodeURIComponent(uid)}`, { credentials: 'include' });
        if (uRes.ok) user = await uRes.json();
      } catch { /* non-fatal */ }
    }

    const codes = new Set([
      user?.countryCode,
      wrapped.overallBestCountry,
      wrapped.overallWorstCountry,
      wrapped.classicBestCountry,
      wrapped.classicWorstCountry,
      wrapped.classicMostPlayedCountry,
      wrapped.duelsBestCountry,
      wrapped.duelsWorstCountry,
      wrapped.duelsNemesis?.countryCode,
      wrapped.duelsTeammate?.countryCode,
    ].filter(Boolean).map((c) => c.toUpperCase()));

    const assets = { userAvatar: null, nemesisAvatar: null, teammateAvatar: null, flags: {} };
    await Promise.all([
      loadImage(avatarUrl(user?.pin?.url)).then((img) => { assets.userAvatar = img; }),
      loadImage(avatarUrl(wrapped.duelsNemesis?.pin?.url)).then((img) => { assets.nemesisAvatar = img; }),
      loadImage(avatarUrl(wrapped.duelsTeammate?.pin?.url)).then((img) => { assets.teammateAvatar = img; }),
      ...[...codes].map((cc) =>
        loadImage(`https://www.geoguessr.com/static/flags/${cc}.svg`).then((img) => { if (img) assets.flags[cc] = img; })
      ),
    ]);

    const bundle = { wrapped, user, assets };
    dataCache.set(route.key, bundle);
    return bundle;
  }

  function isItemAvailable(id, w) {
    switch (id) {
      case 'header':
      case 'coreTotals': return true;
      case 'overallRegions': return !!(w.overallBestCountry || w.overallWorstCountry);
      case 'rhythm': return w.overallFavouriteWeekday != null || w.overallLongestSessionRounds > 0 || (w.overallMonthlyGames || []).some((x) => x > 0);
      case 'fiveKSplit': return (w.overallPerfectRounds ?? 0) > 0 || (w.overallZeroRounds ?? 0) > 0 || (w.classicNearPerfectRounds ?? 0) > 0;
      case 'classicCore': return (w.classicRounds ?? 0) > 0 || (w.classicTotalScore ?? 0) > 0;
      case 'classicFavorites': return !!(w.classicMostPlayedMapName || w.classicMostPlayedCountry);
      case 'classicRegions': return !!(w.classicBestCountry || w.classicWorstCountry);
      case 'classicMilestones': return !!(w.classicFirstPerfectTime || w.classicFastestPerfectSeconds != null);
      case 'duelsSolo': return (w.duelsSoloGames ?? 0) > 0;
      case 'duelsTeam': return (w.duelsTeamGames ?? 0) > 0;
      case 'duelsPacing':
      case 'duelsHighlights': return (w.duelsCountedGames ?? 0) > 0;
      case 'duelsRegions': return !!(w.duelsBestCountry || w.duelsWorstCountry);
      case 'duelsSocial': return (w.duelsOpponentsFaced ?? 0) > 0 || !!w.duelsNemesis || !!w.duelsTeammate;
      case 'dailyStats': return (w.dailyDays ?? 0) > 0 || (w.dailyGames ?? 0) > 0;
      default: return true;
    }
  }

  // Canvas drawing helpers
  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function fillCard(ctx, x, y, w, h, r, fill, stroke) {
    roundRect(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function fitText(ctx, text, maxW) {
    const str = String(text ?? '');
    if (ctx.measureText(str).width <= maxW) return str;
    let lo = 0;
    let hi = str.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(str.slice(0, mid) + '…').width <= maxW) lo = mid;
      else hi = mid - 1;
    }
    return str.slice(0, Math.max(0, lo)) + '…';
  }

  function drawPill(ctx, text, x, y, bg, fg, padX = 8, height = 20, fontSize = 10.5) {
    ctx.save();
    ctx.font = `600 ${fontSize}px ${FONT}`;
    const pw = ctx.measureText(text).width + padX * 2;
    roundRect(ctx, x, y, pw, height, height / 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + padX, y + height / 2 + 0.5);
    ctx.restore();
    return pw;
  }

  function drawFlag(ctx, assets, cc, x, y, w, h) {
    if (!cc) return;
    const code = cc.toUpperCase();
    const img = assets.flags[code];
    ctx.save();
    roundRect(ctx, x, y, w, h, 3);
    ctx.clip();
    if (img) {
      ctx.drawImage(img, x, y, w, h);
    } else {
      ctx.fillStyle = T.cardAlt;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = T.muted;
      ctx.font = `700 8.5px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(code, x + w / 2, y + h / 2 + 0.5);
    }
    ctx.restore();
    roundRect(ctx, x, y, w, h, 3);
    ctx.strokeStyle = T.border;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  function drawAvatar(ctx, img, cx, cy, r, fallback) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = T.cardAlt;
    ctx.fill();
    ctx.clip();
    if (img) {
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
    } else {
      ctx.fillStyle = T.muted;
      ctx.font = `700 ${Math.round(r * 0.9)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((fallback || '?')[0].toUpperCase(), cx, cy + 1);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = T.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function renderCanvas(canvas, bundle, selected) {
    const { wrapped: w, user, assets } = bundle;
    const on = (id) => !!selected[id] && isItemAvailable(id, w);

    const W = 860;
    const PAD = 28;
    const IW = W - PAD * 2;
    const GAP = 10;
    const R = 13;
    const blocks = [];

    function addSectionHeading(title, dotColor, note) {
      blocks.push({
        h: 24,
        gapTop: blocks.length ? 12 : 0,
        draw(ctx, y) {
          ctx.beginPath();
          ctx.arc(PAD + 5, y + 12, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = dotColor;
          ctx.fill();

          ctx.fillStyle = T.muted;
          ctx.font = `700 10.5px ${FONT}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          const label = title.toUpperCase();
          ctx.fillText(label, PAD + 15, y + 12);

          let nextX = PAD + 15 + ctx.measureText(label).width;
          if (note) {
            nextX += 9 + drawPill(ctx, note, nextX + 9, y + 3.5, T.card, T.muted, 8, 17, 9.5);
          }

          if (nextX + 12 < W - PAD - 20) {
            ctx.strokeStyle = T.border;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(nextX + 12, y + 12);
            ctx.lineTo(W - PAD, y + 12);
            ctx.stroke();
          }
        },
      });
    }

    function addStatRow(tiles, height = 66) {
      blocks.push({
        h: height,
        gapTop: 8,
        draw(ctx, y) {
          const tw = (IW - GAP * (tiles.length - 1)) / tiles.length;
          tiles.forEach((tile, i) => {
            const x = PAD + i * (tw + GAP);
            const fill = tile.highlight ? T.violetSoft : tile.warm ? T.goldSoft : T.card;
            const stroke = tile.highlight ? T.violet + '40' : tile.warm ? T.gold + '3D' : T.border;
            fillCard(ctx, x, y, tw, height, R, fill, stroke);

            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillStyle = tile.highlight ? T.violet : tile.warm ? T.gold : T.muted;
            ctx.font = `600 10px ${FONT}`;
            ctx.fillText(fitText(ctx, tile.label.toUpperCase(), tw - 24), x + 13, y + 11);

            ctx.fillStyle = T.text;
            ctx.font = tile.smallVal ? `700 16px ${FONT}` : `700 19px ${FONT}`;
            ctx.fillText(fitText(ctx, tile.value, tw - 24), x + 13, y + 26);

            if (tile.sub) {
              ctx.fillStyle = T.muted;
              ctx.font = `500 10.5px ${FONT}`;
              ctx.fillText(fitText(ctx, tile.sub, tw - 24), x + 13, y + 48);
            }
          });
        },
      });
    }

    function addRegionPair(bestLabel, bestCc, bestAvg, worstLabel, worstCc, worstAvg) {
      blocks.push({
        h: 60,
        gapTop: 8,
        draw(ctx, y) {
          const cw = (IW - GAP) / 2;
          [
            { label: bestLabel, cc: bestCc, avg: bestAvg, tone: T.accent, soft: T.accentSoft },
            { label: worstLabel, cc: worstCc, avg: worstAvg, tone: T.accent2, soft: T.accent2Soft },
          ].forEach((item, i) => {
            const x = PAD + i * (cw + GAP);
            fillCard(ctx, x, y, cw, 60, R, T.card, T.border);

            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillStyle = T.muted;
            ctx.font = `600 10px ${FONT}`;
            ctx.fillText(item.label.toUpperCase(), x + 14, y + 10);

            let cx = x + 14;
            if (item.cc) {
              drawFlag(ctx, assets, item.cc, cx, y + 29, 22, 15);
              cx += 30;
            }
            const scoreText = item.avg != null ? `${fmtNum(item.avg)} avg` : '';
            ctx.font = `600 11px ${FONT}`;
            const pillW = scoreText ? ctx.measureText(scoreText).width + 18 : 0;

            ctx.fillStyle = T.text;
            ctx.font = `700 15.5px ${FONT}`;
            ctx.textBaseline = 'middle';
            ctx.fillText(fitText(ctx, fmtCountry(item.cc), cw - (cx - x) - pillW - 22), cx, y + 37);

            if (scoreText) {
              drawPill(ctx, scoreText, x + cw - pillW - 12, y + 26, item.soft, item.tone, 9, 22, 11);
            }
          });
        },
      });
    }

    // 1. Header
    if (on('header')) {
      blocks.push({
        h: 64,
        gapTop: 0,
        draw(ctx, y) {
          const nick = user?.nick || 'GeoGuessr Player';
          ctx.beginPath();
          ctx.arc(PAD + 26, y + 32, 29, 0, Math.PI * 2);
          ctx.strokeStyle = T.violet + '55';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          drawAvatar(ctx, assets.userAvatar, PAD + 26, y + 32, 26, nick);

          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = T.text;
          ctx.font = `700 22px ${FONT}`;
          const nickStr = fitText(ctx, nick, 420);
          ctx.fillText(nickStr, PAD + 66, y + 9);

          if (user?.countryCode) {
            drawFlag(ctx, assets, user.countryCode, PAD + 66 + ctx.measureText(nickStr).width + 10, y + 15, 22, 15);
          }

          const meta = [
            user?.progress?.level && `Level ${user.progress.level}`,
            user?.club?.tag && `[${user.club.tag}]`,
            user?.isVerified && 'Verified',
          ].filter(Boolean);
          ctx.fillStyle = T.muted;
          ctx.font = `500 12px ${FONT}`;
          ctx.fillText(meta.length ? meta.join('  ·  ') : '2026 Year in Review', PAD + 66, y + 38);

          const badgeText = 'EXPLORED 2026';
          ctx.font = `700 11px ${FONT}`;
          const bw = ctx.measureText(badgeText).width + 38;
          const bx = W - PAD - bw;
          const by = y + 18;
          fillCard(ctx, bx, by, bw, 28, 14, T.violetSoft, T.violet + '44');

          const px = bx + 15;
          const py = by + 11.5;
          ctx.fillStyle = T.accent;
          ctx.beginPath();
          ctx.arc(px, py, 4.2, Math.PI, 0, false);
          ctx.lineTo(px, py + 7.2);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.arc(px, py, 1.6, 0, Math.PI * 2);
          ctx.fillStyle = T.bg;
          ctx.fill();

          ctx.fillStyle = T.violet;
          ctx.font = `700 11px ${FONT}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, bx + 25, by + 14.5);
        },
      });
    }

    // 2. Overview
    if (on('coreTotals') || on('overallRegions') || on('rhythm') || on('fiveKSplit')) {
      addSectionHeading('Overview', T.violet);

      if (on('coreTotals')) {
        const mode = getModeDisplay(w);
        addStatRow([
          { label: 'Unique Locations', value: fmtNum(w.overallUniquePanos), sub: 'Distinct panos seen' },
          { label: 'Days Played', value: fmtNum(w.overallDaysPlayed), sub: 'Active days in 2026' },
          { label: 'Favorite Mode', value: mode.name, sub: mode.sub || 'Most rounds played', smallVal: mode.name.length > 12 },
          { label: 'Avg Guess Time', value: fmtSeconds(w.overallAvgGuessTimeS), sub: 'Across all modes' },
        ]);
      }

      if (on('overallRegions')) {
        addRegionPair('Overall Best Region', w.overallBestCountry, w.overallBestCountryAvgScore, 'Overall Worst Region', w.overallWorstCountry, w.overallWorstCountryAvgScore);
      }

      if (on('rhythm')) {
        blocks.push({
          h: 82,
          gapTop: 8,
          draw(ctx, y) {
            const leftW = 304;
            const rightW = IW - leftW - GAP;
            const half = leftW / 2;
            fillCard(ctx, PAD, y, leftW, 82, R, T.card, T.border);

            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillStyle = T.muted;
            ctx.font = `600 10px ${FONT}`;
            ctx.fillText('MOST ACTIVE DAY', PAD + 14, y + 12);
            ctx.fillStyle = T.text;
            ctx.font = `700 17px ${FONT}`;
            ctx.fillText(fmtWeekday(w.overallFavouriteWeekday), PAD + 14, y + 29);
            ctx.fillStyle = T.muted;
            ctx.font = `500 10.5px ${FONT}`;
            ctx.fillText('By rounds played', PAD + 14, y + 54);

            ctx.strokeStyle = T.border;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(PAD + half, y + 14);
            ctx.lineTo(PAD + half, y + 68);
            ctx.stroke();

            ctx.fillStyle = T.muted;
            ctx.font = `600 10px ${FONT}`;
            ctx.fillText('LONGEST SESSION', PAD + half + 14, y + 12);
            ctx.fillStyle = T.text;
            ctx.font = `700 17px ${FONT}`;
            ctx.fillText(`${fmtNum(w.overallLongestSessionRounds)} rds`, PAD + half + 14, y + 29);
            ctx.fillStyle = T.muted;
            ctx.font = `500 10.5px ${FONT}`;
            ctx.fillText(fmtMinutes(w.overallLongestSessionMinutes), PAD + half + 14, y + 54);

            const rx = PAD + leftW + GAP;
            fillCard(ctx, rx, y, rightW, 82, R, T.card, T.border);
            const months = (w.overallMonthlyGames || []).slice(0, 12);
            while (months.length < 12) months.push(0);
            const peakVal = Math.max(...months);
            const maxVal = Math.max(1, peakVal);
            const peakIdx = peakVal > 0 ? months.indexOf(peakVal) : -1;
            const mShort = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
            const mFull = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

            ctx.fillStyle = T.muted;
            ctx.font = `600 10px ${FONT}`;
            ctx.fillText('MONTHLY ACTIVITY', rx + 14, y + 11);

            if (peakIdx >= 0) {
              ctx.textAlign = 'right';
              ctx.fillStyle = T.accent;
              ctx.font = `600 10.5px ${FONT}`;
              ctx.fillText(`Peak: ${mFull[peakIdx]} (${fmtNum(months[peakIdx])} games)`, rx + rightW - 14, y + 10.5);
            }

            const chartX = rx + 14;
            const barW = (rightW - 28 - 77) / 12;
            const baseY = y + 61;
            months.forEach((val, idx) => {
              const bx = chartX + idx * (barW + 7);
              const bh = val > 0 ? Math.max(3, (val / maxVal) * 31) : 2;
              roundRect(ctx, bx, baseY - bh, barW, bh, 3);
              ctx.fillStyle = idx === peakIdx ? T.accent : val > 0 ? T.accent + '59' : T.barTrack;
              ctx.fill();

              ctx.textAlign = 'center';
              ctx.textBaseline = 'top';
              ctx.fillStyle = idx === peakIdx ? T.text : T.muted;
              ctx.font = `${idx === peakIdx ? 700 : 500} 9.5px ${FONT}`;
              ctx.fillText(mShort[idx], bx + barW / 2, baseY + 4);
            });
            ctx.textAlign = 'left';
          },
        });
      }

      if (on('fiveKSplit')) {
        blocks.push({
          h: 76,
          gapTop: 8,
          draw(ctx, y) {
            const cw = (IW - GAP) / 2;
            const c5k = Number(w.classicPerfectRounds ?? 0);
            const d5k = Number(w.duelsPerfectRounds ?? 0);
            const c0 = Number(w.classicZeroRounds ?? 0);
            const d0 = Number(w.duelsZeroRounds ?? 0);
            const near = Number(w.classicNearPerfectRounds ?? 0);

            [
              { title: 'PERFECT 5K ROUNDS', total: Number(w.overallPerfectRounds ?? c5k + d5k), classic: c5k, duels: d5k, extra: near > 0 ? `${fmtNum(near)} close (4,999)` : null, cCol: T.accent, dCol: T.gold },
              { title: '0-POINT ROUNDS', total: Number(w.overallZeroRounds ?? c0 + d0), classic: c0, duels: d0, extra: null, cCol: T.accent2, dCol: T.muted },
            ].forEach((c, i) => {
              const x = PAD + i * (cw + GAP);
              fillCard(ctx, x, y, cw, 76, R, T.card, T.border);

              ctx.textAlign = 'left';
              ctx.textBaseline = 'top';
              ctx.fillStyle = T.muted;
              ctx.font = `600 10px ${FONT}`;
              ctx.fillText(c.title, x + 14, y + 11);

              if (c.extra) {
                ctx.font = `600 10px ${FONT}`;
                drawPill(ctx, c.extra, x + cw - (ctx.measureText(c.extra).width + 14) - 12, y + 9, T.goldSoft, T.gold, 7, 18, 10);
              }

              const midY = y + 39;
              ctx.textBaseline = 'middle';
              ctx.fillStyle = T.text;
              ctx.font = `700 20px ${FONT}`;
              const totStr = fmtNum(c.total);
              ctx.fillText(totStr, x + 14, midY);

              let lx = x + 14 + ctx.measureText(totStr).width + 14;
              [
                { col: c.cCol, txt: `Classic ${fmtNum(c.classic)}` },
                { col: c.dCol, txt: `Duels ${fmtNum(c.duels)}` },
              ].forEach((seg) => {
                ctx.beginPath();
                ctx.arc(lx + 4, midY, 3.5, 0, Math.PI * 2);
                ctx.fillStyle = seg.col;
                ctx.fill();
                ctx.fillStyle = T.text;
                ctx.font = `600 11.5px ${FONT}`;
                ctx.fillText(seg.txt, lx + 12, midY);
                lx += 12 + ctx.measureText(seg.txt).width + 14;
              });

              const bx = x + 14;
              const by = y + 57;
              const bw = cw - 28;
              roundRect(ctx, bx, by, bw, 7, 3.5);
              ctx.fillStyle = T.barTrack;
              ctx.fill();

              const sum = c.classic + c.duels;
              if (sum > 0) {
                const cW = c.classic > 0 ? Math.max(6, bw * (c.classic / sum)) : 0;
                if (cW > 0) {
                  roundRect(ctx, bx, by, Math.min(bw, cW), 7, 3.5);
                  ctx.fillStyle = c.cCol;
                  ctx.fill();
                }
                if (c.duels > 0) {
                  const dx = cW > 0 ? bx + cW + 2 : bx;
                  roundRect(ctx, dx, by, Math.max(0, bx + bw - dx), 7, 3.5);
                  ctx.fillStyle = c.dCol;
                  ctx.fill();
                }
              }
            });
          },
        });
      }
    }

    // 3. Classic
    if (on('classicCore') || on('classicFavorites') || on('classicRegions') || on('classicMilestones')) {
      addSectionHeading('Classic', T.accent);

      if (on('classicCore')) {
        addStatRow([
          { label: 'Total Score', value: fmtCompact(w.classicTotalScore), sub: `${fmtNum(w.classicTotalScore)} pts` },
          { label: 'Avg Round', value: fmtNum(w.classicAvgRoundScore), sub: 'Out of 5,000' },
          { label: 'Rounds Played', value: fmtNum(w.classicRounds), sub: 'Classic rounds' },
          { label: 'Steps Taken', value: fmtNum(w.classicSteps), sub: 'Street View moves' },
          { label: '25k Games', value: fmtNum(w.classicPerfectGames), sub: 'Perfect games', warm: true },
        ]);
      }

      if (on('classicFavorites')) {
        blocks.push({
          h: 60,
          gapTop: 8,
          draw(ctx, y) {
            const cw = (IW - GAP) / 2;
            fillCard(ctx, PAD, y, cw, 60, R, T.card, T.border);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillStyle = T.muted;
            ctx.font = `600 10px ${FONT}`;
            ctx.fillText('MOST PLAYED MAP', PAD + 14, y + 10);

            const mapRds = w.classicMostPlayedMapRounds ? `${fmtNum(w.classicMostPlayedMapRounds)} rds` : '';
            ctx.font = `600 11px ${FONT}`;
            const mpw = mapRds ? ctx.measureText(mapRds).width + 18 : 0;
            ctx.fillStyle = T.text;
            ctx.font = `700 15px ${FONT}`;
            ctx.textBaseline = 'middle';
            ctx.fillText(fitText(ctx, w.classicMostPlayedMapName || '—', cw - mpw - 34), PAD + 14, y + 37);
            if (mapRds) drawPill(ctx, mapRds, PAD + cw - mpw - 12, y + 26, T.accentSoft, T.accent, 9, 22, 11);

            const rx = PAD + cw + GAP;
            fillCard(ctx, rx, y, cw, 60, R, T.card, T.border);
            ctx.textBaseline = 'top';
            ctx.fillStyle = T.muted;
            ctx.font = `600 10px ${FONT}`;
            ctx.fillText('MOST-SEEN CLASSIC REGION', rx + 14, y + 10);

            let cx = rx + 14;
            if (w.classicMostPlayedCountry) {
              drawFlag(ctx, assets, w.classicMostPlayedCountry, cx, y + 29, 22, 15);
              cx += 30;
            }
            const cRds = w.classicMostPlayedCountryRounds ? `${fmtNum(w.classicMostPlayedCountryRounds)} rds` : '';
            ctx.font = `600 11px ${FONT}`;
            const cpw = cRds ? ctx.measureText(cRds).width + 18 : 0;
            ctx.fillStyle = T.text;
            ctx.font = `700 15px ${FONT}`;
            ctx.textBaseline = 'middle';
            ctx.fillText(fitText(ctx, fmtCountry(w.classicMostPlayedCountry), cw - (cx - rx) - cpw - 20), cx, y + 37);
            if (cRds) drawPill(ctx, cRds, rx + cw - cpw - 12, y + 26, T.accentSoft, T.accent, 9, 22, 11);
          },
        });
      }

      if (on('classicRegions')) {
        addRegionPair('Classic Best Region', w.classicBestCountry, w.classicBestCountryAvgScore, 'Classic Worst Region', w.classicWorstCountry, w.classicWorstCountryAvgScore);
      }

      if (on('classicMilestones')) {
        addStatRow([
          { label: 'First 5k of 2026', value: fmtShortDate(w.classicFirstPerfectTime), sub: w.classicFirstPerfectLat != null ? `${Number(w.classicFirstPerfectLat).toFixed(2)}°, ${Number(w.classicFirstPerfectLng).toFixed(2)}°` : 'Classic milestone' },
          { label: 'Fastest Classic 5k', value: w.classicFastestPerfectSeconds != null ? fmtSeconds(w.classicFastestPerfectSeconds) : '—', sub: w.classicFastestPerfectLat != null ? `${Number(w.classicFastestPerfectLat).toFixed(2)}°, ${Number(w.classicFastestPerfectLng).toFixed(2)}°` : 'Speed record' },
        ], 62);
      }
    }

    // 4. Duels
    if (on('duelsSolo') || on('duelsTeam') || on('duelsPacing') || on('duelsRegions') || on('duelsHighlights') || on('duelsSocial')) {
      addSectionHeading('Duels', T.accent2, 'Ranked + Unranked');

      const showSolo = on('duelsSolo');
      const showTeam = on('duelsTeam');
      if (showSolo || showTeam) {
        blocks.push({
          h: 112,
          gapTop: 8,
          draw(ctx, y) {
            const cols = [
              showSolo && { title: 'SOLO DUELS', data: getDuelsModes(w, 'Solo') },
              showTeam && { title: 'TEAM DUELS', data: getDuelsModes(w, 'Team') },
            ].filter(Boolean);
            const cw = cols.length === 2 ? (IW - GAP) / 2 : IW;

            cols.forEach((col, ci) => {
              const x = PAD + ci * (cw + GAP);
              const d = col.data;
              fillCard(ctx, x, y, cw, 112, R, T.card, T.border);

              ctx.textAlign = 'left';
              ctx.textBaseline = 'top';
              ctx.fillStyle = T.muted;
              ctx.font = `600 10px ${FONT}`;
              ctx.fillText(col.title, x + 14, y + 11);

              ctx.fillStyle = T.text;
              ctx.font = `700 15px ${FONT}`;
              ctx.fillText(`${fmtNum(d.totalWins)}W – ${fmtNum(d.totalLosses)}L`, x + 14, y + 25);

              if (d.winPct != null) {
                const pctTxt = `${d.winPct}% WR`;
                ctx.font = `600 10.5px ${FONT}`;
                const pw = ctx.measureText(pctTxt).width + 16;
                const pos = d.winPct >= 50;
                drawPill(ctx, pctTxt, x + cw - pw - 12, y + 12, pos ? T.accentSoft : T.accent2Soft, pos ? T.accent : T.accent2, 8, 20, 10.5);
              }

              d.modes.forEach((m, ri) => {
                const ry = y + 49 + ri * 19;
                ctx.fillStyle = T.muted;
                ctx.font = `600 11px ${FONT}`;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(m.label, x + 14, ry + 6);

                const barX = x + 78;
                const barW = cw - 180;
                roundRect(ctx, barX, ry + 3, barW, 6, 3);
                ctx.fillStyle = T.barTrack;
                ctx.fill();

                if (m.wins + m.losses > 0) {
                  const ratio = m.wins / (m.wins + m.losses);
                  roundRect(ctx, barX, ry + 3, Math.max(4, barW * ratio), 6, 3);
                  ctx.fillStyle = ratio >= 0.5 ? T.accent : T.accent2;
                  ctx.fill();
                }

                ctx.textAlign = 'right';
                ctx.fillStyle = m.games > 0 ? T.text : T.muted;
                ctx.fillText(`${fmtNum(m.wins)}W–${fmtNum(m.losses)}L`, x + cw - 14, ry + 6);
              });
              ctx.textAlign = 'left';
            });
          },
        });
      }

      if (on('duelsPacing')) {
        addStatRow([
          { label: 'Avg Score', value: fmtNum(w.duelsAvgRoundScore), sub: 'Per duel round' },
          { label: 'Avg Round Time', value: fmtSeconds(w.duelsAvgRoundTimeS), sub: 'Pace per round', highlight: true },
          { label: 'Longest Round', value: fmtSeconds(w.duelsLongestRoundS), sub: 'Single round max', highlight: true },
        ]);
      }

      if (on('duelsRegions')) {
        addRegionPair('Duels Best Region', w.duelsBestCountry, w.duelsBestCountryAvgScore, 'Duels Worst Region', w.duelsWorstCountry, w.duelsWorstCountryAvgScore);
      }

      if (on('duelsHighlights')) {
        blocks.push({
          h: 108,
          gapTop: 8,
          draw(ctx, y) {
            fillCard(ctx, PAD, y, IW, 50, R, T.card, T.border);
            const hl = [
              ['FLAWLESS', fmtNum(w.duelsFlawlessWins)],
              ['COMEBACKS', fmtNum(w.duelsComebackWins)],
              ['ONE-SHOTS', fmtNum(w.duelsOneShotRounds)],
              ['WIN STREAK', fmtNum(w.duelsLongestWinStreak)],
              ['LOSE STREAK', fmtNum(w.duelsLongestLoseStreak)],
            ];
            const sw = IW / hl.length;
            hl.forEach(([lbl, val], i) => {
              const sx = PAD + i * sw;
              if (i > 0) {
                ctx.strokeStyle = T.border;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(sx, y + 10);
                ctx.lineTo(sx, y + 40);
                ctx.stroke();
              }
              ctx.textAlign = 'left';
              ctx.textBaseline = 'top';
              ctx.fillStyle = T.muted;
              ctx.font = `600 9.5px ${FONT}`;
              ctx.fillText(lbl, sx + 14, y + 9);
              ctx.fillStyle = T.text;
              ctx.font = `700 16px ${FONT}`;
              ctx.fillText(val, sx + 14, y + 23);
            });

            const dy = y + 58;
            const dw = (IW - GAP * 2) / 3;
            [
              ['DAMAGE DEALT', fmtNum(w.duelsDamageDealt), T.accent],
              ['DAMAGE TAKEN', fmtNum(w.duelsDamageTaken), T.accent2],
              ['MAX 1-ROUND DAMAGE', fmtNum(w.duelsMaxRoundDamage), T.gold],
            ].forEach(([lbl, val, col], i) => {
              const dx = PAD + i * (dw + GAP);
              fillCard(ctx, dx, dy, dw, 50, R, T.card, T.border);
              ctx.textAlign = 'left';
              ctx.textBaseline = 'top';
              ctx.fillStyle = T.muted;
              ctx.font = `600 9.5px ${FONT}`;
              ctx.fillText(lbl, dx + 14, dy + 9);
              ctx.fillStyle = col;
              ctx.font = `700 16.5px ${FONT}`;
              ctx.fillText(val, dx + 14, dy + 23);
            });
          },
        });
      }

      if (on('duelsSocial')) {
        blocks.push({
          h: 72,
          gapTop: 8,
          draw(ctx, y) {
            const cw = (IW - GAP) / 2;
            [
              {
                title: 'NEMESIS (MOST FACED)',
                person: w.duelsNemesis,
                avatar: assets.nemesisAvatar,
                games: w.duelsMostFacedOpponentGames,
                sub: `${fmtNum(w.duelsOpponentsFaced)} unique opponents faced`,
                bg: T.accent2Soft,
                fg: T.accent2,
              },
              {
                title: 'MOST FREQUENT TEAMMATE',
                person: w.duelsTeammate,
                avatar: assets.teammateAvatar,
                games: w.duelsMostFrequentTeammateGames,
                sub: `${fmtNum(w.duelsTeammatesPlayedWith)} teammates · ${fmtNum(w.duelsTeamsFaced)} teams faced`,
                bg: T.accentSoft,
                fg: T.accent,
              },
            ].forEach((c, i) => {
              const x = PAD + i * (cw + GAP);
              fillCard(ctx, x, y, cw, 72, R, T.card, T.border);

              ctx.textAlign = 'left';
              ctx.textBaseline = 'top';
              ctx.fillStyle = T.muted;
              ctx.font = `600 9.5px ${FONT}`;
              ctx.fillText(c.title, x + 14, y + 10);

              const name = c.person?.nick || 'None';
              drawAvatar(ctx, c.avatar, x + 30, y + 43, 17, c.person ? name : '—');

              const pillTxt = c.games ? `${fmtNum(c.games)} games` : '';
              ctx.font = `600 10.5px ${FONT}`;
              const pw = pillTxt ? ctx.measureText(pillTxt).width + 16 : 0;

              const nx = x + 56;
              ctx.fillStyle = T.text;
              ctx.font = `700 15px ${FONT}`;
              const fitted = fitText(ctx, name, cw - 56 - pw - (c.person?.countryCode ? 46 : 20));
              ctx.fillText(fitted, nx, y + 27);

              if (c.person?.countryCode) {
                drawFlag(ctx, assets, c.person.countryCode, nx + ctx.measureText(fitted).width + 7, y + 29, 18, 12);
              }

              ctx.fillStyle = T.muted;
              ctx.font = `500 10.5px ${FONT}`;
              ctx.fillText(fitText(ctx, c.sub, cw - 72), nx, y + 48);

              if (pillTxt) drawPill(ctx, pillTxt, x + cw - pw - 12, y + 23, c.bg, c.fg, 8, 20, 10.5);
            });
          },
        });
      }
    }

    // 5. Daily Challenge
    if (on('dailyStats')) {
      addSectionHeading('Daily Challenge', T.gold);
      addStatRow([
        { label: 'Days Played', value: fmtNum(w.dailyDays), sub: 'In 2026' },
        { label: 'Avg Game Score', value: fmtNum(w.dailyAvgGameScore), sub: 'Out of 25,000' },
        { label: 'Gold Medals', value: fmtNum(w.dailyGoldMedals), sub: 'Daily Challenge', warm: (w.dailyGoldMedals ?? 0) > 0 },
        { label: 'Platinum Medals', value: fmtNum(w.dailyPlatinumMedals), sub: 'Daily Challenge', highlight: (w.dailyPlatinumMedals ?? 0) > 0 },
      ], 62);
    }

    if (!blocks.length) {
      blocks.push({
        h: 90,
        gapTop: 0,
        draw(ctx, y) {
          fillCard(ctx, PAD, y, IW, 90, R, T.card, T.border);
          ctx.fillStyle = T.muted;
          ctx.font = `500 14px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Select at least one item on the left to preview your overview.', W / 2, y + 45);
          ctx.textAlign = 'left';
        },
      });
    }

    let cursorY = PAD;
    const positioned = blocks.map((b) => {
      cursorY += b.gapTop || 0;
      const top = cursorY;
      cursorY += b.h;
      return { ...b, y: top };
    });

    const H = cursorY + 54;
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle compass rings watermark (flat stroke compresses cleanly in PNG)
    ctx.strokeStyle = T.watermark;
    ctx.lineWidth = 1;
    const cx = W - 64;
    const cy = 54;
    [42, 74, 108].forEach((rad) => {
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.moveTo(cx - 122, cy);
    ctx.lineTo(cx + 122, cy);
    ctx.moveTo(cx, cy - 122);
    ctx.lineTo(cx, cy + 122);
    ctx.stroke();

    for (const b of positioned) b.draw(ctx, b.y);

    const fy = cursorY + 18;
    ctx.strokeStyle = T.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, fy);
    ctx.lineTo(W - PAD, fy);
    ctx.stroke();

    ctx.fillStyle = T.muted;
    ctx.font = `500 10.5px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('GeoGuessr Explored 2026  ·  Overview', PAD, fy + 15);
    const urlText = 'wrappedexporter.trausi.dev';
    ctx.font = `600 10.5px ${FONT}`;
    const urlW = ctx.measureText(urlText).width;
    ctx.textAlign = 'right';
    ctx.fillStyle = T.accent;
    ctx.fillText(urlText, W - PAD, fy + 15);
    ctx.fillStyle = T.muted;
    ctx.font = `500 10.5px ${FONT}`;
    ctx.fillText('Get yours at ', W - PAD - urlW, fy + 15);

    return { width: W, height: H };
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${BTN_ID} {
        position: fixed;
        left: 18px;
        bottom: 18px;
        z-index: 999998;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 10px 16px;
        border-radius: 999px;
        border: 1px solid rgba(100, 230, 197, 0.30);
        background: rgba(18, 22, 42, 0.90);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        color: #F0F4FC;
        font-family: ${FONT};
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        box-shadow: 0 8px 26px rgba(8, 11, 26, 0.48);
        transition: transform 0.16s ease, background 0.16s ease, border-color 0.16s ease;
      }
      #${BTN_ID}:hover {
        transform: translateY(-1px);
        background: rgba(27, 33, 59, 0.96);
        border-color: rgba(100, 230, 197, 0.52);
      }
      #${BTN_ID} svg { width: 15px; height: 15px; flex-shrink: 0; color: #64E6C5; }

      #${MODAL_ID} {
        position: fixed;
        inset: 0;
        z-index: 999999;
        background: rgba(9, 12, 24, 0.78);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        font-family: ${FONT};
        color: #F0F4FC;
        box-sizing: border-box;
      }
      #${MODAL_ID} * { box-sizing: border-box; }
      .ggee-shell {
        width: min(1240px, 100%);
        height: min(880px, 92vh);
        background: #12162A;
        border: 1px solid rgba(218, 230, 255, 0.12);
        border-radius: 18px;
        box-shadow: 0 24px 68px rgba(4, 7, 18, 0.68);
        display: grid;
        grid-template-columns: 320px 1fr;
        overflow: hidden;
      }
      @media (max-width: 900px) {
        .ggee-shell { grid-template-columns: 1fr; grid-template-rows: 42% 58%; }
      }
      .ggee-sidebar {
        background: #0E1224;
        border-right: 1px solid rgba(218, 230, 255, 0.09);
        display: flex;
        flex-direction: column;
        min-height: 0;
      }
      .ggee-side-head { padding: 16px 18px 12px; border-bottom: 1px solid rgba(218, 230, 255, 0.08); }
      .ggee-side-title { margin: 0; font-size: 15px; font-weight: 700; color: #F0F4FC; }
      .ggee-side-sub { margin: 3px 0 0; font-size: 11.5px; color: #94A0C2; }
      .ggee-controls { padding: 12px 18px; border-bottom: 1px solid rgba(218, 230, 255, 0.08); }
      .ggee-row-label { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #8290B5; margin-bottom: 6px; }
      .ggee-presets { display: flex; flex-wrap: wrap; gap: 6px; }
      .ggee-chip {
        padding: 5px 10px;
        border-radius: 999px;
        border: 1px solid rgba(218, 230, 255, 0.14);
        background: rgba(218, 230, 255, 0.04);
        color: #D7E0F6;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .ggee-chip:hover { background: rgba(218, 230, 255, 0.10); }
      .ggee-list { flex: 1; overflow-y: auto; padding: 12px 14px 18px; display: flex; flex-direction: column; gap: 12px; }
      .ggee-group { background: rgba(218, 230, 255, 0.035); border: 1px solid rgba(218, 230, 255, 0.08); border-radius: 12px; padding: 10px 11px; }
      .ggee-group-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 7px; }
      .ggee-group-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #B4C0DE; }
      .ggee-group-toggle { background: none; border: none; color: #64E6C5; font-size: 11px; font-weight: 600; cursor: pointer; padding: 2px 4px; }
      .ggee-group-toggle:hover { text-decoration: underline; }
      .ggee-item { display: flex; align-items: flex-start; gap: 9px; padding: 5px 4px; border-radius: 7px; cursor: pointer; user-select: none; }
      .ggee-item:hover { background: rgba(218, 230, 255, 0.05); }
      .ggee-item.disabled { opacity: 0.45; cursor: not-allowed; }
      .ggee-item input { margin: 2px 0 0; accent-color: #64E6C5; width: 14px; height: 14px; flex-shrink: 0; cursor: inherit; }
      .ggee-item-text { display: flex; flex-direction: column; line-height: 1.25; }
      .ggee-item-label { font-size: 12.5px; font-weight: 600; color: #EDF2FC; }
      .ggee-item-hint { font-size: 10.5px; color: #8E9BBD; margin-top: 2px; }

      .ggee-main { display: flex; flex-direction: column; min-height: 0; background: #181D36; }
      .ggee-topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 13px 18px; border-bottom: 1px solid rgba(218, 230, 255, 0.09); background: #12162A; }
      .ggee-dims { font-size: 12px; color: #94A0C2; }
      .ggee-actions { display: flex; align-items: center; gap: 8px; }
      .ggee-btn {
        border: 1px solid rgba(218, 230, 255, 0.15);
        background: rgba(218, 230, 255, 0.06);
        color: #F0F4FC;
        font-family: ${FONT};
        font-size: 12.5px;
        font-weight: 600;
        padding: 8px 13px;
        border-radius: 10px;
        cursor: pointer;
      }
      .ggee-btn:hover { background: rgba(218, 230, 255, 0.12); }
      .ggee-btn.primary { background: #7950E5; border-color: #9472F0; color: #FFFFFF; }
      .ggee-btn.primary:hover { background: #8761EC; }
      .ggee-btn.close { padding: 7px 10px; font-size: 15px; line-height: 1; }
      .ggee-stage { flex: 1; overflow: auto; padding: 22px; display: flex; align-items: flex-start; justify-content: center; }
      .ggee-stage canvas { max-width: 100%; height: auto !important; border-radius: 14px; box-shadow: 0 20px 48px rgba(4, 7, 18, 0.52); }
      .ggee-status { margin: auto; padding: 24px; text-align: center; color: #B4C0DE; font-size: 14px; }
    `;
    document.head.appendChild(style);
  }

  function openExporterModal(route) {
    if (document.getElementById(MODAL_ID)) return;
    ensureStyles();
    const selected = loadSelected();

    const overlay = document.createElement('div');
    overlay.id = MODAL_ID;
    overlay.innerHTML = `
      <div class="ggee-shell" role="dialog" aria-modal="true" aria-label="Explored 2026 Exporter">
        <aside class="ggee-sidebar">
          <div class="ggee-side-head">
            <h2 class="ggee-side-title">Explored 2026 Exporter</h2>
            <p class="ggee-side-sub">Select stats to include in your PNG overview</p>
          </div>
          <div class="ggee-controls">
            <div class="ggee-row-label">Presets</div>
            <div class="ggee-presets">
              <button type="button" class="ggee-chip" data-preset="all">All</button>
              <button type="button" class="ggee-chip" data-preset="minimal">Minimal</button>
              <button type="button" class="ggee-chip" data-preset="classic">Classic</button>
              <button type="button" class="ggee-chip" data-preset="duels">Duels</button>
            </div>
          </div>
          <div class="ggee-list" data-checklist></div>
        </aside>
        <section class="ggee-main">
          <div class="ggee-topbar">
            <span class="ggee-dims" data-dims>Loading Explored stats…</span>
            <div class="ggee-actions">
              <button type="button" class="ggee-btn" data-copy disabled>Copy PNG</button>
              <button type="button" class="ggee-btn primary" data-download disabled>Download PNG</button>
              <button type="button" class="ggee-btn close" data-close aria-label="Close">✕</button>
            </div>
          </div>
          <div class="ggee-stage" data-stage>
            <div class="ggee-status">Fetching Explored 2026 data…</div>
          </div>
        </section>
      </div>
    `;

    const close = () => {
      overlay.remove();
      document.removeEventListener('keydown', onKeyDown);
    };
    const onKeyDown = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKeyDown);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('[data-close]').addEventListener('click', close);

    const checklistEl = overlay.querySelector('[data-checklist]');
    const stageEl = overlay.querySelector('[data-stage]');
    const dimsEl = overlay.querySelector('[data-dims]');
    const copyBtn = overlay.querySelector('[data-copy]');
    const dlBtn = overlay.querySelector('[data-download]');
    const canvas = document.createElement('canvas');
    let lastBlob = null;
    let renderSeq = 0;

    function rerenderCanvas() {
      if (!currentBundle) return;
      const meta = renderCanvas(canvas, currentBundle, selected);
      const seq = ++renderSeq;
      dimsEl.textContent = `${meta.width} × ${meta.height} px`;
      canvas.toBlob((blob) => {
        if (seq !== renderSeq || !blob) return;
        lastBlob = blob;
        dimsEl.textContent = `${meta.width} × ${meta.height} px  ·  ${fmtBytes(blob.size)} PNG`;
      }, 'image/png');
    }

    function renderChecklist() {
      checklistEl.innerHTML = '';
      const w = currentBundle?.wrapped;
      GROUPS.forEach((group) => {
        const box = document.createElement('div');
        box.className = 'ggee-group';

        const availItems = w ? group.items.filter((i) => isItemAvailable(i.id, w)) : group.items;
        const allChecked = availItems.length > 0 && availItems.every((i) => selected[i.id]);

        const head = document.createElement('div');
        head.className = 'ggee-group-head';
        head.innerHTML = `<span class="ggee-group-title">${group.title}</span><button type="button" class="ggee-group-toggle">${allChecked ? 'Uncheck' : 'Check all'}</button>`;
        head.querySelector('button').addEventListener('click', () => {
          group.items.forEach((i) => { selected[i.id] = !allChecked; });
          saveSelected(selected);
          renderChecklist();
          rerenderCanvas();
        });
        box.appendChild(head);

        group.items.forEach((item) => {
          const avail = !w || isItemAvailable(item.id, w);
          const lbl = document.createElement('label');
          lbl.className = `ggee-item${avail ? '' : ' disabled'}`;
          lbl.innerHTML = `
            <input type="checkbox" ${selected[item.id] && avail ? 'checked' : ''} ${avail ? '' : 'disabled'} />
            <span class="ggee-item-text">
              <span class="ggee-item-label">${item.label}</span>
              <span class="ggee-item-hint">${avail ? item.hint : 'No 2026 data for this player'}</span>
            </span>
          `;
          lbl.querySelector('input').addEventListener('change', (e) => {
            selected[item.id] = e.target.checked;
            saveSelected(selected);
            renderChecklist();
            rerenderCanvas();
          });
          box.appendChild(lbl);
        });

        checklistEl.appendChild(box);
      });
    }

    overlay.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const set = new Set(PRESETS[btn.dataset.preset] || ALL_IDS);
        ALL_IDS.forEach((id) => { selected[id] = set.has(id); });
        saveSelected(selected);
        renderChecklist();
        rerenderCanvas();
      });
    });

    const getPngBlob = () => (lastBlob ? Promise.resolve(lastBlob) : new Promise((res) => canvas.toBlob(res, 'image/png')));

    dlBtn.addEventListener('click', async () => {
      if (!currentBundle) return;
      const blob = await getPngBlob();
      if (!blob) return;
      const safeNick = (currentBundle.user?.nick || 'player').replace(/[^a-zA-Z0-9_-]/g, '_');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `geoguessr-explored-2026-${safeNick}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    });

    copyBtn.addEventListener('click', async () => {
      if (!currentBundle) return;
      const orig = copyBtn.textContent;
      try {
        const blob = await getPngBlob();
        if (!blob || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
          throw new Error('Clipboard image copy unavailable');
        }
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        copyBtn.textContent = `Copied (${fmtBytes(blob.size)})`;
        setTimeout(() => { copyBtn.textContent = orig; }, 1600);
      } catch {
        copyBtn.textContent = 'Use Download';
        setTimeout(() => { copyBtn.textContent = orig; }, 1800);
      }
    });

    renderChecklist();
    document.body.appendChild(overlay);

    fetchExploredBundle(route)
      .then((bundle) => {
        currentBundle = bundle;
        stageEl.innerHTML = '';
        stageEl.appendChild(canvas);
        copyBtn.disabled = false;
        dlBtn.disabled = false;
        renderChecklist();
        rerenderCanvas();
      })
      .catch((err) => {
        dimsEl.textContent = 'Could not load Explored data';
        const statusEl = document.createElement('div');
        statusEl.className = 'ggee-status';
        statusEl.textContent = err.message || 'Failed to load Explored data.';
        stageEl.innerHTML = '';
        stageEl.appendChild(statusEl);
      });
  }

  function syncFloatingButton() {
    const route = parseExploredRoute();
    const existing = document.getElementById(BTN_ID);

    if (!route) {
      if (existing) existing.remove();
      document.getElementById(MODAL_ID)?.remove();
      currentRouteKey = null;
      currentBundle = null;
      return;
    }

    if (currentRouteKey !== route.key) {
      currentRouteKey = route.key;
      currentBundle = null;
    }

    if (!existing) {
      ensureStyles();
      const btn = document.createElement('button');
      btn.id = BTN_ID;
      btn.type = 'button';
      btn.title = 'Export Explored 2026 PNG overview';
      btn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/>
          <line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
        <span>Export Overview</span>
      `;
      btn.addEventListener('click', () => {
        const r = parseExploredRoute();
        if (r) openExporterModal(r);
      });
      document.body.appendChild(btn);
    }
  }

  const origPush = history.pushState;
  history.pushState = function (...args) {
    const res = origPush.apply(this, args);
    syncFloatingButton();
    return res;
  };
  const origReplace = history.replaceState;
  history.replaceState = function (...args) {
    const res = origReplace.apply(this, args);
    syncFloatingButton();
    return res;
  };
  window.addEventListener('popstate', syncFloatingButton);
  setInterval(syncFloatingButton, 800);
  syncFloatingButton();
})();
