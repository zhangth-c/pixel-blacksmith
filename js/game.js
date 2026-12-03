/* =====================================================
   星炉铁匠铺 v3.0 — Multi-Day Deep RPG Engine
   Balanced Economy & XP | 5 Realms | Weapon Showcase Card
   11-Way Armory Sort & Filter | 42 Achievements | Hero Boss Raids
   ===================================================== */

(function () {
  const {
    RARITIES, RARITY_ORDER, AFFIX_TIERS, REALMS, ELEMENTS, MATERIALS,
    RECIPE_SUBCATS, RECIPES, AFFIXES, SKILL_TREE,
    GACHA_BANNERS, EXPEDITIONS, ACHIEVEMENTS, CUSTOMER_ARCHETYPES,
    UPGRADES, xpForLevel, getTitleForLevel
  } = window.GameData;

  const SAVE_KEY = 'pixel_forge_gacha_save_v3';

  const HERO_SLOTS = [
    { id: 'weapon',   label: '武器' },
    { id: 'helmet',   label: '头盔' },
    { id: 'chest',    label: '胸甲' },
    { id: 'shield',   label: '盾牌' },
    { id: 'gauntlet', label: '护手' },
    { id: 'boots',    label: '战靴' },
    { id: 'cloak',    label: '披风' },
  ];

  // ---- Runtime UI / Transient State ----
  let state = null;
  let activeTab = 'forge';
  let selectedItemId = null;
  let inspectItemId = null;
  let selectedRecipeId = 'sword_knight';
  let recipeSubCatFilter = 'all';
  let selectedPrimaryMat = 'copper_ore';
  let selectedSecondaryMat = 'oak_wood';
  let selectedCatalystMat = 'none';
  let activeBannerId = 'mine_banner';
  let marketCatFilter = 'all';
  let achCatFilter = 'all';
  let sortDir = 'desc'; // 'desc' | 'asc'
  let lastGachaAction = null;
  let currentGachaCards = [];
  let forgeSession = null;
  let auctionSession = null;
  let battleSession = null;

  // ---- Helpers ----
  const $ = (id) => document.getElementById(id);
  const rand = (min, max) => Math.random() * (max - min) + min;
  const randInt = (min, max) => Math.floor(rand(min, max + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const uid = () => 'eq_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);

  function getRecipe(id) { return RECIPES.find((r) => r.id === id) || RECIPES[0]; }
  function getAffixDef(id) { return AFFIXES.find((a) => a.id === id); }
  function getBanner(id) { return GACHA_BANNERS.find((b) => b.id === id) || GACHA_BANNERS[0]; }
  function getRealmObj(id = null) {
    const rid = id || (state ? state.realm : 1);
    return REALMS.find((r) => r.id === rid) || REALMS[0];
  }
  function getSkillLv(skillId) { return (state && state.skills && state.skills[skillId]) || 0; }
  function getMaxInventory() { return 30 + ((state.upgrades.storage || 1) - 1) * 15; }
  function getMaxAffixSlots(rarityCode) {
    const base = RARITIES[rarityCode].baseSlots;
    const anvilLv = state.upgrades.anvil || 1;
    const anvilBonus = (anvilLv >= 3 ? 1 : 0) + (anvilLv >= 7 ? 1 : 0);
    return Math.min(7, base + anvilBonus + getSkillLv('extra_slot'));
  }

  function getAchievementPoints() {
    if (!state || !state.claimedAch) return 0;
    return ACHIEVEMENTS.reduce((sum, a) => sum + (state.claimedAch[a.id] ? a.pts : 0), 0);
  }

  function getShowcaseCount() {
    return (state.inventory || []).filter((i) => i.showcased).length;
  }

  function isItemEquipped(itemId) {
    if (!state || !state.heroEquip) return false;
    return Object.values(state.heroEquip).includes(itemId);
  }

  function isItemProtected(item) {
    return !!(item.locked || item.showcased || isItemEquipped(item.id));
  }

  function logActivity(msg) {
    const el = $('activity-log');
    if (el) {
      el.textContent = msg;
      el.title = msg;
    }
  }

  function showToast(msg, type = '') {
    const container = $('toast-container');
    if (!container) return;
    const t = document.createElement('div');
    t.className = 'toast' + (type ? ` toast-${type}` : '');
    t.textContent = msg;
    container.appendChild(t);
    setTimeout(() => {
      t.style.opacity = '0';
      setTimeout(() => t.remove(), 220);
    }, 2600);
  }

  function getItemArtUrl(item) { return Sprites.getRecipeImgUrl(item.recipeId); }
  function getItemFallbackUrl(item) {
    const recipe = getRecipe(item.recipeId);
    return Sprites.renderMatrix(recipe.sprite, item.palette, item.aura, 3);
  }
  function getMatArtUrl(matId) { return Sprites.getMatImgUrl(matId); }
  function getMatFallbackUrl(matId) {
    const m = MATERIALS[matId];
    return m ? Sprites.renderMatrix(m.sprite, m.palette, null, 3) : Sprites.getNamedIcon('ore_iron', 3);
  }
  function elemBadgeHtml(tag) {
    const meta = ELEMENTS[tag] || { color: '#d6c8e8', bg: '#2c2333' };
    return `<span class="elem-badge" style="color:${meta.color};background:${meta.bg};">${tag}</span>`;
  }

  // ---- Fresh Balanced State (v3.0) ----
  function createFreshState() {
    const unlockedRecipes = {};
    RECIPES.forEach((r) => { if (r.starter) unlockedRecipes[r.id] = true; });

    return {
      gold: 420,
      gems: 5,
      dust: 14,
      day: 1,
      realm: 1,
      level: 1,
      xp: 0,
      skillPoints: 1,
      stamina: 3,
      maxStamina: 3,
      dailyGemExchanges: 0,
      skills: {},
      soundOn: true,
      materials: {
        copper_ore: 6,
        iron_ore: 4,
        oak_wood: 6,
        beast_hide: 4,
        ember_coal: 1,
        bless_charm: 1,
        rune_fire: 1,
      },
      unlockedRecipes,
      inventory: [],
      heroEquip: {
        weapon: null, helmet: null, chest: null,
        shield: null, gauntlet: null, boots: null, cloak: null
      },
      bossClears: {}, // bossId -> count
      bounties: [],
      customers: [],
      marketPrices: {},
      pity: {
        mine_banner: { sr: 0, ssr: 0 },
        ruin_banner: { sr: 0, ssr: 0 },
        astral_banner: { sr: 0, ssr: 0 },
      },
      upgrades: { furnace: 1, anvil: 1, counter: 1, storage: 1, apprentice: 1 },
      codex: {},
      claimedAch: {},
      stats: {
        forged: 0, srCrafted: 0, ssrCrafted: 0, urCrafted: 0,
        triplePerfect: 0, twinTriggered: 0,
        enchants: 0, maxEnhLevel: 0, ssAffixRolled: 0,
        synWuxing: 0, synTimeSpace: 0, synLightDark: 0, urGemSocketed: 0,
        sold: 0, earnedGold: 0, haggleWins: 0, auctionWins: 0, luckGemDrops: 0,
        gachaPulls: 0, bountiesDone: 0,
      }
    };
  }

  function saveGame(silent = true) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      if (!silent) { SFX.click(); showToast('游戏存档已保存！', 'success'); }
    } catch (e) { console.error('Save failed:', e); }
  }

  function loadGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const base = createFreshState();
        state = Object.assign(base, parsed);
        state.upgrades = Object.assign(base.upgrades, parsed.upgrades || {});
        state.skills = Object.assign({}, parsed.skills || {});
        state.heroEquip = Object.assign(base.heroEquip, parsed.heroEquip || {});
        state.bossClears = Object.assign({}, parsed.bossClears || {});
        state.claimedAch = Object.assign({}, parsed.claimedAch || {});
        state.pity = Object.assign(base.pity, parsed.pity || {});
        state.stats = Object.assign(base.stats, parsed.stats || {});
        state.unlockedRecipes = Object.assign(base.unlockedRecipes, parsed.unlockedRecipes || {});
        if (!state.marketPrices || Object.keys(state.marketPrices).length === 0) rollMarketPrices();
        if (!state.customers || state.customers.length === 0) generateCustomers();
        if (!state.bounties || state.bounties.length === 0) ensureBounties();
        state.inventory.forEach(recalcItem);
        return;
      }
    } catch (e) { console.warn('Load failed:', e); }
    state = createFreshState();
    rollMarketPrices();
    generateCustomers();
    ensureBounties();
  }

  // ---- Elemental Resonance Synergies (Rebalanced!) ----
  function computeSynergies(item) {
    const tags = new Set();
    (item.affixes || []).forEach((af) => {
      const d = getAffixDef(af.id);
      if (d && d.tag) tags.add(d.tag);
    });
    if (item.gemId && MATERIALS[item.gemId] && MATERIALS[item.gemId].elemTag) {
      tags.add(MATERIALS[item.gemId].elemTag);
    }

    const active = [];
    if (tags.has('时') && tags.has('空')) {
      active.push({ id: 'ts', name: '时空主宰 [时+空]', powerBonus: 0.18, valBonus: 0.30 });
    }
    if (tags.has('光') && tags.has('暗')) {
      active.push({ id: 'ld', name: '光暗交响 [光+暗]', powerBonus: 0.16, valBonus: 0.26 });
    }
    const wuxing = ['金', '木', '水', '火', '土'].filter((e) => tags.has(e));
    if (wuxing.length >= 3) {
      active.push({ id: 'wx', name: `五行大圆满 (${wuxing.length}行)`, powerBonus: 0.22, valBonus: 0.38 });
    } else {
      const pairs = [['金', '水'], ['水', '木'], ['木', '火'], ['火', '土'], ['土', '金']];
      const hit = pairs.find(([a, b]) => tags.has(a) && tags.has(b));
      if (hit) {
        active.push({ id: 'wx', name: `五行相生 [${hit[0]}+${hit[1]}]`, powerBonus: 0.10, valBonus: 0.18 });
      }
    }
    if (tags.has('运') && (tags.has('商') || tags.has('星'))) {
      active.push({ id: 'luck', name: '天命所归 [运+商/星]', powerBonus: 0.08, valBonus: 0.32 });
    }
    return active;
  }

  function recordSynergyStats(item) {
    (item.synergies || []).forEach((s) => {
      if (s.id === 'wx') state.stats.synWuxing = Math.max(state.stats.synWuxing, 1);
      if (s.id === 'ts') state.stats.synTimeSpace = Math.max(state.stats.synTimeSpace, 1);
      if (s.id === 'ld') state.stats.synLightDark = Math.max(state.stats.synLightDark, 1);
    });
  }

  // ---- Rebalanced Equipment Stats & Value Calculator ----
  function recalcItem(item) {
    const recipe = getRecipe(item.recipeId);
    const prim = MATERIALS[item.primaryMatId] || MATERIALS.copper_ore;
    const sec = MATERIALS[item.secondaryMatId] || MATERIALS.oak_wood;
    const rar = RARITIES[item.rarity] || RARITIES.N;

    const enhStatMult = 1 + item.level * 0.12;
    const enhValMult = 1 + item.level * 0.10;

    let atk = Math.round(recipe.baseStats.atk * prim.powerMult * (0.86 + sec.powerMult * 0.14) * rar.statMult * enhStatMult);
    let def = Math.round(recipe.baseStats.def * prim.powerMult * (0.86 + sec.powerMult * 0.14) * rar.statMult * enhStatMult);
    let hp  = Math.round(recipe.baseStats.hp  * prim.powerMult * (0.86 + sec.powerMult * 0.14) * rar.statMult * enhStatMult);
    let crit = Math.round(recipe.baseStats.crit + (rar.order - 1) * 2 + item.level * 0.5);

    let affixValBonus = 0;
    (item.affixes || []).forEach((af) => {
      const d = getAffixDef(af.id);
      const tierObj = AFFIX_TIERS[af.tier] || AFFIX_TIERS.C;
      affixValBonus += tierObj.valBonus;
      if (!d) return;
      switch (d.stat) {
        case 'atk': atk += af.val; break;
        case 'def': def += af.val; break;
        case 'hp': hp += af.val; break;
        case 'crit': crit += af.val; break;
        case 'defHp': def += af.val; hp += af.val * 3; break;
        case 'atkDef': atk += af.val; def += af.val; break;
        case 'atkHp': atk += af.val; hp += af.val * 3; break;
        case 'atkCrit': atk += af.val; crit += Math.max(2, Math.round(af.val * 0.4)); break;
        case 'timeStat': crit += af.val; affixValBonus += (af.val * 2) / 100; break;
        case 'spaceStat': atk += af.val; def += af.val; affixValBonus += (af.val * 1.2) / 100; break;
        case 'luckStat': crit += Math.max(2, Math.round(af.val * 0.25)); affixValBonus += af.val / 100; break;
        case 'valPct': affixValBonus += af.val / 100; break;
        case 'all': atk += af.val; def += af.val; hp += af.val * 3; affixValBonus += 0.14; break;
      }
    });

    let gemValBonus = 0;
    if (item.gemId && MATERIALS[item.gemId]) {
      const gem = MATERIALS[item.gemId];
      if (gem.statBonus) {
        if (gem.statBonus.atkPct) atk = Math.round(atk * (1 + gem.statBonus.atkPct));
        if (gem.statBonus.defPct) def = Math.round(def * (1 + gem.statBonus.defPct));
        if (gem.statBonus.hpPct)  hp  = Math.round(hp  * (1 + gem.statBonus.hpPct));
        if (gem.statBonus.critAdd) crit += gem.statBonus.critAdd;
      }
      gemValBonus = gem.valBonus || 0;
    }

    const synergies = computeSynergies(item);
    let synPowerBonus = 0;
    let synValBonus = 0;
    synergies.forEach((s) => { synPowerBonus += s.powerBonus; synValBonus += s.valBonus; });

    // Soft-cap combined affix/gem/synergy value multiplier so economy stays crisp!
    const rawBonus = affixValBonus + gemValBonus + synValBonus;
    const effBonus = rawBonus <= 1.6 ? rawBonus : 1.6 + (rawBonus - 1.6) * 0.45;

    const baseVal = (prim.valueBase * recipe.primaryNeed * 0.68 + (sec.valueAdd || 14) * recipe.secondaryNeed) * recipe.valMult;
    const counterBonus = 1 + ((state ? state.upgrades.counter : 1) - 1) * 0.06;
    const appraiseSkill = 1 + getSkillLv('royal_appraise') * 0.05;
    const prestigeBonus = 1 + Math.floor(getAchievementPoints() / 10) * 0.01 + getShowcaseCount() * 0.02;

    const rawValue = baseVal * rar.valMult * enhValMult * (1 + effBonus) * counterBonus * appraiseSkill * prestigeBonus;

    item.stats = { atk, def, hp, crit };
    item.synergies = synergies;
    item.power = Math.round((atk * 2.4 + def * 2.2 + hp * 0.55 + crit * 3.5) * (1 + synPowerBonus));
    item.value = Math.max(20, Math.round(rawValue));
    item.palette = prim.palette;
    item.aura = (item.gemId && MATERIALS[item.gemId]) ? MATERIALS[item.gemId].aura : null;
    return item;
  }

  // ---- Decoupled Blacksmith XP & Level Up (Lv.1 ~ Lv.50) ----
  function addXp(amount) {
    if (state.level >= 50) return;
    state.xp += Math.round(amount);
    let leveled = 0;
    while (state.level < 50 && state.xp >= xpForLevel(state.level + 1)) {
      state.level += 1;
      state.skillPoints += 1;
      state.gems += 2;
      leveled += 1;
    }
    if (leveled > 0) {
      SFX.upgrade();
      const title = getTitleForLevel(state.level);
      showToast(`升级！Lv.${state.level} ${title}！获 +${leveled} 技能点 & +${leveled * 2} 星钻！`, 'ssr');
      logActivity(`铁匠等级晋升至 Lv.${state.level} ${title}！前往【技能】自由加点吧！`);
    }
  }

  // ---- 5-Realm Progression ----
  function checkNextRealmStatus() {
    const next = REALMS.find((r) => r.id === state.realm + 1);
    if (!next) return null;
    const codexCount = Object.keys(state.codex).length;
    const reqs = [
      { label: `铁匠等级 ≥ Lv.${next.reqLevel}`, cur: state.level, need: next.reqLevel, ok: state.level >= next.reqLevel },
      { label: `累计锻造 ≥ ${next.reqForged} 件`, cur: state.stats.forged, need: next.reqForged, ok: state.stats.forged >= next.reqForged },
      { label: `图鉴收集 ≥ ${next.reqCodex} 种`, cur: codexCount, need: next.reqCodex, ok: codexCount >= next.reqCodex },
    ];
    if (next.reqBoss) {
      const bObj = EXPEDITIONS.find((e) => e.id === next.reqBoss);
      const cleared = (state.bossClears[next.reqBoss] || 0) > 0;
      reqs.push({ label: `远征击败【${bObj.name}】`, cur: cleared ? 1 : 0, need: 1, ok: cleared });
    }
    if (next.reqSsr > 0) {
      reqs.push({ label: `打造 SSR 装备 ≥ ${next.reqSsr} 件`, cur: state.stats.ssrCrafted, need: next.reqSsr, ok: state.stats.ssrCrafted >= next.reqSsr });
    }
    if (next.reqUr > 0) {
      reqs.push({ label: `打造 UR 神话 ≥ ${next.reqUr} 件`, cur: state.stats.urCrafted, need: next.reqUr, ok: state.stats.urCrafted >= next.reqUr });
    }
    return { next, reqs, allMet: reqs.every((r) => r.ok) };
  }

  function promoteRealm() {
    const status = checkNextRealmStatus();
    if (!status || !status.allMet) {
      SFX.fail();
      showToast('尚未满足全部晋升条件！请先完成上方里程碑。', 'error');
      return;
    }
    const next = status.next;
    state.realm = next.id;
    if (next.reward) {
      state.gold += next.reward.gold || 0;
      state.gems += next.reward.gems || 0;
      state.dust += next.reward.dust || 0;
    }
    rollMarketPrices();
    generateCustomers();
    ensureBounties();
    addXp(180 * next.id);
    SFX.upgrade();
    WorkshopCanvas.triggerEnchant('#ffcf40', `晋升 ${next.name}!`);
    showToast(`★ 境界晋升！工坊步入【${next.subtitle} · ${next.name}】！获得丰厚贺礼！`, 'ssr');
    logActivity(`成功晋升至【${next.name}】！新卡池、新秘境 Boss 与更高设施上限已开放！`);
    saveGame(true);
    renderAll();
  }

  // ---- Skill Tree ----
  function upgradeSkill(skillId) {
    const def = SKILL_TREE.find((s) => s.id === skillId);
    if (!def) return;
    const curLv = getSkillLv(skillId);
    if (curLv >= def.maxLv) return;
    if (state.level < def.reqLevel) {
      SFX.fail(); showToast(`需要铁匠等级达到 Lv.${def.reqLevel} 才能学习！`, 'error'); return;
    }
    if (state.skillPoints < 1) {
      SFX.fail(); showToast('技能点不足！升级即可获得新技能点。', 'error'); return;
    }
    state.skillPoints -= 1;
    state.skills[skillId] = curLv + 1;
    state.inventory.forEach(recalcItem);
    SFX.upgrade();
    WorkshopCanvas.triggerEnchant('#ffcf40', `${def.name} Lv.${curLv + 1}!`);
    showToast(`学会技能【${def.name} Lv.${curLv + 1}】！`, 'ssr');
    saveGame(true);
    renderAll();
  }

  function resetSkills() {
    const spent = Object.values(state.skills || {}).reduce((a, b) => a + b, 0);
    if (spent === 0) { showToast('尚未分配技能点。', 'error'); return; }
    if (state.gold < 150) { SFX.fail(); showToast('技能洗点需要 150G！', 'error'); return; }
    state.gold -= 150;
    state.skillPoints += spent;
    state.skills = {};
    state.inventory.forEach(recalcItem);
    SFX.enchant();
    showToast(`技能树已重置！返还全部 ${spent} 点技能点。`, 'success');
    saveGame(true);
    renderAll();
  }

  // ---- Affix Rolling & Quality Curve ----
  function rollTier(minTier = 'C', qualityBoost = 0) {
    const tiers = ['C', 'B', 'A', 'S', 'SS'];
    const minIdx = Math.max(0, tiers.indexOf(minTier));
    const skillMult = 1 + getSkillLv('affix_luck') * 0.16;
    const weights = tiers.map((t, idx) => {
      if (idx < minIdx) return 0;
      let w = AFFIX_TIERS[t].weight;
      if (idx >= 2) w = (w + qualityBoost * (idx === 2 ? 0.22 : idx === 3 ? 0.12 : 0.05)) * skillMult;
      return w;
    });
    const sum = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * sum;
    for (let i = 0; i < tiers.length; i++) {
      r -= weights[i];
      if (r <= 0) return tiers[i];
    }
    return tiers[minIdx];
  }

  function createAffixInstance(affixDef, tierCode) {
    const t = AFFIX_TIERS[tierCode] || AFFIX_TIERS.C;
    const raw = rand(affixDef.baseMin, affixDef.baseMax) * t.mult;
    if (tierCode === 'SS') state.stats.ssAffixRolled = Math.max(state.stats.ssAffixRolled, 1);
    return { id: affixDef.id, tier: tierCode, val: Math.max(1, Math.round(raw)), locked: false };
  }

  function rollRandomAffix(category, existingIds = [], minTier = 'C', qualityBoost = 0) {
    let candidates = AFFIXES.filter((a) => (a.appliesTo === 'all' || a.appliesTo === category) && !existingIds.includes(a.id));
    if (candidates.length === 0) candidates = AFFIXES.filter((a) => a.appliesTo === 'all' || a.appliesTo === category);
    const chosen = pick(candidates);
    return createAffixInstance(chosen, rollTier(minTier, qualityBoost));
  }

  // Rebalanced Rarity Odds — UR requires high quality & Realm 3+!
  function computeRarityOdds(qualityScore) {
    const q = Math.max(0, qualityScore);
    const realm = state ? state.realm : 1;
    let wN   = Math.max(0, 62 - q * 0.50);
    let wR   = Math.max(2, 32 + q * 0.12 - Math.max(0, q - 80) * 0.28);
    let wSR  = Math.max(3, 5.5 + q * 0.24 - Math.max(0, q - 155) * 0.16);
    let wSSR = q < 20 ? 0.4 : Math.max(0.6, 0.8 + Math.max(0, q - 20) * 0.16);
    let wUR  = 0;
    if (realm >= 3 && q >= 75) {
      const mythicBoost = 1 + getSkillLv('mythic_spark') * 0.25;
      wUR = Math.max(0.2, (q - 70) * 0.085 * mythicBoost * (realm >= 4 ? 1.45 : 0.7));
    }

    if (q >= 135) wN = 0;
    if (q >= 190) wR = 0;

    const total = wN + wR + wSR + wSSR + wUR;
    return {
      N:   +(wN / total * 100).toFixed(1),
      R:   +(wR / total * 100).toFixed(1),
      SR:  +(wSR / total * 100).toFixed(1),
      SSR: +(wSSR / total * 100).toFixed(1),
      UR:  +(wUR / total * 100).toFixed(1),
    };
  }

  function rollRarityFromOdds(odds) {
    let r = Math.random() * 100;
    for (const code of RARITY_ORDER) {
      r -= odds[code];
      if (r <= 0) return code;
    }
    return 'SR';
  }

  function getBaseForgeQualityScore() {
    const prim = MATERIALS[selectedPrimaryMat] || MATERIALS.copper_ore;
    const sec = MATERIALS[selectedSecondaryMat] || MATERIALS.oak_wood;
    const cat = selectedCatalystMat !== 'none' ? MATERIALS[selectedCatalystMat] : null;
    const furnaceBonus = (state.upgrades.furnace - 1) * 7;
    const skillBonus = getSkillLv('forge_heat') * 5;
    const achBonus = Math.floor(getAchievementPoints() / 10);
    return (prim.qualityBonus || 0) + (sec.qualityBonus || 0) + (cat ? cat.qualityBonus : 0) + furnaceBonus + skillBonus + achBonus;
  }

  // ---- Market Pricing ----
  function rollMarketPrices() {
    const prices = {};
    Object.values(MATERIALS).forEach((m) => {
      if (!m.shopBuyable) return;
      const roll = Math.random();
      let mult = 1.0, tag = 'normal';
      if (roll < 0.28) { mult = rand(0.74, 0.86); tag = 'discount'; }
      else if (roll > 0.82) { mult = rand(1.12, 1.24); tag = 'surge'; }
      else { mult = rand(0.95, 1.05); }
      prices[m.id] = { price: Math.max(5, Math.round(m.basePrice * mult)), tag };
    });
    state.marketPrices = prices;
  }

  // ---- Customers & Guild Bounties ----
  function getCustomerBudgetCap() {
    const realm = getRealmObj();
    if (realm.id >= 5) return 9999999;
    return Math.round(realm.customerBudgetCap * (1 + (state.upgrades.counter - 1) * 0.14));
  }

  function generateCustomers() {
    const shuffled = [...CUSTOMER_ARCHETYPES].sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, 3);
    const counterLv = state.upgrades.counter || 1;

    state.customers = chosen.map((arch, idx) => {
      const wantCat = arch.prefCat === 'all' ? (Math.random() > 0.5 ? 'weapon' : 'armor') : arch.prefCat;
      const wantTag = pick(arch.prefTags);
      let minRarity = 'N';
      if (state.realm >= 2 && (arch.id === 'noble' || Math.random() < 0.45)) minRarity = 'R';
      if (state.realm >= 3 && (arch.id === 'noble' || Math.random() < 0.35)) minRarity = 'SR';
      const wantEnhance = state.realm >= 2 && Math.random() < 0.35 ? randInt(1, Math.min(4, state.realm)) : 0;
      const baseBonus = +(1.26 + (counterLv - 1) * 0.04 + (minRarity === 'SR' ? 0.22 : minRarity === 'R' ? 0.10 : 0) + Math.random() * 0.14).toFixed(2);

      return {
        uid: 'cust_' + Date.now() + '_' + idx,
        archetypeId: arch.id, name: arch.name, role: arch.role,
        sprite: arch.sprite, img: arch.img, quote: pick(arch.quotes),
        wantCat, wantTag, minRarity, wantEnhance,
        offerMult: baseBonus, haggleCount: 0, patience: 100,
      };
    });
    WorkshopCanvas.syncState(state);
  }

  function evaluateCustomerOffer(customer, item) {
    if (!item) return { matches: false, price: 0, capped: false, mult: customer.offerMult, checks: {} };
    const recipe = getRecipe(item.recipeId);
    const catOk = recipe.category === customer.wantCat;
    const rarOk = RARITIES[item.rarity].order >= RARITIES[customer.minRarity].order;
    const tagOk = (item.affixes || []).some((af) => {
      const d = getAffixDef(af.id);
      return d && d.tag === customer.wantTag;
    });
    const enhOk = customer.wantEnhance === 0 || item.level >= customer.wantEnhance;

    const coreMatch = catOk && rarOk;
    let finalMult = customer.offerMult;
    if (tagOk) finalMult += 0.30;
    if (customer.wantEnhance > 0 && enhOk) finalMult += 0.18;
    if (item.gemId) finalMult += 0.12;

    const rawPrice = Math.round(item.value * finalMult);
    const cap = getCustomerBudgetCap();
    const price = Math.min(rawPrice, cap);
    return {
      matches: coreMatch, price, capped: rawPrice > cap,
      mult: +finalMult.toFixed(2), checks: { catOk, rarOk, tagOk, enhOk }
    };
  }

  function makeOneBounty(idx) {
    const r = state.realm;
    const subCats = ['sword', 'mage', 'bow', 'stab', 'knife', 'helmet', 'chest', 'shield', 'gauntlet', 'boots', 'cloak'];
    const wantSub = pick(subCats);
    const subLabel = (RECIPE_SUBCATS.find((s) => s.id === wantSub) || { label: wantSub }).label.replace(/\(\d+\)/, '');
    const minRarity = r >= 4 ? pick(['SR', 'SSR']) : r >= 3 ? 'SR' : r >= 2 ? pick(['R', 'SR']) : pick(['N', 'R']);
    const wantElem = Math.random() < 0.65 ? pick(['金', '木', '水', '火', '土', '光', '暗', ...(r >= 3 ? ['时', '空', '运'] : [])]) : null;
    const wantEnh = r >= 3 && Math.random() < 0.45 ? randInt(2, Math.min(5, r + 1)) : (r >= 2 && Math.random() < 0.4 ? 1 : 0);

    const tierScale = r * 1.15 + (RARITIES[minRarity].order - 1) * 0.9 + (wantElem ? 0.5 : 0) + wantEnh * 0.35;
    const rewardGold = Math.round(240 * tierScale * rand(0.9, 1.15));
    const rewardGems = Math.max(1, Math.round(1 + (RARITIES[minRarity].order - 1) * 0.8 + (r >= 3 ? 1 : 0)));
    const rewardDust = Math.round(5 + tierScale * 2.5);
    const rewardXp = Math.round(65 + tierScale * 38);

    const sponsors = ['王城骑士团', '星塔大议会', '矮人矿业行会', '精灵翡翠卫队', '皇家财政大臣'];
    return {
      id: 'bty_' + Date.now().toString(36) + '_' + idx + '_' + randInt(10, 99),
      sponsor: pick(sponsors),
      wantSub, subLabel, minRarity, wantElem, wantEnh,
      rewardGold, rewardGems, rewardDust, rewardXp,
    };
  }

  function ensureBounties() {
    if (!state.bounties) state.bounties = [];
    while (state.bounties.length < 3) {
      state.bounties.push(makeOneBounty(state.bounties.length));
    }
  }

  function checkBountyMatch(b, item) {
    if (!item) return { ok: false };
    const rec = getRecipe(item.recipeId);
    const subOk = rec.subCat === b.wantSub;
    const rarOk = RARITIES[item.rarity].order >= RARITIES[b.minRarity].order;
    const elemOk = !b.wantElem || (item.affixes || []).some((a) => {
      const d = getAffixDef(a.id);
      return d && d.tag === b.wantElem;
    }) || (item.gemId && MATERIALS[item.gemId] && MATERIALS[item.gemId].elemTag === b.wantElem);
    const enhOk = item.level >= b.wantEnh;
    return { ok: subOk && rarOk && elemOk && enhOk, subOk, rarOk, elemOk, enhOk };
  }

  function deliverBounty(bountyId) {
    const item = getSelectedItem();
    if (!item) { showToast('请先在左侧仓库选中一件符合条件的装备！', 'error'); return; }
    if (isItemProtected(item)) {
      SFX.fail(); showToast('该装备已锁定、镇店展示或穿戴出战，无法交付！', 'error'); return;
    }
    const idx = state.bounties.findIndex((b) => b.id === bountyId);
    if (idx < 0) return;
    const b = state.bounties[idx];
    if (!checkBountyMatch(b, item).ok) {
      SFX.fail(); showToast('选中装备未满足该悬赏的全部要求！', 'error'); return;
    }

    const mult = 1 + getSkillLv('bounty_master') * 0.10;
    const goldGain = Math.round(b.rewardGold * mult);
    const xpGain = Math.round(b.rewardXp * mult);

    state.inventory = state.inventory.filter((i) => i.id !== item.id);
    if (selectedItemId === item.id) selectedItemId = state.inventory[0] ? state.inventory[0].id : null;

    state.gold += goldGain;
    state.gems += b.rewardGems;
    state.dust += b.rewardDust;
    state.stats.bountiesDone += 1;
    state.stats.sold += 1;
    state.stats.earnedGold += goldGain;
    addXp(xpGain);

    state.bounties.splice(idx, 1);
    ensureBounties();

    SFX.upgrade();
    WorkshopCanvas.triggerSale(`悬赏 +${goldGain}G`);
    showToast(`完成【${b.sponsor}】悬赏！获 ${goldGain}G + ${b.rewardGems}星钻 + ${b.rewardDust}附魔尘 + ${xpGain}XP！`, 'ssr');
    logActivity(`圆满交付王室悬赏，获 ${goldGain}G 与 ${b.rewardGems} 星钻！`);
    saveGame(true);
    renderAll();
  }

  // =====================================================
  // FORGING FLOW
  // =====================================================

  function canForgeSelected() {
    const recipe = getRecipe(selectedRecipeId);
    if (!recipe || !state.unlockedRecipes[recipe.id]) return { ok: false, reason: '未解锁图纸' };
    if (state.inventory.length >= getMaxInventory()) return { ok: false, reason: '装备仓库已满！请先售卖或扩建' };
    if (state.gold < recipe.forgeGold) return { ok: false, reason: `金币不足 (需 ${recipe.forgeGold}G)` };
    if ((state.materials[selectedPrimaryMat] || 0) < recipe.primaryNeed) return { ok: false, reason: '主锻造材料不足' };
    if ((state.materials[selectedSecondaryMat] || 0) < recipe.secondaryNeed) return { ok: false, reason: '辅材不足' };
    if (selectedCatalystMat !== 'none' && (state.materials[selectedCatalystMat] || 0) < 1) return { ok: false, reason: '催化剂不足' };
    return { ok: true };
  }

  function startForge() {
    if (forgeSession) return;
    const check = canForgeSelected();
    if (!check.ok) { SFX.fail(); showToast(check.reason, 'error'); return; }

    const recipe = getRecipe(selectedRecipeId);
    state.gold -= recipe.forgeGold;

    const saveChance = getSkillLv('mat_saver') * 0.07;
    if (saveChance > 0 && Math.random() < saveChance) {
      showToast(`触发技能【巧夺天工】！免消耗 ${MATERIALS[selectedPrimaryMat].name} ×${recipe.primaryNeed}！`, 'ssr');
    } else {
      state.materials[selectedPrimaryMat] -= recipe.primaryNeed;
    }

    state.materials[selectedSecondaryMat] -= recipe.secondaryNeed;
    const usedCatalyst = selectedCatalystMat !== 'none' ? selectedCatalystMat : null;
    if (usedCatalyst) {
      state.materials[usedCatalyst] -= 1;
      if (state.materials[usedCatalyst] <= 0) selectedCatalystMat = 'none';
    }

    const baseScore = getBaseForgeQualityScore();
    if ($('chk-auto-forge').checked) {
      const eyeBonus = getSkillLv('golden_zone') * 3;
      let strikeScore = 0, perfCount = 0;
      for (let i = 0; i < 3; i++) {
        const r = Math.random();
        if (r < 0.22 + getSkillLv('golden_zone') * 0.04) { strikeScore += 26 + eyeBonus; perfCount++; }
        else if (r < 0.70) strikeScore += 16;
        else strikeScore += 9;
      }
      if (perfCount === 3) state.stats.triplePerfect += 1;
      SFX.hammer(perfCount > 0 ? 'perfect' : 'great');
      WorkshopCanvas.triggerHammer(perfCount > 0 ? 'perfect' : 'great', '快速锻造!');
      finalizeForge(recipe, selectedPrimaryMat, selectedSecondaryMat, usedCatalyst, baseScore + strikeScore, strikeScore);
      return;
    }

    const eyeLv = getSkillLv('golden_zone');
    const perfectHalf = 4 + eyeLv * 1.1;
    const zp = $('zone-perfect');
    if (zp) { zp.style.left = `${50 - perfectHalf}%`; zp.style.width = `${perfectHalf * 2}%`; }

    SFX.click();
    forgeSession = {
      recipe, primaryMat: selectedPrimaryMat, secondaryMat: selectedSecondaryMat,
      catalystMat: usedCatalyst, baseScore, strikeScore: 0, strikeCount: 0,
      perfectCount: 0, cursorPos: 0, cursorDir: 1, speed: 1.55, perfectHalf, rafId: null,
    };

    $('forge-minigame-overlay').classList.remove('hidden');
    if (window.innerWidth <= 1080) $('workshop-canvas').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('mini-strike-num').textContent = '1';
    $('mini-quality-score').textContent = `品质分: ${baseScore}`;
    $('mini-feedback').textContent = '瞄准金色中心按下空格或按钮!';
    renderHUD();
    renderForgeTab();
    runMinigameLoop();
  }

  function runMinigameLoop() {
    if (!forgeSession) return;
    forgeSession.cursorPos += forgeSession.cursorDir * forgeSession.speed;
    if (forgeSession.cursorPos >= 100) { forgeSession.cursorPos = 100; forgeSession.cursorDir = -1; }
    else if (forgeSession.cursorPos <= 0) { forgeSession.cursorPos = 0; forgeSession.cursorDir = 1; }
    const cursorEl = $('timing-cursor');
    if (cursorEl) cursorEl.style.left = `${forgeSession.cursorPos}%`;
    forgeSession.rafId = requestAnimationFrame(runMinigameLoop);
  }

  function handleHammerStrike() {
    if (!forgeSession) return;
    const dist = Math.abs(forgeSession.cursorPos - 50);
    const eyeBonus = getSkillLv('golden_zone') * 3;
    let add = 4, grade = 'miss', label = '偏斜 +4', fb = '力道偏了 (+4)';

    if (dist <= forgeSession.perfectHalf + 1) {
      add = 26 + eyeBonus; grade = 'perfect'; label = `PERFECT! +${add}`; fb = `神匠暴击!! 品质分 +${add}`;
      forgeSession.perfectCount += 1;
    } else if (dist <= 15) {
      add = 16; grade = 'great'; label = 'GREAT! +16'; fb = '极佳火候! 品质分 +16';
    } else if (dist <= 28) {
      add = 9; grade = 'good'; label = 'GOOD +9'; fb = '稳定敲击 (+9)';
    }

    forgeSession.strikeScore += add;
    forgeSession.strikeCount += 1;
    forgeSession.speed += 0.30;

    SFX.hammer(grade);
    WorkshopCanvas.triggerHammer(grade, label);
    $('mini-feedback').textContent = fb;
    $('mini-quality-score').textContent = `品质分: ${forgeSession.baseScore + forgeSession.strikeScore}`;

    if (forgeSession.strikeCount >= 3) {
      cancelAnimationFrame(forgeSession.rafId);
      const finished = forgeSession;
      forgeSession = null;
      if (finished.perfectCount === 3) state.stats.triplePerfect += 1;
      setTimeout(() => {
        $('forge-minigame-overlay').classList.add('hidden');
        finalizeForge(finished.recipe, finished.primaryMat, finished.secondaryMat, finished.catalystMat, finished.baseScore + finished.strikeScore, finished.strikeScore);
      }, 280);
    } else {
      $('mini-strike-num').textContent = String(forgeSession.strikeCount + 1);
    }
  }

  function createForgedEquipment(recipe, primId, secId, catId, totalScore, strikeScore) {
    const odds = computeRarityOdds(totalScore);
    const rarity = rollRarityFromOdds(odds);
    const prim = MATERIALS[primId];
    const cat = catId ? MATERIALS[catId] : null;

    const maxSlots = getMaxAffixSlots(rarity);
    let initAffixCount = rarity === 'N' ? (Math.random() < 0.45 ? 1 : 0)
      : rarity === 'R' ? 1 : rarity === 'SR' ? 2 : rarity === 'SSR' ? 3 : 4;
    if (cat && cat.bonusAffix) initAffixCount += cat.bonusAffix;
    initAffixCount = Math.min(maxSlots, initAffixCount);

    const affixes = [];
    const minTier = rarity === 'UR' ? 'A' : rarity === 'SSR' ? 'B' : 'C';
    for (let i = 0; i < initAffixCount; i++) {
      affixes.push(rollRandomAffix(recipe.category, affixes.map((a) => a.id), minTier, totalScore * 0.35));
    }

    const gradeLabel = strikeScore >= 70 ? '神匠天工' : strikeScore >= 48 ? '炉火纯青' : strikeScore >= 28 ? '稳健锻打' : '初学乍练';
    const item = {
      id: uid(),
      recipeId: recipe.id,
      name: `${prim.prefix}${recipe.name}`,
      primaryMatId: primId,
      secondaryMatId: secId,
      catalystMatId: catId || null,
      rarity, level: 0, blessing: 0,
      affixes, gemId: null,
      locked: rarity === 'SSR' || rarity === 'UR',
      showcased: false,
      forgedDay: state.day,
      strikeGrade: gradeLabel,
      createdAt: Date.now(),
    };
    recalcItem(item);
    recordSynergyStats(item);
    return item;
  }

  function finalizeForge(recipe, primId, secId, catId, totalScore, strikeScore) {
    const item = createForgedEquipment(recipe, primId, secId, catId, totalScore, strikeScore);
    state.inventory.unshift(item);
    selectedItemId = item.id;

    state.stats.forged += 1;
    if (item.rarity === 'SR') state.stats.srCrafted += 1;
    if (item.rarity === 'SSR') state.stats.ssrCrafted += 1;
    if (item.rarity === 'UR') state.stats.urCrafted += 1;

    const twinChance = getSkillLv('twin_forge') * 0.05;
    let twinCrafted = false;
    if (twinChance > 0 && state.inventory.length < getMaxInventory() && Math.random() < twinChance) {
      const twin = createForgedEquipment(recipe, primId, secId, catId, totalScore, strikeScore);
      state.inventory.unshift(twin);
      state.stats.forged += 1;
      state.stats.twinTriggered += 1;
      twinCrafted = true;
      showToast(`触发神技【双生神兵】！一炉双器额外产出 [${twin.rarity}] ${twin.name}！`, 'ssr');
    }

    const prevCodex = state.codex[recipe.id];
    const isFirstCodex = !prevCodex;
    if (!prevCodex || RARITIES[item.rarity].order > RARITIES[prevCodex.highestRarity].order) {
      state.codex[recipe.id] = { highestRarity: item.rarity, count: (prevCodex ? prevCodex.count : 0) + 1 };
    } else {
      prevCodex.count += 1;
    }

    const xpGain = RARITIES[item.rarity].forgeXp + (isFirstCodex ? 30 : 0);
    addXp(xpGain);

    SFX.forgeComplete(item.rarity);
    WorkshopCanvas.syncState(state);
    if (item.rarity === 'SSR' || item.rarity === 'UR') WorkshopCanvas.triggerEnchant('#ffcf40', `${item.rarity} 神装出世!`);
    logActivity(`锻造出【${RARITIES[item.rarity].name} ${item.rarity}】${item.name}（估价 ${item.value}G，经验 +${xpGain}${twinCrafted ? '，双生神兵!' : ''}）！`);

    showForgeResultModal(item, strikeScore);
    saveGame(true);
    renderAll();
  }

  function showForgeResultModal(item, strikeScore) {
    const rar = RARITIES[item.rarity];
    $('forge-result-banner').textContent =
      item.rarity === 'UR' ? '★ 神话降临！传世神兵 ★'
      : item.rarity === 'SSR' ? '✦ 传说神装锻成！ ✦'
      : item.rarity === 'SR' ? '◆ 史诗精品出炉！ ◆' : '锻造完成！';

    const recipe = getRecipe(item.recipeId);
    Sprites.drawArtToCanvas($('result-item-canvas'), getItemArtUrl(item), recipe.sprite, item.palette, item.aura);

    const badge = $('result-rarity-badge');
    badge.className = `rarity-pill pill-${rar.css}`;
    badge.textContent = `${rar.code} ${rar.name}`;

    const nameEl = $('result-item-name');
    nameEl.className = `txt-${rar.css}`;
    nameEl.textContent = item.name;
    $('result-strike-grade').textContent = `火候评价: ${item.strikeGrade} (${strikeScore}分)`;
    $('result-stats').innerHTML = renderStatChipsHtml(item.stats);

    const synEl = $('result-synergy');
    if (item.synergies && item.synergies.length > 0) {
      synEl.classList.remove('hidden');
      synEl.innerHTML = item.synergies.map((s) => `<span class="synergy-pill">✦ 共鸣: ${s.name}</span>`).join('');
    } else synEl.classList.add('hidden');

    if (item.affixes.length === 0) {
      $('result-affixes').innerHTML = '<div class="affix-empty-slot">暂无初始词条 — 点击【立刻去附魔】铭刻元素属性！</div>';
    } else {
      $('result-affixes').innerHTML = item.affixes.map((af) => {
        const d = getAffixDef(af.id);
        return `<div class="affix-row"><div class="affix-row-left">
          <span class="tier-badge tier-${af.tier}">${af.tier}</span>${elemBadgeHtml(d.tag)}
          <span class="affix-name">${d.name}</span><span class="affix-desc">${d.desc(af.val)}</span>
        </div></div>`;
      }).join('');
    }
    $('result-item-val').textContent = `${item.value}G`;
    $('modal-forge-result').classList.remove('hidden');
  }

  // =====================================================
  // WEAPON SHOWCASE COLLECTOR CARD MODAL
  // =====================================================

  function openInspectModal(itemId) {
    const item = state.inventory.find((i) => i.id === itemId);
    if (!item) return;
    inspectItemId = item.id;
    selectedItemId = item.id;
    renderInspectModal();
    $('modal-inspect').classList.remove('hidden');
    SFX.click();
  }

  function renderInspectModal() {
    const item = state.inventory.find((i) => i.id === inspectItemId);
    if (!item) { $('modal-inspect').classList.add('hidden'); return; }

    const recipe = getRecipe(item.recipeId);
    const rar = RARITIES[item.rarity];
    const prim = MATERIALS[item.primaryMatId] || MATERIALS.copper_ore;
    const sec = MATERIALS[item.secondaryMatId] || MATERIALS.oak_wood;
    const cat = item.catalystMatId ? MATERIALS[item.catalystMatId] : null;
    const equipped = isItemEquipped(item.id);

    const cardBox = $('inspect-card-box');
    cardBox.className = `modal-box inspect-modal pixel-panel rarity-${rar.css}`;

    const pill = $('insp-rarity-pill');
    pill.className = `rarity-pill pill-${rar.css}`;
    pill.textContent = `${rar.code} ${rar.name}`;

    const titleEl = $('insp-title');
    titleEl.className = `txt-${rar.css}`;
    titleEl.textContent = `${item.name}${item.level > 0 ? ` +${item.level}` : ''}`;

    const artFrame = $('insp-art-frame');
    artFrame.className = `insp-art-frame rarity-${rar.css} ${item.aura ? `aura-${item.aura}` : ''}`;
    Sprites.drawArtToCanvas($('insp-art-canvas'), getItemArtUrl(item), recipe.sprite, item.palette, item.aura);

    $('insp-rename-input').value = item.name;
    $('insp-lore').textContent = recipe.desc;
    $('insp-chronicle').innerHTML = `
      <div>铸造履历：第 <b>${item.forgedDay || 1}</b> 天 · 评价【${item.strikeGrade || '精工'}】</div>
      <div>材质配方：${prim.name} + ${sec.name}${cat ? ` + ${cat.name}` : ''}</div>
      <div>装备部位：${recipe.category === 'weapon' ? '武器' : '防具'} · ${(RECIPE_SUBCATS.find((s) => s.id === recipe.subCat) || {}).label || ''}</div>
    `;

    $('insp-power').textContent = item.power.toLocaleString();
    $('insp-value').textContent = `${item.value.toLocaleString()}G`;
    $('insp-meta').textContent = `+${item.level} · ${item.affixes.length}/${getMaxAffixSlots(item.rarity)}`;

    // 4 Stat Progress Bars
    const bars = [
      { label: '攻击 ATK', val: item.stats.atk, max: 600, col: '#ff5964' },
      { label: '防御 DEF', val: item.stats.def, max: 600, col: '#4de6d9' },
      { label: '生命 HP',  val: item.stats.hp,  max: 1800, col: '#69df6e' },
      { label: '暴击 CRT', val: item.stats.crit, max: 100, col: '#ffcf40', unit: '%' },
    ];
    $('insp-stat-bars').innerHTML = bars.map((b) => {
      const pct = clamp(b.val / b.max * 100, b.val > 0 ? 4 : 0, 100);
      return `<div class="stat-bar-row">
        <span style="color:${b.col};font-weight:700;">${b.label}</span>
        <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${pct}%;background:${b.col};"></div></div>
        <span class="pixel-num" style="text-align:right;">${b.val}${b.unit || ''}</span>
      </div>`;
    }).join('');

    const synBox = $('insp-synergy-box');
    if (item.synergies && item.synergies.length > 0) {
      synBox.classList.remove('hidden');
      synBox.innerHTML = item.synergies.map((s) => `<span class="synergy-pill">✦ ${s.name} (+${Math.round(s.powerBonus*100)}%战力/+${Math.round(s.valBonus*100)}%估值)</span>`).join('');
    } else synBox.classList.add('hidden');

    if (item.affixes.length === 0) {
      $('insp-affix-list').innerHTML = '<div class="affix-empty-slot">尚未铭刻属性词条</div>';
    } else {
      $('insp-affix-list').innerHTML = item.affixes.map((af) => {
        const d = getAffixDef(af.id);
        return `<div class="affix-row"><div class="affix-row-left">
          <span class="tier-badge tier-${af.tier}">${af.tier}</span>${elemBadgeHtml(d.tag)}
          <span class="affix-name">${d.name}</span><span class="affix-desc">${d.desc(af.val)}</span>
        </div></div>`;
      }).join('');
    }

    const gemLine = $('insp-gem-line');
    if (item.gemId && MATERIALS[item.gemId]) {
      const g = MATERIALS[item.gemId];
      gemLine.classList.remove('hidden');
      gemLine.innerHTML = `◆ 镶嵌宝石：<b>${g.name} [${g.auraName}]</b> — ${g.desc}`;
    } else gemLine.classList.add('hidden');

    $('btn-insp-showcase').textContent = item.showcased ? '★ 移出镇店之宝' : `★ 设为镇店之宝 (${getShowcaseCount()}/6)`;
    $('btn-insp-equip').textContent = equipped ? '⚔ 从勇者身上卸下' : '⚔ 给勇者穿戴出战';
    $('btn-insp-lock').textContent = item.locked ? '已锁定 (点此解锁)' : '锁定保护';
  }

  function toggleShowcase(itemId) {
    const item = state.inventory.find((i) => i.id === itemId);
    if (!item) return;
    if (item.showcased) {
      item.showcased = false;
      showToast(`已将 ${item.name} 移出镇店展示厅。`);
    } else {
      if (getShowcaseCount() >= 6) {
        SFX.fail(); showToast('镇店展示厅最多摆放 6 件藏品！请先移出一件。', 'error'); return;
      }
      item.showcased = true;
      item.locked = true;
      SFX.upgrade();
      showToast(`★ ${item.name} 入驻镇店之宝展示厅！全店装备估值 +2%！`, 'ssr');
    }
    state.inventory.forEach(recalcItem);
    saveGame(true);
    renderInspectModal();
    renderAll();
  }

  function toggleEquipHero(itemId) {
    const item = state.inventory.find((i) => i.id === itemId);
    if (!item) return;
    const recipe = getRecipe(item.recipeId);
    const slot = recipe.equipSlot || (recipe.category === 'weapon' ? 'weapon' : recipe.subCat);
    if (state.heroEquip[slot] === item.id) {
      state.heroEquip[slot] = null;
      showToast(`勇者卸下了 ${item.name}。`);
    } else {
      state.heroEquip[slot] = item.id;
      SFX.upgrade();
      showToast(`勇者穿戴了【${item.name}】出战远征！`, 'success');
    }
    saveGame(true);
    if (inspectItemId === item.id) renderInspectModal();
    renderAll();
  }

  // =====================================================
  // ENCHANTING, STRENGTHENING, REFORGING & GEM INFUSION
  // =====================================================

  function getSelectedItem() {
    return selectedItemId ? (state.inventory.find((i) => i.id === selectedItemId) || null) : null;
  }

  function getEnchantDustCost(baseDust) {
    return Math.max(1, baseDust - (getSkillLv('dust_alchemy') >= 3 ? 1 : 0));
  }

  function trySpendDust(cost) {
    const freeChance = getSkillLv('dust_alchemy') * 0.10;
    if (freeChance > 0 && Math.random() < freeChance) {
      showToast('触发技能【粉尘炼金】！本次免消耗附魔尘！', 'success');
      return;
    }
    state.dust -= cost;
  }

  function handleAddAffix() {
    const item = getSelectedItem();
    if (!item) return;
    const maxSlots = getMaxAffixSlots(item.rarity);
    if (item.affixes.length >= maxSlots) {
      SFX.fail(); showToast('属性槽位已满！可洗练词条或升级铁砧/【星纹扩槽】。', 'error'); return;
    }

    const runeChoice = $('enchant-rune-select').value;
    const dustCost = getEnchantDustCost(2 + item.affixes.length);
    const goldCost = 30 + item.affixes.length * 25;
    if (state.dust < dustCost) { SFX.fail(); showToast(`附魔尘不足！需要 ${dustCost} 份。`, 'error'); return; }
    if (state.gold < goldCost) { SFX.fail(); showToast(`金币不足！需要 ${goldCost}G。`, 'error'); return; }

    let newAffix = null;
    const recipe = getRecipe(item.recipeId);
    const existingIds = item.affixes.map((a) => a.id);

    if (runeChoice !== 'random') {
      const runeMat = MATERIALS[runeChoice];
      if (!runeMat || (state.materials[runeChoice] || 0) < 1) { SFX.fail(); showToast('定向符文不足！', 'error'); return; }
      if (existingIds.includes(runeMat.affixId)) { SFX.fail(); showToast('装备已有该元素词条！', 'error'); return; }
      state.materials[runeChoice] -= 1;
      newAffix = createAffixInstance(getAffixDef(runeMat.affixId), rollTier(runeMat.minTier || 'B', 20));
    } else {
      newAffix = rollRandomAffix(recipe.category, existingIds, 'C', (state.upgrades.anvil - 1) * 8);
    }

    trySpendDust(dustCost);
    state.gold -= goldCost;
    const prevSynCount = (item.synergies || []).length;
    item.affixes.push(newAffix);
    recalcItem(item);
    recordSynergyStats(item);
    state.stats.enchants += 1;
    addXp(10);

    const d = getAffixDef(newAffix.id);
    const newSyn = item.synergies.length > prevSynCount;
    SFX.enchant();
    WorkshopCanvas.triggerEnchant(ELEMENTS[d.tag] ? ELEMENTS[d.tag].color : '#c576ff', newSyn ? '触发元素共鸣!' : `+${d.name}[${newAffix.tier}]`);
    showToast(newSyn ? `激活元素共鸣【${item.synergies[item.synergies.length - 1].name}】！估值 ${item.value}G！` : `新增 [${newAffix.tier}·${d.tag}] ${d.name}！`, newSyn ? 'ssr' : 'success');
    saveGame(true);
    renderAll();
  }

  function getStrengthenInfo(item) {
    const lv = item.level;
    const baseRates = [100, 90, 80, 68, 56, 44, 34, 25, 18, 12];
    const anvilBonus = (state.upgrades.anvil - 1) * 3;
    const skillBonus = getSkillLv('steady_hand') * 3;
    const useCharm = $('chk-use-charm') && $('chk-use-charm').checked && (state.materials.bless_charm || 0) > 0;
    let rate = (baseRates[lv] || 12) + anvilBonus + skillBonus + (useCharm ? 25 : 0);
    if (item.blessing >= 100) rate = 100;
    rate = clamp(rate, 5, 100);
    const goldCost = Math.round(35 + lv * 45 + Math.pow(lv, 2) * 18);
    const dustCost = getEnchantDustCost(1 + Math.floor(lv / 2) + (lv >= 6 ? 1 : 0));
    return { rate, goldCost, dustCost, useCharm };
  }

  function handleStrengthen() {
    const item = getSelectedItem();
    if (!item || item.level >= 10) return;
    const info = getStrengthenInfo(item);
    if (state.gold < info.goldCost) { SFX.fail(); showToast(`金币不足！需要 ${info.goldCost}G`, 'error'); return; }
    if (state.dust < info.dustCost) { SFX.fail(); showToast(`附魔尘不足！需要 ${info.dustCost} 份`, 'error'); return; }

    state.gold -= info.goldCost;
    trySpendDust(info.dustCost);
    if (info.useCharm) state.materials.bless_charm -= 1;

    if (Math.random() * 100 < info.rate) {
      item.level += 1;
      item.blessing = 0;
      recalcItem(item);
      state.stats.enchants += 1;
      state.stats.maxEnhLevel = Math.max(state.stats.maxEnhLevel, item.level);
      addXp(12 + item.level * 4);
      SFX.upgrade();
      WorkshopCanvas.triggerHammer('perfect', `强化 +${item.level}!`);
      showToast(`强化成功！${item.name} 升至 +${item.level}（估价 ${item.value}G）`, 'success');
    } else {
      const blessAdd = 22 + getSkillLv('steady_hand') * 5;
      item.blessing = Math.min(100, (item.blessing || 0) + blessAdd);
      addXp(5);
      SFX.fail();
      WorkshopCanvas.triggerHammer('miss', '强化失败');
      showToast(`强化未成功，装备无损！祝福值 +${blessAdd}%（${item.blessing}%）`, 'error');
    }
    saveGame(true);
    renderAll();
  }

  function handleReforge() {
    const item = getSelectedItem();
    if (!item || item.affixes.length === 0) return;
    const unlockedCount = item.affixes.filter((a) => !a.locked).length;
    if (unlockedCount === 0) { SFX.fail(); showToast('所有词条都被锁定了！', 'error'); return; }
    const lockedCount = item.affixes.length - unlockedCount;
    const dustCost = getEnchantDustCost(2 + lockedCount * 2);
    const goldCost = 45 + lockedCount * 40;
    if (state.dust < dustCost || state.gold < goldCost) {
      SFX.fail(); showToast(`洗练需要 ${dustCost} 附魔尘 + ${goldCost}G`, 'error'); return;
    }
    trySpendDust(dustCost);
    state.gold -= goldCost;

    const recipe = getRecipe(item.recipeId);
    const keptIds = item.affixes.filter((a) => a.locked).map((a) => a.id);
    const qualityBoost = (RARITIES[item.rarity].order - 1) * 7 + (state.upgrades.anvil - 1) * 8;
    item.affixes = item.affixes.map((af) => {
      if (af.locked) return af;
      const rolled = rollRandomAffix(recipe.category, keptIds, 'C', qualityBoost);
      keptIds.push(rolled.id);
      return rolled;
    });

    recalcItem(item);
    recordSynergyStats(item);
    state.stats.enchants += 1;
    addXp(9);
    SFX.enchant();
    const hasSS = item.affixes.some((a) => a.tier === 'SS' || a.tier === 'S');
    WorkshopCanvas.triggerEnchant(hasSS ? '#ffcf40' : '#4de6d9', hasSS ? '洗出极品词条!' : '词条重铸!');
    showToast(hasSS ? '神手洗练！出现 S/SS 级极品属性！' : '词条洗练完成！', hasSS ? 'ssr' : 'success');
    saveGame(true);
    renderAll();
  }

  function handleInfuseGem() {
    const item = getSelectedItem();
    if (!item) return;
    const gemId = $('infuse-gem-select').value;
    if (!gemId || !MATERIALS[gemId] || (state.materials[gemId] || 0) < 1) {
      SFX.fail(); showToast('背包暂无可镶嵌宝石！', 'error'); return;
    }
    state.materials[gemId] -= 1;
    item.gemId = gemId;
    recalcItem(item);
    recordSynergyStats(item);
    state.stats.enchants += 1;
    if (MATERIALS[gemId].rarity === 'UR') state.stats.urGemSocketed += 1;
    addXp(18);

    const gem = MATERIALS[gemId];
    SFX.upgrade();
    WorkshopCanvas.triggerEnchant(gem.palette[1], `${gem.auraName}!`);
    showToast(`镶嵌【${gem.name}】成功！估价升至 ${item.value}G！`, 'ssr');
    saveGame(true);
    renderAll();
  }

  // =====================================================
  // GACHA SYSTEM (Realm-Gated + Daily Gem Exchange Cap)
  // =====================================================

  function getNextGemExchangeCost() {
    return 300 + (state.dailyGemExchanges || 0) * 100;
  }

  function executeGacha(bannerId, count) {
    const banner = getBanner(bannerId);
    if (state.realm < banner.reqRealm) {
      SFX.fail();
      showToast(`需工坊晋升至【${getRealmObj(banner.reqRealm).name}】方可开启此卡池！`, 'error');
      return;
    }

    const cost = count === 10 ? banner.cost10 : banner.cost1;
    if (banner.currency === 'gold') {
      if (state.gold < cost) { SFX.fail(); showToast(`金币不足！需要 ${cost}G`, 'error'); return; }
      state.gold -= cost;
    } else {
      if (state.gems < cost) { SFX.fail(); showToast(`星钻不足！需要 ${cost} 星钻（完成悬赏/远征/成就可赚大量星钻）`, 'error'); return; }
      state.gems -= cost;
    }

    const pity = state.pity[banner.id] || (state.pity[banner.id] = { sr: 0, ssr: 0 });
    const luckBoost = getSkillLv('gacha_fortune') * 0.8;
    const results = [];

    for (let i = 0; i < count; i++) {
      pity.sr += 1;
      pity.ssr += 1;
      state.stats.gachaPulls += 1;

      let rarity = 'N';
      if (pity.ssr >= 40) {
        rarity = Math.random() < (banner.id === 'astral_banner' ? 0.30 : 0.16) ? 'UR' : 'SSR';
      } else if (pity.sr >= 10) {
        const r = Math.random() * 100;
        if (r < (banner.rates.UR || 0) + luckBoost * 0.35) rarity = 'UR';
        else if (r < (banner.rates.UR || 0) + (banner.rates.SSR || 0) + luckBoost) rarity = 'SSR';
        else rarity = 'SR';
      } else {
        const adjUR = (banner.rates.UR || 0) + luckBoost * 0.3;
        const adjSSR = (banner.rates.SSR || 0) + luckBoost * 0.7;
        let r = Math.random() * 100;
        if (r < adjUR) rarity = 'UR';
        else if (r < adjUR + adjSSR) rarity = 'SSR';
        else if (r < adjUR + adjSSR + (banner.rates.SR || 0)) rarity = 'SR';
        else if (r < adjUR + adjSSR + (banner.rates.SR || 0) + (banner.rates.R || 0)) rarity = 'R';
        else rarity = 'N';
      }

      if (RARITIES[rarity].order >= RARITIES.SR.order) pity.sr = 0;
      if (RARITIES[rarity].order >= RARITIES.SSR.order) pity.ssr = 0;

      const pool = banner.pools[rarity] || banner.pools.SR;
      results.push(grantGachaDrop(pick(pool), rarity));
    }

    addXp(count * 4);
    lastGachaAction = { bannerId, count };
    currentGachaCards = results;

    SFX.gachaPull();
    if (Math.max(...results.map((c) => RARITIES[c.rarity].order)) >= 4) {
      WorkshopCanvas.triggerEnchant('#ffcf40', '抽卡出金啦!!');
    }
    openGachaModal(banner, results);
    saveGame(true);
    renderAll();
  }

  function grantGachaDrop(drop, rarity) {
    if (drop.type === 'dust') {
      state.dust += drop.qty;
      return { rarity, title: `附魔粉尘 ×${drop.qty}`, sub: '附魔与强化材料', img: getMatArtUrl('enchant_dust_pack'), fallback: Sprites.getNamedIcon('enchant_dust', 3), revealed: false };
    }
    if (drop.type === 'recipe') {
      const rec = getRecipe(drop.id);
      if (state.unlockedRecipes[drop.id]) {
        const gemRefund = rarity === 'SSR' ? 3 : 1;
        const dustRefund = rarity === 'SSR' ? 10 : 5;
        state.gems += gemRefund;
        state.dust += dustRefund;
        return { rarity, title: `图纸:${rec.name}`, sub: `重复转化 → ${gemRefund}星钻 + ${dustRefund}尘`, img: Sprites.getRecipeImgUrl(rec.id), fallback: Sprites.renderMatrix('blueprint', null, null, 3), revealed: false };
      } else {
        state.unlockedRecipes[drop.id] = true;
        addXp(35);
        return { rarity, title: `新图纸:${rec.name}!`, sub: '已解锁奇幻典故图纸!', img: Sprites.getRecipeImgUrl(rec.id), fallback: Sprites.renderMatrix('blueprint', null, null, 3), revealed: false };
      }
    }
    const mat = MATERIALS[drop.id];
    state.materials[drop.id] = (state.materials[drop.id] || 0) + drop.qty;
    return { rarity, title: `${mat.name} ×${drop.qty}`, sub: roleLabel(mat.role), img: getMatArtUrl(drop.id), fallback: getMatFallbackUrl(drop.id), revealed: false };
  }

  function roleLabel(role) {
    return { primary: '主锻造神材', secondary: '锻造辅材', catalyst: '锻造催化剂', rune: '定向元素符文', gem: '元素觉醒宝石', consumable: '实用耗材' }[role] || '材料';
  }

  function openGachaModal(banner, cards) {
    $('gacha-modal-title').textContent = `${banner.name} — 召唤结果 (点击翻牌)`;
    const grid = $('gacha-cards-grid');
    grid.style.gridTemplateColumns = cards.length === 1 ? 'minmax(160px, 210px)' : '';
    grid.style.justifyContent = cards.length === 1 ? 'center' : '';
    renderGachaCards();
    $('modal-gacha').classList.remove('hidden');
    if (cards.length === 1) setTimeout(() => revealCardAt(0), 150);
  }

  function renderGachaCards() {
    const grid = $('gacha-cards-grid');
    const revBtn = $('btn-reveal-all');
    if (revBtn) revBtn.classList.toggle('hidden', currentGachaCards.every((c) => c.revealed));

    grid.innerHTML = currentGachaCards.map((c, idx) => {
      const rar = RARITIES[c.rarity];
      if (!c.revealed) {
        const glowClass = c.rarity === 'UR' ? 'glow-ur' : c.rarity === 'SSR' ? 'glow-ssr' : c.rarity === 'SR' ? 'glow-sr' : '';
        return `<div class="gacha-card unrevealed ${glowClass}" data-card-idx="${idx}">
          <img src="${Sprites.getNamedIcon('chest', 3)}" alt="?" />
          <div class="gacha-card-name">点击开启</div>
          <div class="gacha-card-sub">${c.rarity === 'UR' ? '七彩神光!' : c.rarity === 'SSR' ? '金色传说光!' : c.rarity === 'SR' ? '紫色星光' : '神秘包裹'}</div>
        </div>`;
      }
      return `<div class="gacha-card rarity-${rar.css}" data-card-idx="${idx}">
        <span class="rarity-pill pill-${rar.css}">${rar.code}</span>
        <img src="${c.img}" onerror="this.onerror=null;this.src='${c.fallback}'" alt="${c.title}" />
        <div class="gacha-card-name txt-${rar.css}">${c.title}</div>
        <div class="gacha-card-sub">${c.sub}</div>
      </div>`;
    }).join('');
    grid.querySelectorAll('.gacha-card').forEach((el) => el.addEventListener('click', () => revealCardAt(Number(el.dataset.cardIdx))));
  }

  function revealCardAt(idx) {
    const c = currentGachaCards[idx];
    if (!c || c.revealed) return;
    c.revealed = true;
    SFX.gachaFlip(c.rarity);
    renderGachaCards();
  }

  function revealAllCards() {
    let best = 'N';
    currentGachaCards.forEach((c) => { c.revealed = true; if (RARITIES[c.rarity].order > RARITIES[best].order) best = c.rarity; });
    SFX.gachaFlip(best);
    renderGachaCards();
  }

  // =====================================================
  // MARKET, SELLING, HAGGLING & ROYAL AUCTION
  // =====================================================

  function buyMaterial(matId, qty) {
    const mat = MATERIALS[matId];
    const mp = state.marketPrices[matId];
    if (!mat || !mp) return;
    if ((mat.reqRealm || 1) > state.realm) {
      SFX.fail(); showToast(`需晋升至【${getRealmObj(mat.reqRealm).name}】才可采购此高阶材料！`, 'error'); return;
    }
    const totalCost = mp.price * qty;
    if (state.gold < totalCost) { SFX.fail(); showToast(`金币不足！需要 ${totalCost}G`, 'error'); return; }
    state.gold -= totalCost;
    if (mat.givesDust) { state.dust += mat.givesDust * qty; showToast(`购入 ${mat.givesDust * qty} 份附魔粉尘！`, 'success'); }
    else { state.materials[matId] = (state.materials[matId] || 0) + qty; showToast(`购入 ${mat.name} ×${qty} (-${totalCost}G)`, 'success'); }
    SFX.coin();
    saveGame(true);
    renderAll();
  }

  function sellItemToCustomer(customerUid) {
    const item = getSelectedItem();
    if (!item) { showToast('请先在左侧仓库选中装备！', 'error'); return; }
    if (isItemProtected(item)) {
      SFX.fail(); showToast('该装备已锁定、设为镇店之宝或由勇者穿戴出战，无法出售！', 'error'); return;
    }
    const custIdx = state.customers.findIndex((c) => c.uid === customerUid);
    if (custIdx < 0) return;
    const cust = state.customers[custIdx];
    const ev = evaluateCustomerOffer(cust, item);
    if (!ev.matches) { SFX.fail(); showToast(`该装备不符合 ${cust.name} 的要求。`, 'error'); return; }

    const xpGain = 16 + RARITIES[item.rarity].order * 12 + (ev.checks.tagOk ? 15 : 0);
    completeSale(item, ev.price, `${cust.name} 以 ${ev.mult}x 买下了 ${item.name}！`, xpGain);
    state.customers.splice(custIdx, 1);
    if (state.customers.length === 0) advanceDay(true);
    else WorkshopCanvas.syncState(state);
    saveGame(true);
    renderAll();
  }

  function haggleCustomer(customerUid) {
    const custIdx = state.customers.findIndex((c) => c.uid === customerUid);
    if (custIdx < 0) return;
    const cust = state.customers[custIdx];
    if (cust.haggleCount >= 3) { showToast(`${cust.name} 已开出最高心理价位！`, 'error'); return; }
    const tongueLv = getSkillLv('silver_tongue');
    const chance = clamp(0.72 - cust.haggleCount * 0.16 + tongueLv * 0.05, 0.22, 0.95);
    if (Math.random() < chance) {
      cust.offerMult = +(cust.offerMult + 0.15 + tongueLv * 0.03).toFixed(2);
      cust.haggleCount += 1;
      cust.patience = Math.max(15, cust.patience - 22);
      state.stats.haggleWins += 1;
      SFX.coin();
      showToast(`讨价还价成功！${cust.name} 报价升至 ${cust.offerMult}x！`, 'success');
    } else {
      cust.patience -= 42;
      SFX.fail();
      WorkshopCanvas.triggerHaggleFail();
      if (cust.patience <= 0) {
        showToast(`${cust.name} 失去耐心离开了！`, 'error');
        state.customers.splice(custIdx, 1);
        if (state.customers.length === 0) generateCustomers();
      } else showToast(`砍价被拒！剩余耐心 ${cust.patience}%`, 'error');
    }
    WorkshopCanvas.syncState(state);
    saveGame(true);
    renderAll();
  }

  function directSellSelected() {
    const item = getSelectedItem();
    if (!item) return;
    if (isItemProtected(item)) { SFX.fail(); showToast('该装备已锁定、镇店或出战，无法出售！', 'error'); return; }
    const cap = getCustomerBudgetCap();
    const earned = Math.min(item.value, cap);
    completeSale(item, earned, `向行商售出了 ${item.name}。`, 12 + RARITIES[item.rarity].order * 8);
    saveGame(true);
    renderAll();
  }

  function quickSellJunk() {
    const junk = state.inventory.filter((it) => !isItemProtected(it) && (it.rarity === 'N' || it.rarity === 'R'));
    if (junk.length === 0) { showToast('没有可清仓的未保护 N/R 装备。', 'error'); return; }
    let total = 0;
    junk.forEach((it) => { total += it.value; state.stats.sold += 1; state.stats.earnedGold += it.value; });
    state.inventory = state.inventory.filter((it) => !junk.includes(it));
    if (selectedItemId && !state.inventory.some((i) => i.id === selectedItemId)) {
      selectedItemId = state.inventory[0] ? state.inventory[0].id : null;
    }
    state.gold += total;
    addXp(junk.length * 8);
    SFX.coin();
    WorkshopCanvas.triggerSale(`+${total}G`);
    showToast(`一键清仓 ${junk.length} 件装备，获得 ${total}G！`, 'success');
    saveGame(true);
    renderAll();
  }

  function completeSale(item, earnedGold, msg, xpGain = 25) {
    state.inventory = state.inventory.filter((i) => i.id !== item.id);
    if (selectedItemId === item.id) selectedItemId = state.inventory[0] ? state.inventory[0].id : null;
    state.gold += earnedGold;
    state.stats.sold += 1;
    state.stats.earnedGold += earnedGold;

    let gemsEarned = 0;
    const hasLuck = (item.affixes || []).some((a) => a.id === 'elem_luck') || item.gemId === 'gem_luck';
    if (hasLuck && Math.random() < 0.65) {
      gemsEarned += item.gemId === 'gem_luck' ? 2 : 1;
      state.stats.luckGemDrops += 1;
    } else if (RARITIES[item.rarity].order >= 4 && Math.random() < 0.55) {
      gemsEarned += item.rarity === 'UR' ? 2 : 1;
    }

    let gemMsg = '';
    if (gemsEarned > 0) { state.gems += gemsEarned; gemMsg = ` 并爆出 +${gemsEarned} 星钻！`; }
    addXp(xpGain);
    SFX.coin();
    WorkshopCanvas.triggerSale(`+${earnedGold}G`);
    WorkshopCanvas.syncState(state);
    showToast(`成交 +${earnedGold}G${gemMsg} (+${xpGain}XP)`, 'success');
    logActivity(`${msg} 入账 +${earnedGold}G${gemMsg}`);
  }

  function advanceDay(silentIntro = false) {
    state.day += 1;
    state.stamina = state.maxStamina;
    state.dailyGemExchanges = 0;
    rollMarketPrices();
    generateCustomers();
    ensureBounties();

    const gifts = [];
    const appLv = state.upgrades.apprentice || 1;
    if (appLv >= 2) {
      const giftDust = (appLv - 1) * 2;
      const giftOre = appLv >= 7 ? 'valyrian_steel' : appLv >= 5 ? 'mithril_ore' : appLv >= 3 ? 'steel_ingot' : 'iron_ore';
      state.dust += giftDust;
      state.materials[giftOre] = (state.materials[giftOre] || 0) + 2;
      gifts.push(`${giftDust}尘 + ${MATERIALS[giftOre].name}×2`);
    }
    const fortuneLv = getSkillLv('gacha_fortune');
    if (fortuneLv > 0 && state.day % 2 === 0) {
      state.gems += fortuneLv;
      gifts.push(`鸿运星钻 +${fortuneLv}`);
    }
    if (gifts.length > 0) showToast(`第 ${state.day} 天：体力已回满！福利：${gifts.join('，')}`, 'success');
    else if (!silentIntro) showToast(`第 ${state.day} 天开始！体力已回满，客人与行情已刷新。`, 'success');
    SFX.click();
    saveGame(true);
    renderAll();
  }

  // ---- Royal Auction House (Unlocked at Realm 2!) ----
  function openAuctionModal(preselectItem = null) {
    if (!getRealmObj().auctionUnlocked) {
      SFX.fail();
      showToast('皇家拍卖行需晋升至二阶【王城精工街】解锁！请先在【工坊】查看晋升条件。', 'error');
      return;
    }
    const eligible = state.inventory.filter((it) => !isItemProtected(it) && RARITIES[it.rarity].order >= 3);
    const box = $('auction-content');
    if (eligible.length === 0) {
      box.innerHTML = `<div class="empty-state pixel-inset">
        <div class="empty-title">暂无可拍卖的未保护 SR+ 装备</div>
        <div class="empty-sub">皇家拍卖行仅收录【SR / SSR / UR】神兵（需解除锁定、移出镇店展示且未穿戴出战）。</div>
      </div>`;
      $('modal-auction').classList.remove('hidden');
      return;
    }
    const target = (preselectItem && eligible.includes(preselectItem)) ? preselectItem : eligible[0];
    startAuctionSession(target, eligible);
    $('modal-auction').classList.remove('hidden');
  }

  function startAuctionSession(item, eligibleList) {
    if (auctionSession && auctionSession.timer) clearInterval(auctionSession.timer);
    auctionSession = {
      item, eligibleList, started: false, finished: false, round: 0,
      maxRounds: randInt(4, 6) + getSkillLv('auction_king'),
      currentBid: Math.round(item.value * 1.12),
      highestBidder: '皇家底价担保', logs: [], timer: null,
    };
    renderAuctionModal();
  }

  function renderAuctionModal() {
    const s = auctionSession;
    if (!s) return;
    const rar = RARITIES[s.item.rarity];
    const box = $('auction-content');
    const pickerHtml = !s.started ? `<div class="rune-select-row"><label>选择拍品:</label>
      <select id="auction-item-select" class="pixel-select">
        ${s.eligibleList.map((it) => `<option value="${it.id}" ${it.id === s.item.id ? 'selected' : ''}>[${it.rarity}] ${it.name} +${it.level} (估价 ${it.value}G)</option>`).join('')}
      </select></div>` : '';

    box.innerHTML = `${pickerHtml}
      <div class="auction-stage pixel-inset">
        <img src="${getItemArtUrl(s.item)}" onerror="this.onerror=null;this.src='${getItemFallbackUrl(s.item)}'" style="width:72px;height:72px;object-fit:contain;" />
        <div style="flex:1;">
          <div><span class="rarity-pill pill-${rar.css}">${rar.code}</span> <b class="txt-${rar.css}" style="font-size:15px;">${s.item.name} +${s.item.level}</b></div>
          <div style="font-size:12px;color:var(--text-dim);margin-top:4px;">估价: ${s.item.value}G | 词条: ${s.item.affixes.length}</div>
          <div style="font-size:15px;margin-top:6px;">当前最高价: <b class="gold-text pixel-num">${s.currentBid}G</b> <span style="font-size:11px;color:var(--cyan);">(${s.highestBidder})</span></div>
        </div>
      </div>
      <div class="bid-log">${s.logs.length === 0 ? '<div style="color:var(--text-muted);">点击开始皇家竞拍，不受小镇预算上限约束！</div>' : s.logs.map((l) => `<div class="bid-line"><span>${l.bidder}</span><b class="gold-text pixel-num">${l.amount}G</b></div>`).join('')}</div>
      <div class="result-actions">
        ${!s.started ? `<button id="btn-begin-bid" class="pixel-btn btn-gold btn-large">开始皇家竞拍!</button>` : ''}
        ${s.started && !s.finished ? `<button class="pixel-btn" disabled>激烈竞价中... (${s.round}/${s.maxRounds})</button>` : ''}
        ${s.finished ? `<button id="btn-claim-auction" class="pixel-btn btn-green btn-large">落槌成交！领取 ${s.currentBid}G</button>` : ''}
      </div>`;

    const sel = $('auction-item-select');
    if (sel) sel.addEventListener('change', () => { const p = s.eligibleList.find((i) => i.id === sel.value); if (p) startAuctionSession(p, s.eligibleList); });
    const beginBtn = $('btn-begin-bid');
    if (beginBtn) beginBtn.addEventListener('click', () => {
      s.started = true; SFX.bid(); renderAuctionModal();
      const kingMult = 1 + getSkillLv('auction_king') * 0.10;
      const bidders = ['王室金库大公', '孤山矮人王索林', '星塔首席大魔导', '罗斯洛立安精灵使者', '铁银行神秘富商', '圆桌骑士团长'];
      s.timer = setInterval(() => {
        s.round += 1;
        const jump = Math.round(s.item.value * rand(0.08, 0.17) * kingMult);
        s.currentBid += Math.max(20, jump);
        s.highestBidder = pick(bidders);
        s.logs.unshift({ bidder: `${s.highestBidder} 举牌加价！`, amount: s.currentBid });
        SFX.bid();
        if (s.round >= s.maxRounds) {
          clearInterval(s.timer); s.timer = null; s.finished = true;
          s.logs.unshift({ bidder: `★ 拍卖官：${s.currentBid}G 成交！`, amount: s.currentBid });
          SFX.upgrade();
        }
        renderAuctionModal();
      }, 480);
    });
    const claimBtn = $('btn-claim-auction');
    if (claimBtn) claimBtn.addEventListener('click', () => {
      const item = s.item, gold = s.currentBid, winner = s.highestBidder;
      auctionSession = null;
      $('modal-auction').classList.add('hidden');
      state.stats.auctionWins += 1;
      completeSale(item, gold, `皇家拍卖行落槌！${winner} 拍走了 ${item.name}！`, 65 + RARITIES[item.rarity].order * 16);
      saveGame(true); renderAll();
    });
  }

  // =====================================================
  // HERO EXPEDITIONS & ELEMENTAL BOSS BATTLES
  // =====================================================

  function computeHeroCombatStats() {
    let atk = 32 + state.level * 5;
    let def = 14 + state.level * 3;
    let hp  = 220 + state.level * 24;
    let crit = 10;
    const elemTags = new Set();
    const battleMult = 1 + getSkillLv('battle_forge') * 0.08;

    HERO_SLOTS.forEach((sl) => {
      const id = state.heroEquip[sl.id];
      const it = id ? state.inventory.find((x) => x.id === id) : null;
      if (!it) { state.heroEquip[sl.id] = null; return; }
      atk += Math.round(it.stats.atk * battleMult);
      def += Math.round(it.stats.def * battleMult);
      hp  += Math.round(it.stats.hp * battleMult);
      crit += it.stats.crit;
      (it.affixes || []).forEach((a) => { const d = getAffixDef(a.id); if (d && d.tag) elemTags.add(d.tag); });
      if (it.gemId && MATERIALS[it.gemId] && MATERIALS[it.gemId].elemTag) elemTags.add(MATERIALS[it.gemId].elemTag);
    });

    crit = clamp(crit, 5, 85);
    const power = Math.round(atk * 2.4 + def * 2.2 + hp * 0.55 + crit * 3.5);
    return { atk, def, hp, crit, power, elemTags: [...elemTags] };
  }

  function autoEquipHero() {
    HERO_SLOTS.forEach((sl) => {
      const cands = state.inventory.filter((it) => {
        const rec = getRecipe(it.recipeId);
        const s = rec.equipSlot || (rec.category === 'weapon' ? 'weapon' : rec.subCat);
        return s === sl.id;
      });
      if (cands.length > 0) {
        cands.sort((a, b) => b.power - a.power);
        state.heroEquip[sl.id] = cands[0].id;
      }
    });
    SFX.upgrade();
    showToast('已为勇者一键穿戴各部位最强神装！', 'success');
    saveGame(true);
    renderAll();
  }

  function startExpedition(bossId) {
    if (battleSession && battleSession.timer) return;
    const boss = EXPEDITIONS.find((b) => b.id === bossId);
    if (!boss) return;
    if (state.realm < boss.realmReq) {
      SFX.fail(); showToast(`需晋升至【${getRealmObj(boss.realmReq).name}】才能挑战此秘境 Boss！`, 'error'); return;
    }
    if (state.stamina < 1) {
      SFX.fail(); showToast('今日远征体力已耗尽！点击【售卖 → 进入下一天】即可回满体力。', 'error'); return;
    }

    state.stamina -= 1;
    const hero = computeHeroCombatStats();
    const matchedWeak = boss.weakTags.filter((w) => hero.elemTags.includes(w));
    const elemMult = 1 + matchedWeak.length * 0.35;

    battleSession = {
      boss, hero, matchedWeak, elemMult,
      heroHp: hero.hp, heroMaxHp: hero.hp,
      bossHp: boss.hp, bossMaxHp: boss.hp,
      turn: 0, logs: [
        `⚔ 勇者踏入【${boss.dungeon}】，遭遇 ${boss.name}！`,
        matchedWeak.length > 0
          ? `✦ 触发元素克制【${matchedWeak.join('/')}】！我方伤害 +${Math.round((elemMult - 1) * 100)}%！`
          : `提示：装备带【${boss.weakTags.join('/')}】词条可触发高额克制伤害！`
      ],
      finished: false, won: false, timer: null,
    };

    SFX.hammer('great');
    renderExpeditionArena();
    renderHUD();

    battleSession.timer = setInterval(() => {
      const bs = battleSession;
      bs.turn += 1;
      // Hero strikes Boss
      const isCrit = Math.random() * 100 < bs.hero.crit;
      const baseDmg = Math.max(12, bs.hero.atk - bs.boss.def * 0.45);
      const heroDmg = Math.round(baseDmg * bs.elemMult * (isCrit ? 1.65 : 1.0) * rand(0.9, 1.12));
      bs.bossHp = Math.max(0, bs.bossHp - heroDmg);
      bs.logs.unshift(`第${bs.turn}回合：勇者${isCrit ? '【暴击】' : ''}挥斩造成 ${heroDmg} 点伤害！`);
      SFX.hammer(isCrit ? 'perfect' : 'good');

      if (bs.bossHp <= 0) {
        finishBattle(true);
        return;
      }

      // Boss strikes Hero
      const bossRaw = Math.max(8, bs.boss.atk - bs.hero.def * 0.52);
      const bossDmg = Math.round(bossRaw * rand(0.88, 1.12));
      bs.heroHp = Math.max(0, bs.heroHp - bossDmg);
      bs.logs.unshift(`第${bs.turn}回合：${bs.boss.name} 反击造成 ${bossDmg} 点伤害！`);

      if (bs.heroHp <= 0 || bs.turn >= 18) {
        finishBattle(false);
        return;
      }
      renderExpeditionArena();
    }, 280);
  }

  function finishBattle(won) {
    const bs = battleSession;
    clearInterval(bs.timer);
    bs.timer = null;
    bs.finished = true;
    bs.won = won;

    if (won) {
      const boss = bs.boss;
      const firstClear = !(state.bossClears[boss.id] > 0);
      state.bossClears[boss.id] = (state.bossClears[boss.id] || 0) + 1;

      const mult = 1 + getSkillLv('bounty_master') * 0.10;
      let goldGain = Math.round(randInt(boss.rewards.goldMin, boss.rewards.goldMax) * mult);
      let xpGain = Math.round(boss.rewards.xp * mult * (firstClear ? 2.0 : 1.0));
      let dustGain = boss.rewards.dust;
      let gemGain = Math.random() < boss.rewards.gemsChance ? (boss.realmReq >= 4 ? 2 : 1) : 0;

      const dropMat = pick(boss.drops);
      const dropQty = randInt(1, 2);
      state.materials[dropMat] = (state.materials[dropMat] || 0) + dropQty;
      let dropSummary = `${MATERIALS[dropMat].name}×${dropQty}`;

      if (firstClear && boss.firstClear) {
        goldGain += boss.firstClear.gold;
        gemGain += boss.firstClear.gems;
        dustGain += boss.firstClear.dust;
        state.materials[boss.firstClear.matId] = (state.materials[boss.firstClear.matId] || 0) + boss.firstClear.matQty;
        dropSummary += ` + 首通礼 ${MATERIALS[boss.firstClear.matId].name}×${boss.firstClear.matQty}`;
      }

      state.gold += goldGain;
      state.gems += gemGain;
      state.dust += dustGain;
      state.stats.earnedGold += goldGain;
      addXp(xpGain);

      bs.logs.unshift(`★ 胜利！${firstClear ? '【首通大奖】' : ''}获 ${goldGain}G、${gemGain}星钻、${dustGain}尘、${dropSummary} (+${xpGain}XP)！`);
      SFX.upgrade();
      WorkshopCanvas.triggerEnchant('#ffcf40', `击败 ${boss.name}!`);
      showToast(`远征大捷！击败【${boss.name}】获 ${goldGain}G & ${dropSummary}！`, 'ssr');
      logActivity(`勇者穿戴你的神装斩杀【${boss.name}】！收获 ${dropSummary}！`);
    } else {
      addXp(20);
      bs.logs.unshift(`✖ 勇者力竭撤退…强化装备或凑齐【${bs.boss.weakTags.join('/')}】克制元素再来！(+20XP)`);
      SFX.fail();
      showToast('挑战未成功！请为勇者打造更高战力或克制元素的武器防具！', 'error');
    }

    saveGame(true);
    renderExpeditionArena();
    renderAll();
  }

  // =====================================================
  // ACHIEVEMENTS SYSTEM (42 Achievements)
  // =====================================================

  function getAchMetricValue(metric) {
    if (metric === 'codexCount') return Object.keys(state.codex).length;
    if (metric === 'unlockedCount') return Object.keys(state.unlockedRecipes).filter((k) => state.unlockedRecipes[k]).length;
    if (metric === 'level') return state.level;
    if (metric === 'showcaseCount') return getShowcaseCount();
    if (metric === 'realm') return state.realm;
    if (metric.startsWith('boss_')) return state.bossClears[metric.replace('boss_', '')] || 0;
    return state.stats[metric] || 0;
  }

  function getClaimableAchievements() {
    return ACHIEVEMENTS.filter((a) => !state.claimedAch[a.id] && getAchMetricValue(a.metric) >= a.target);
  }

  function claimAchievement(achId, silent = false) {
    const a = ACHIEVEMENTS.find((x) => x.id === achId);
    if (!a || state.claimedAch[a.id]) return false;
    if (getAchMetricValue(a.metric) < a.target) return false;

    state.claimedAch[a.id] = true;
    const r = a.reward || {};
    if (r.gold) state.gold += r.gold;
    if (r.gems) state.gems += r.gems;
    if (r.dust) state.dust += r.dust;
    if (r.matId) state.materials[r.matId] = (state.materials[r.matId] || 0) + (r.matQty || 1);
    if (r.xp) addXp(r.xp);
    state.inventory.forEach(recalcItem);

    if (!silent) {
      SFX.upgrade();
      showToast(`达成成就【${a.name}】！成就点 +${a.pts}，奖励已发放！`, 'ssr');
      saveGame(true);
      renderAll();
    }
    return true;
  }

  function claimAllAchievements() {
    const list = getClaimableAchievements();
    if (list.length === 0) { showToast('当前没有可领取的成就奖励。'); return; }
    list.forEach((a) => claimAchievement(a.id, true));
    SFX.upgrade();
    showToast(`一键领取了 ${list.length} 项传奇成就奖励！`, 'ssr');
    saveGame(true);
    renderAll();
  }

  // =====================================================
  // WORKSHOP UPGRADES (Realm-Capped Lv.1 ~ Lv.10)
  // =====================================================

  function getUpgradeCost(upDef, curLv) {
    return Math.round(upDef.baseCost * Math.pow(upDef.costMult, curLv - 1));
  }

  function buyUpgrade(upId) {
    const def = UPGRADES.find((u) => u.id === upId);
    if (!def) return;
    const curLv = state.upgrades[upId] || 1;
    const realmCap = getRealmObj().maxUpgradeLv;
    if (curLv >= def.maxLevel) return;
    if (curLv >= realmCap) {
      SFX.fail(); showToast(`当前境界设施上限为 Lv.${realmCap}，请先晋升下一境界！`, 'error'); return;
    }
    const cost = getUpgradeCost(def, curLv);
    if (state.gold < cost) { SFX.fail(); showToast(`金币不足！需要 ${cost}G`, 'error'); return; }
    state.gold -= cost;
    state.upgrades[upId] = curLv + 1;
    state.inventory.forEach(recalcItem);
    addXp(30 + curLv * 12);
    SFX.upgrade();
    WorkshopCanvas.syncState(state);
    WorkshopCanvas.triggerEnchant('#ffcf40', `${def.name} Lv.${curLv + 1}!`);
    showToast(`${def.name} 升级至 Lv.${curLv + 1}！`, 'ssr');
    saveGame(true);
    renderAll();
  }

  // =====================================================
  // UI RENDERING
  // =====================================================

  function renderStatChipsHtml(stats) {
    const parts = [];
    if (stats.atk > 0)  parts.push(`<span class="stat-chip red-text">攻 ${stats.atk}</span>`);
    if (stats.def > 0)  parts.push(`<span class="stat-chip cyan-text">防 ${stats.def}</span>`);
    if (stats.hp > 0)   parts.push(`<span class="stat-chip green-text">血 ${stats.hp}</span>`);
    if (stats.crit > 0) parts.push(`<span class="stat-chip gold-text">暴 ${stats.crit}%</span>`);
    return parts.join('');
  }

  function hydrateStaticIcons() {
    Sprites.drawToCanvas($('hud-logo'), 'anvil_logo');
    document.querySelectorAll('[data-sprite]').forEach((el) => {
      const img = document.createElement('img');
      img.src = Sprites.getNamedIcon(el.dataset.sprite, 2);
      img.alt = el.dataset.sprite;
      el.innerHTML = '';
      el.appendChild(img);
    });
  }

  function renderHUD() {
    $('hud-gold').textContent = state.gold.toLocaleString();
    $('hud-gems').textContent = state.gems.toLocaleString();
    $('hud-dust').textContent = state.dust.toLocaleString();
    $('hud-stamina').textContent = `${state.stamina}/${state.maxStamina}`;
    $('hud-day').textContent = state.day;

    const realm = getRealmObj();
    const roman = ['一', '二', '三', '四', '五'][realm.id - 1] || realm.id;
    $('hud-realm').textContent = `${roman}阶·${realm.name}`;
    $('hud-rank').textContent = `Lv.${state.level} ${getTitleForLevel(state.level)}`;

    if (state.level >= 50) {
      $('hud-rep-text').textContent = 'MAX';
      $('hud-rep-fill').style.width = '100%';
    } else {
      const curNeed = xpForLevel(state.level);
      const nextNeed = xpForLevel(state.level + 1);
      const prog = clamp((state.xp - curNeed) / Math.max(1, nextNeed - curNeed) * 100, 0, 100);
      $('hud-rep-text').textContent = `${state.xp - curNeed}/${nextNeed - curNeed}`;
      $('hud-rep-fill').style.width = `${prog}%`;
    }

    const spHud = $('hud-sp-badge'), spTab = $('skills-sp-badge');
    if (state.skillPoints > 0) {
      spHud.textContent = `技能点 +${state.skillPoints}`; spHud.classList.remove('hidden');
      spTab.textContent = String(state.skillPoints); spTab.classList.remove('hidden');
    } else { spHud.classList.add('hidden'); spTab.classList.add('hidden'); }

    const claimableCount = getClaimableAchievements().length;
    const achBadge = $('ach-claim-badge');
    if (claimableCount > 0) { achBadge.textContent = String(claimableCount); achBadge.classList.remove('hidden'); }
    else achBadge.classList.add('hidden');

    $('stage-furnace-lvl').textContent = `熔炉 Lv.${state.upgrades.furnace}`;
    $('stage-anvil-lvl').textContent = `铁砧 Lv.${state.upgrades.anvil}`;
    const achPts = getAchievementPoints();
    const qBonus = (state.upgrades.furnace - 1) * 7 + getSkillLv('forge_heat') * 5 + Math.floor(achPts / 10);
    $('stage-luck-info').textContent = `品质加成 +${qBonus}`;
    const prestPct = Math.floor(achPts / 10) + getShowcaseCount() * 2;
    $('stage-ach-bonus').textContent = `声望 +${prestPct}%`;

    $('counter-badge').textContent = String(state.customers.length);
    const activePity = state.pity[activeBannerId] || { sr: 0, ssr: 0 };
    $('gacha-pity-badge').textContent = `${activePity.ssr}/40`;
    $('btn-sound').textContent = `音效: ${state.soundOn ? '开' : '关'}`;
  }

  function renderInventory() {
    $('inv-count').textContent = `${state.inventory.length} / ${getMaxInventory()}`;

    const q = ($('inv-search').value || '').trim().toLowerCase();
    const slotF = $('inv-filter-slot').value;
    const rarF = $('inv-filter-rarity').value;
    const elemF = $('inv-filter-elem').value;
    const sortBy = $('inv-sort').value;
    $('btn-sort-dir').textContent = sortDir === 'desc' ? '↓降' : '↑升';

    let items = [...state.inventory];

    if (q) {
      items = items.filter((it) => {
        const rec = getRecipe(it.recipeId);
        const prim = MATERIALS[it.primaryMatId];
        const afText = (it.affixes || []).map((a) => { const d = getAffixDef(a.id); return d ? `${d.name}${d.tag}` : ''; }).join('');
        const gemText = it.gemId && MATERIALS[it.gemId] ? MATERIALS[it.gemId].name : '';
        return `${it.name} ${rec.name} ${prim ? prim.name : ''} ${afText} ${gemText}`.toLowerCase().includes(q);
      });
    }

    if (slotF === 'weapon') items = items.filter((i) => getRecipe(i.recipeId).category === 'weapon');
    else if (slotF === 'armor') items = items.filter((i) => getRecipe(i.recipeId).category === 'armor');
    else if (slotF !== 'all') items = items.filter((i) => getRecipe(i.recipeId).subCat === slotF);

    if (rarF === 'SR+') items = items.filter((i) => RARITIES[i.rarity].order >= 3);
    else if (rarF !== 'all') items = items.filter((i) => i.rarity === rarF);

    if (elemF === 'synergy') items = items.filter((i) => (i.synergies || []).length > 0);
    else if (elemF === 'gem') items = items.filter((i) => !!i.gemId);
    else if (elemF === 'showcase') items = items.filter((i) => !!i.showcased);
    else if (elemF === 'equipped') items = items.filter((i) => isItemEquipped(i.id));
    else if (elemF !== 'all') {
      items = items.filter((i) =>
        (i.affixes || []).some((a) => { const d = getAffixDef(a.id); return d && d.tag === elemF; }) ||
        (i.gemId && MATERIALS[i.gemId] && MATERIALS[i.gemId].elemTag === elemF)
      );
    }

    const dir = sortDir === 'desc' ? -1 : 1;
    const getSortKey = (it) => {
      switch (sortBy) {
        case 'power': return it.power;
        case 'value': return it.value;
        case 'rarity': return RARITIES[it.rarity].order * 100000 + it.power;
        case 'atk': return it.stats.atk;
        case 'def': return it.stats.def;
        case 'hp': return it.stats.hp;
        case 'crit': return it.stats.crit;
        case 'level': return it.level * 10000 + it.power;
        case 'affixes': return (it.affixes || []).length * 10000 + it.power;
        case 'synergies': return (it.synergies || []).length * 10000 + it.power;
        default: return it.createdAt;
      }
    };
    items.sort((a, b) => (getSortKey(a) - getSortKey(b)) * dir);

    const grid = $('inventory-grid');
    if (items.length === 0) {
      grid.innerHTML = `<div class="inv-empty">${state.inventory.length === 0 ? '仓库空空如也！快去【锻造】打造你的第一件传奇武器或防具吧！' : '没有符合当前筛选条件的装备。'}</div>`;
      return;
    }

    // Highlight sorted stat concisely on card
    const sortHintFn = (it) => {
      if (sortBy === 'atk') return `攻 ${it.stats.atk}`;
      if (sortBy === 'def') return `防 ${it.stats.def}`;
      if (sortBy === 'hp') return `血 ${it.stats.hp}`;
      if (sortBy === 'crit') return `暴 ${it.stats.crit}%`;
      return `战力 ${it.power}`;
    };

    grid.innerHTML = items.map((it) => {
      const rar = RARITIES[it.rarity];
      const isSel = it.id === selectedItemId;
      const eq = isItemEquipped(it.id);
      const affixTags = (it.affixes || []).slice(0, 3).map((a) => {
        const d = getAffixDef(a.id);
        const meta = d && ELEMENTS[d.tag] ? ELEMENTS[d.tag] : { color: '#d6c8e8', bg: 'rgba(0,0,0,0.35)' };
        return `<span class="mini-affix-tag" style="color:${meta.color};background:${meta.bg};">${d ? d.tag : ''}${a.tier}</span>`;
      }).join('');
      const synDot = (it.synergies && it.synergies.length > 0) ? `<span class="mini-affix-tag" style="color:#ffea75;border-color:#ffcf40;">✦共鸣</span>` : '';

      return `<div class="equip-card rarity-${rar.css} ${isSel ? 'selected' : ''}" data-item-id="${it.id}">
        <div class="equip-badges-bar">
          ${eq ? '<span class="eq-mini-badge eq-badge-eq" title="勇者已穿戴出战">战</span>' : ''}
          ${it.showcased ? '<span class="eq-mini-badge eq-badge-show" title="镇店之宝展示中">★</span>' : ''}
          ${it.locked ? '<span class="eq-mini-badge eq-badge-lock" title="已锁定保护">锁</span>' : ''}
        </div>
        <div class="equip-card-top">
          <div class="equip-sprite-box ${it.aura ? `aura-${it.aura}` : ''}">
            <img src="${getItemArtUrl(it)}" onerror="this.onerror=null;this.src='${getItemFallbackUrl(it)}'" alt="${it.name}" />
            ${it.level > 0 ? `<span class="equip-plus-tag">+${it.level}</span>` : ''}
          </div>
          <div style="min-width:0;flex:1;">
            <span class="rarity-pill pill-${rar.css}" style="font-size:9px;padding:1px 4px;">${rar.code}</span>
            <div class="equip-name txt-${rar.css}">${it.name}</div>
          </div>
        </div>
        <div class="equip-meta-row">
          <span class="gold-text pixel-num">${it.value}G</span>
          <span class="cyan-text">${sortHintFn(it)}</span>
        </div>
        <div class="equip-card-foot">
          <div class="equip-affix-dots">${affixTags}${synDot || (!affixTags ? '<span class="mini-affix-tag" style="opacity:0.5">无词条</span>' : '')}</div>
          <button class="pixel-btn btn-micro btn-cyan" data-inspect-id="${it.id}" title="打开高清神器鉴赏卡">鉴赏</button>
        </div>
      </div>`;
    }).join('');

    grid.querySelectorAll('.equip-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-inspect-id]')) return;
        selectedItemId = card.dataset.itemId;
        SFX.click();
        renderInventory();
        renderEnchantTab();
        renderCounterTab();
      });
      card.addEventListener('dblclick', () => openInspectModal(card.dataset.itemId));
    });
    grid.querySelectorAll('[data-inspect-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openInspectModal(btn.dataset.inspectId);
      });
    });
  }

  function renderForgeTab() {
    const unlockedTotal = Object.keys(state.unlockedRecipes).filter((k) => state.unlockedRecipes[k]).length;
    $('recipe-unlock-count').textContent = `已解锁 ${unlockedTotal} / ${RECIPES.length}`;

    $('recipe-subcat-pills').innerHTML = RECIPE_SUBCATS.map((sc) =>
      `<button class="mini-pill ${sc.id === recipeSubCatFilter ? 'active' : ''}" data-subcat="${sc.id}">${sc.label}</button>`
    ).join('');
    $('recipe-subcat-pills').querySelectorAll('[data-subcat]').forEach((b) => {
      b.addEventListener('click', () => { recipeSubCatFilter = b.dataset.subcat; SFX.click(); renderForgeTab(); });
    });

    const list = RECIPES.filter((r) => recipeSubCatFilter === 'all' || r.subCat === recipeSubCatFilter);
    $('recipe-list').innerHTML = list.map((r) => {
      const unlocked = !!state.unlockedRecipes[r.id];
      const sel = r.id === selectedRecipeId;
      const previewMat = MATERIALS[selectedPrimaryMat] || MATERIALS.copper_ore;
      const fbUrl = Sprites.renderMatrix(r.sprite, unlocked ? previewMat.palette : ['#666', '#444', '#222'], null, 2);
      const artUrl = unlocked ? Sprites.getRecipeImgUrl(r.id) : fbUrl;
      const rar = RARITIES[r.rarity || 'N'];
      return `<div class="recipe-card ${sel ? 'selected' : ''} ${!unlocked ? 'locked' : ''}" data-recipe-id="${r.id}" title="${unlocked ? r.desc : '可通过【秘境抽卡】解锁'}">
        <img src="${artUrl}" onerror="this.onerror=null;this.src='${fbUrl}'" alt="${r.name}" />
        <div class="recipe-info">
          <div class="recipe-name ${unlocked ? `txt-${rar.css}` : ''}">${unlocked ? r.name : '?? 秘境图纸'}</div>
          <div class="recipe-sub">${unlocked ? `${r.category === 'weapon' ? '武器' : '防具'} · ${r.forgeGold}G` : `${r.rarity || 'SR'} 抽卡解锁`}</div>
        </div>
      </div>`;
    }).join('');
    $('recipe-list').querySelectorAll('.recipe-card:not(.locked)').forEach((el) => {
      el.addEventListener('click', () => { selectedRecipeId = el.dataset.recipeId; SFX.click(); renderForgeTab(); });
    });

    const recipe = getRecipe(selectedRecipeId);
    $('forge-primary-need').textContent = recipe.primaryNeed;
    $('forge-secondary-need').textContent = recipe.secondaryNeed;

    const renderPicker = (elId, role, curVal, needQty, attr) => {
      const mats = Object.values(MATERIALS).filter((m) => m.role === role);
      const prefixHtml = role === 'catalyst'
        ? `<div class="mat-opt ${curVal === 'none' ? 'selected' : ''}" data-${attr}="none"><div class="mat-opt-left"><span class="mat-opt-name">不使用催化剂</span></div><span class="mat-qty">—</span></div>` : '';
      $(elId).innerHTML = prefixHtml + mats.map((m) => {
        const qty = state.materials[m.id] || 0;
        const rar = RARITIES[m.rarity];
        return `<div class="mat-opt ${m.id === curVal ? 'selected' : ''} ${qty < needQty ? 'insufficient' : ''}" data-${attr}="${m.id}" title="${m.desc}">
          <div class="mat-opt-left">
            <img src="${getMatArtUrl(m.id)}" onerror="this.onerror=null;this.src='${getMatFallbackUrl(m.id)}'" alt="${m.name}" />
            <span class="mat-opt-name txt-${rar.css}">${m.name}</span>
          </div>
          <span class="mat-qty ${qty < needQty ? 'red-text' : ''}">${qty}</span>
        </div>`;
      }).join('');
    };

    renderPicker('primary-mat-picker', 'primary', selectedPrimaryMat, recipe.primaryNeed, 'pick-primary');
    renderPicker('secondary-mat-picker', 'secondary', selectedSecondaryMat, recipe.secondaryNeed, 'pick-secondary');
    renderPicker('catalyst-mat-picker', 'catalyst', selectedCatalystMat, 1, 'pick-catalyst');

    $('primary-mat-picker').querySelectorAll('[data-pick-primary]').forEach((el) => el.addEventListener('click', () => { selectedPrimaryMat = el.dataset.pickPrimary; SFX.click(); renderForgeTab(); }));
    $('secondary-mat-picker').querySelectorAll('[data-pick-secondary]').forEach((el) => el.addEventListener('click', () => { selectedSecondaryMat = el.dataset.pickSecondary; SFX.click(); renderForgeTab(); }));
    $('catalyst-mat-picker').querySelectorAll('[data-pick-catalyst]').forEach((el) => el.addEventListener('click', () => { selectedCatalystMat = el.dataset.pickCatalyst; SFX.click(); renderForgeTab(); }));

    const prim = MATERIALS[selectedPrimaryMat] || MATERIALS.copper_ore;
    Sprites.drawArtToCanvas($('forge-preview-canvas'), Sprites.getRecipeImgUrl(recipe.id), recipe.sprite, prim.palette, null);
    $('forge-preview-name').textContent = `${prim.prefix}${recipe.name}`;
    $('forge-preview-stats').textContent = `${recipe.desc} (基础品质分 ${getBaseForgeQualityScore()} + 敲击火候)`;

    const estOdds = computeRarityOdds(getBaseForgeQualityScore() + 45);
    $('forge-odds-bar').innerHTML = RARITY_ORDER.map((code) => {
      const r = RARITIES[code];
      const lockedHint = code === 'UR' && state.realm < 3 ? ' (三阶解禁)' : '';
      return `<span class="odds-chip txt-${r.css}">${code} ${estOdds[code]}%${lockedHint}</span>`;
    }).join('');

    $('forge-cost-gold').textContent = recipe.forgeGold;
    $('btn-start-forge').disabled = !canForgeSelected().ok || !!forgeSession;
  }

  function renderEnchantTab() {
    const item = getSelectedItem();
    if (!item) { $('enchant-empty').classList.remove('hidden'); $('enchant-workspace').classList.add('hidden'); return; }
    $('enchant-empty').classList.add('hidden');
    $('enchant-workspace').classList.remove('hidden');

    const recipe = getRecipe(item.recipeId);
    const rar = RARITIES[item.rarity];
    Sprites.drawArtToCanvas($('ench-item-canvas'), getItemArtUrl(item), recipe.sprite, item.palette, item.aura);

    const rarEl = $('ench-item-rarity');
    rarEl.className = `rarity-pill pill-${rar.css}`;
    rarEl.textContent = `${rar.code} ${rar.name}`;
    const nameEl = $('ench-item-name');
    nameEl.className = `txt-${rar.css}`;
    nameEl.textContent = `${item.name} +${item.level}` + (item.gemId ? ` [${MATERIALS[item.gemId].auraName}]` : '');

    $('btn-lock-item').textContent = item.locked ? '已锁定 (解锁)' : '锁定保护';
    $('btn-lock-item').className = `pixel-btn btn-small ${item.locked ? 'btn-gold' : ''}`;
    $('ench-item-base-stats').innerHTML = renderStatChipsHtml(item.stats);

    const synBar = $('ench-synergy-bar');
    if (item.synergies && item.synergies.length > 0) {
      synBar.classList.remove('hidden');
      synBar.innerHTML = item.synergies.map((s) => `<span class="synergy-pill">✦ ${s.name} (+${Math.round(s.valBonus * 100)}%售价)</span>`).join('');
    } else synBar.classList.add('hidden');

    $('ench-item-val').textContent = `${item.value}G`;
    $('ench-item-power').textContent = item.power;
    const maxSlots = getMaxAffixSlots(item.rarity);
    $('ench-slot-count').textContent = `${item.affixes.length} / ${maxSlots}`;

    let affixHtml = item.affixes.map((af, idx) => {
      const d = getAffixDef(af.id);
      return `<div class="affix-row"><div class="affix-row-left">
        <span class="tier-badge tier-${af.tier}">${af.tier}</span>${elemBadgeHtml(d.tag)}
        <span class="affix-name">${d.name}</span><span class="affix-desc">${d.desc(af.val)}</span>
      </div><button class="pixel-btn btn-small ${af.locked ? 'btn-gold' : ''}" data-lock-affix="${idx}">${af.locked ? '已锁' : '锁'}</button></div>`;
    }).join('');
    for (let s = item.affixes.length; s < maxSlots; s++) affixHtml += `<div class="affix-empty-slot">空属性槽位 #${s + 1} — 点击【铭刻新属性】添加词条</div>`;
    $('ench-affix-list').innerHTML = affixHtml;
    $('ench-affix-list').querySelectorAll('[data-lock-affix]').forEach((btn) => {
      btn.addEventListener('click', () => { item.affixes[Number(btn.dataset.lockAffix)].locked = !item.affixes[Number(btn.dataset.lockAffix)].locked; SFX.click(); saveGame(true); renderEnchantTab(); });
    });

    const runeSel = $('enchant-rune-select');
    const prevRune = runeSel.value || 'random';
    const ownedRunes = Object.values(MATERIALS).filter((m) => m.role === 'rune' && (state.materials[m.id] || 0) > 0);
    runeSel.innerHTML = `<option value="random">不使用符文 (随机五行/本源属性)</option>` + ownedRunes.map((r) => `<option value="${r.id}">${r.name} (余 ${state.materials[r.id]})</option>`).join('');
    if ([...runeSel.options].some((o) => o.value === prevRune)) runeSel.value = prevRune;

    const addDust = getEnchantDustCost(2 + item.affixes.length);
    const addGold = 30 + item.affixes.length * 25;
    $('btn-add-affix').textContent = item.affixes.length >= maxSlots ? '词条槽位已满' : `铭刻新属性 (${addDust}尘 + ${addGold}G)`;
    $('btn-add-affix').disabled = item.affixes.length >= maxSlots;

    $('charm-count').textContent = state.materials.bless_charm || 0;
    const upInfo = getStrengthenInfo(item);
    $('up-rate').textContent = item.level >= 10 ? 'MAX' : `${upInfo.rate}%`;
    $('up-blessing').textContent = `${item.blessing || 0}%`;
    $('btn-strengthen').textContent = item.level >= 10 ? '已满级 +10' : `强化至 +${item.level + 1} (${upInfo.dustCost}尘 + ${upInfo.goldCost}G)`;
    $('btn-strengthen').disabled = item.level >= 10;

    const lockedCount = item.affixes.filter((a) => a.locked).length;
    $('locked-affix-num').textContent = lockedCount;
    $('reforge-cost-text').textContent = `${getEnchantDustCost(2 + lockedCount * 2)} 附魔尘 + ${45 + lockedCount * 40}G`;
    $('btn-reforge').disabled = item.affixes.length === 0 || lockedCount >= item.affixes.length;

    const gemSel = $('infuse-gem-select');
    const prevGem = gemSel.value;
    const ownedGems = Object.values(MATERIALS).filter((m) => m.role === 'gem' && (state.materials[m.id] || 0) > 0);
    if (ownedGems.length === 0) { gemSel.innerHTML = `<option value="">背包暂无宝石 (秘境抽卡/远征获取)</option>`; $('btn-infuse-gem').disabled = true; }
    else {
      gemSel.innerHTML = ownedGems.map((g) => `<option value="${g.id}">${g.name} [${g.auraName}] (余 ${state.materials[g.id]})</option>`).join('');
      if ([...gemSel.options].some((o) => o.value === prevGem)) gemSel.value = prevGem;
      $('btn-infuse-gem').disabled = false;
    }
  }

  function renderGachaTab() {
    $('gacha-banner-tabs').innerHTML = GACHA_BANNERS.map((b) => {
      const locked = state.realm < b.reqRealm;
      return `<button class="banner-tab-btn ${b.id === activeBannerId ? 'active' : ''}" data-banner-id="${b.id}" style="${locked ? 'opacity:0.65;' : ''}">
        <span class="banner-tab-title">${locked ? '🔒 ' : ''}${b.name}</span>
        <span class="banner-tab-cost">${locked ? `需${getRealmObj(b.reqRealm).name}` : (b.currency === 'gold' ? `${b.cost1}G / 抽` : `${b.cost1} 星钻 / 抽`)}</span>
      </button>`;
    }).join('');
    $('gacha-banner-tabs').querySelectorAll('[data-banner-id]').forEach((btn) => {
      btn.addEventListener('click', () => { activeBannerId = btn.dataset.bannerId; SFX.click(); renderGachaTab(); renderHUD(); });
    });

    const banner = getBanner(activeBannerId);
    const locked = state.realm < banner.reqRealm;
    $('gacha-banner-img').src = banner.bannerImg;
    $('banner-name').textContent = banner.name;
    $('banner-tag').className = `rarity-pill ${banner.tagCss}`;
    $('banner-tag').textContent = locked ? `需境界 ${banner.reqRealm}` : banner.tag;
    $('banner-desc').textContent = banner.desc;

    const pity = state.pity[banner.id] || { sr: 0, ssr: 0 };
    $('pity-sr-text').textContent = `${pity.sr}/10`;
    $('pity-sr-bar').style.width = `${clamp(pity.sr / 10 * 100, 0, 100)}%`;
    $('pity-ssr-text').textContent = `${pity.ssr}/40`;
    $('pity-ssr-bar').style.width = `${clamp(pity.ssr / 40 * 100, 0, 100)}%`;

    const luckBoost = getSkillLv('gacha_fortune') * 0.8;
    $('banner-rates').innerHTML = ['UR', 'SSR', 'SR', 'R', 'N'].filter((c) => banner.rates[c] > 0).map((c) => {
      let rate = banner.rates[c];
      if (c === 'UR') rate = +(rate + luckBoost * 0.3).toFixed(1);
      if (c === 'SSR') rate = +(rate + luckBoost * 0.7).toFixed(1);
      return `<span class="odds-chip txt-${RARITIES[c].css}">${c} ${rate}%</span>`;
    }).join('');

    const unit = banner.currency === 'gold' ? 'G' : ' 星钻';
    $('btn-pull-1').textContent = locked ? `需晋升至${getRealmObj(banner.reqRealm).name}` : `单抽 ×1 (${banner.cost1}${unit})`;
    $('btn-pull-10').textContent = locked ? '境界未解锁' : `十连抽 ×10 (${banner.cost10}${unit} · 必出SR+)`;
    $('btn-pull-1').disabled = locked;
    $('btn-pull-10').disabled = locked;

    const rem = 5 - (state.dailyGemExchanges || 0);
    $('btn-exchange-gems').textContent = rem > 0 ? `金币换星钻 (${getNextGemExchangeCost()}G→1钻 · 今日余${rem})` : '今日星钻兑换已满 (明日重置)';
    $('btn-exchange-gems').disabled = rem <= 0;

    const highlights = [];
    ['UR', 'SSR', 'SR'].forEach((r) => (banner.pools[r] || []).forEach((d) => highlights.push({ drop: d, rarity: r })));
    $('gacha-pool-preview').innerHTML = highlights.slice(0, 18).map(({ drop, rarity }) => {
      const rar = RARITIES[rarity];
      let name = '', img = '', fb = '';
      if (drop.type === 'dust') { name = `附魔粉尘 ×${drop.qty}`; img = getMatArtUrl('enchant_dust_pack'); fb = Sprites.getNamedIcon('enchant_dust', 2); }
      else if (drop.type === 'recipe') { const rec = getRecipe(drop.id); name = `图纸:${rec.name}`; img = Sprites.getRecipeImgUrl(rec.id); fb = Sprites.renderMatrix('blueprint', null, null, 2); }
      else { const mat = MATERIALS[drop.id]; name = `${mat.name} ×${drop.qty}`; img = getMatArtUrl(drop.id); fb = getMatFallbackUrl(drop.id); }
      return `<div class="pool-item-chip rarity-${rar.css}">
        <img src="${img}" onerror="this.onerror=null;this.src='${fb}'" alt="${name}" />
        <div><span class="rarity-pill pill-${rar.css}" style="font-size:9px;padding:0 3px;">${rar.code}</span><div class="txt-${rar.css}" style="font-weight:700;">${name}</div></div>
      </div>`;
    }).join('');
  }

  function renderMarketTab() {
    const grid = $('market-grid');
    if (marketCatFilter === 'bag') {
      const owned = Object.values(MATERIALS).filter((m) => !m.givesDust && (state.materials[m.id] || 0) > 0);
      if (owned.length === 0) { grid.innerHTML = `<div class="inv-empty">材料袋空空的！</div>`; return; }
      grid.innerHTML = owned.map((m) => {
        const rar = RARITIES[m.rarity];
        return `<div class="market-card rarity-${rar.css}">
          <div class="market-card-head"><img src="${getMatArtUrl(m.id)}" onerror="this.onerror=null;this.src='${getMatFallbackUrl(m.id)}'" />
            <div><div class="market-item-name txt-${rar.css}">${m.name}</div><div class="market-item-owned">${roleLabel(m.role)} · 持有 <b class="gold-text pixel-num">${state.materials[m.id]}</b></div></div>
          </div><div class="market-item-desc">${m.desc}</div>
        </div>`;
      }).join('');
      return;
    }

    const items = Object.values(MATERIALS).filter((m) => m.shopBuyable && (marketCatFilter === 'all' || m.marketCat === marketCatFilter));
    grid.innerHTML = items.map((m) => {
      const rar = RARITIES[m.rarity];
      const locked = (m.reqRealm || 1) > state.realm;
      const mp = state.marketPrices[m.id] || { price: m.basePrice, tag: 'normal' };
      const owned = m.givesDust ? state.dust : (state.materials[m.id] || 0);
      const badge = mp.tag === 'discount' ? '<span class="discount-tag">今日特价</span>' : mp.tag === 'surge' ? '<span class="surge-tag">行情偏贵</span>' : '';
      return `<div class="market-card rarity-${rar.css}" style="${locked ? 'opacity:0.55;' : ''}">
        <div class="market-card-head"><img src="${getMatArtUrl(m.id)}" onerror="this.onerror=null;this.src='${getMatFallbackUrl(m.id)}'" />
          <div><div class="market-item-name txt-${rar.css}">${m.name}</div><div class="market-item-owned">${m.givesDust ? `当前附魔尘: ${owned}` : `持有: ${owned}`}</div></div>
        </div>
        <div class="market-item-desc">${m.desc}</div>
        <div class="market-price-row"><span class="gold-text pixel-num" style="font-size:14px;">${mp.price}G</span>${locked ? `<span class="tag-chip">需${getRealmObj(m.reqRealm).name}</span>` : badge}</div>
        <div class="buy-btn-group">
          <button class="pixel-btn btn-small btn-gold" data-buy-id="${m.id}" data-buy-qty="1" ${locked ? 'disabled' : ''}>买 ×1</button>
          <button class="pixel-btn btn-small btn-cyan" data-buy-id="${m.id}" data-buy-qty="5" ${locked ? 'disabled' : ''}>买 ×5 (${mp.price * 5}G)</button>
        </div>
      </div>`;
    }).join('');
    grid.querySelectorAll('[data-buy-id]').forEach((btn) => btn.addEventListener('click', () => buyMaterial(btn.dataset.buyId, Number(btn.dataset.buyQty))));
  }

  function renderCounterTab() {
    const selItem = getSelectedItem();
    const cap = getCustomerBudgetCap();
    const realm = getRealmObj();
    $('counter-budget-hint').textContent = realm.id >= 5
      ? '终章·神界创世星炉：客人收购预算无上限！'
      : `当前境界 (${realm.name}) 客人单笔预算上限: ${cap.toLocaleString()}G（晋升境界可提升预算；${realm.auctionUnlocked ? '高价极品可送入皇家拍卖行！' : '二阶解锁皇家拍卖行！'}）`;

    $('btn-open-auction').textContent = realm.auctionUnlocked ? '皇家拍卖行 (SR+)' : '🔒 拍卖行 (二阶解锁)';

    $('customer-list').innerHTML = state.customers.map((c) => {
      const ev = evaluateCustomerOffer(c, selItem);
      const avatarUrl = c.img || Sprites.getCharImgUrl(c.sprite);
      return `<div class="customer-card ${ev.matches ? 'match-ok' : ''}">
        <div class="customer-head">
          <img src="${avatarUrl}" onerror="this.onerror=null;this.src='${Sprites.getNamedIcon('coin', 3)}'" class="customer-avatar" />
          <div><div class="customer-name">${c.name}</div><div class="customer-role">${c.role} · 倍率 <b class="gold-text">${c.offerMult}x</b></div></div>
        </div>
        <div class="customer-quote">“${c.quote}”</div>
        <div class="customer-reqs">
          <span class="req-chip ${ev.checks.catOk ? 'req-met' : ''}">必选: ${c.wantCat === 'weapon' ? '武器' : '防具'}</span>
          <span class="req-chip ${ev.checks.rarOk ? 'req-met' : ''}">品质 ≥ ${c.minRarity}</span>
          <span class="req-chip ${ev.checks.tagOk ? 'req-met' : ''}">偏好: ${elemBadgeHtml(c.wantTag)} +0.3x</span>
          ${c.wantEnhance > 0 ? `<span class="req-chip ${ev.checks.enhOk ? 'req-met' : ''}">强化 ≥ +${c.wantEnhance}</span>` : ''}
        </div>
        <div class="patience-row"><span>耐心: ${c.patience}%</span><div class="mini-bar"><span style="width:${c.patience}%;background:${c.patience > 40 ? 'var(--green)' : 'var(--red)'}"></span></div></div>
        <div class="customer-offer-line">
          <span>${selItem ? (ev.matches ? `报价 (${ev.mult}x${ev.capped ? '·达预算上限' : ''}):` : '装备不符') : '请先选中装备'}</span>
          <b class="${ev.matches ? 'gold-text' : 'text-dim'} pixel-num">${ev.matches ? `${ev.price}G` : '—'}</b>
        </div>
        <div class="customer-actions">
          <button class="pixel-btn btn-small btn-cyan" data-haggle="${c.uid}">讨价还价</button>
          <button class="pixel-btn btn-small btn-green" data-sell-cust="${c.uid}" ${!ev.matches ? 'disabled' : ''}>交付成交</button>
        </div>
      </div>`;
    }).join('');
    $('customer-list').querySelectorAll('[data-haggle]').forEach((b) => b.addEventListener('click', () => haggleCustomer(b.dataset.haggle)));
    $('customer-list').querySelectorAll('[data-sell-cust]').forEach((b) => b.addEventListener('click', () => sellItemToCustomer(b.dataset.sellCust)));

    // Render Royal Bounties
    ensureBounties();
    const bMult = 1 + getSkillLv('bounty_master') * 0.10;
    $('bounty-list').innerHTML = state.bounties.map((b) => {
      const m = checkBountyMatch(b, selItem);
      return `<div class="bounty-card ${m.ok ? 'bounty-ready' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <b class="gold-text" style="font-size:12px;">📜 ${b.sponsor} 委托</b>
          <span class="tag-chip cyan-text">+${Math.round(b.rewardXp * bMult)} XP</span>
        </div>
        <div class="customer-reqs">
          <span class="req-chip ${m.subOk ? 'req-met' : ''}">部位: ${b.subLabel}</span>
          <span class="req-chip ${m.rarOk ? 'req-met' : ''}">品质 ≥ ${b.minRarity}</span>
          ${b.wantElem ? `<span class="req-chip ${m.elemOk ? 'req-met' : ''}">含元素: ${elemBadgeHtml(b.wantElem)}</span>` : ''}
          ${b.wantEnh > 0 ? `<span class="req-chip ${m.enhOk ? 'req-met' : ''}">强化 ≥ +${b.wantEnh}</span>` : ''}
        </div>
        <div style="font-size:11px;color:var(--text-dim);">赏金: <b class="gold-text">${Math.round(b.rewardGold * bMult)}G</b> · <b class="cyan-text">${b.rewardGems}星钻</b> · <b class="purple-text">${b.rewardDust}尘</b></div>
        <button class="pixel-btn btn-small ${m.ok ? 'btn-gold' : ''}" data-deliver-bounty="${b.id}" ${!m.ok ? 'disabled' : ''}>${m.ok ? '交付悬赏领奖!' : '选中符合条件的装备交付'}</button>
      </div>`;
    }).join('');
    $('bounty-list').querySelectorAll('[data-deliver-bounty]').forEach((b) => b.addEventListener('click', () => deliverBounty(b.dataset.deliverBounty)));

    if (selItem) {
      const prot = isItemProtected(selItem);
      const directVal = Math.min(selItem.value, cap);
      $('direct-sell-preview').innerHTML = `选中: <b class="txt-${RARITIES[selItem.rarity].css}">[${selItem.rarity}] ${selItem.name} +${selItem.level}</b>（行商收购: <b class="gold-text">${directVal}G</b>${selItem.value > cap ? ' · 达当地上限' : ''}）`;
      $('btn-direct-sell').disabled = prot;
      $('btn-direct-sell').textContent = prot ? '已保护/出战中' : `原价卖给行商 (+${directVal}G)`;
      $('btn-auction-selected').disabled = prot || !realm.auctionUnlocked || RARITIES[selItem.rarity].order < 3;
    } else {
      $('direct-sell-preview').textContent = '请在左侧仓库选中一件装备，即可交付客人、完成悬赏或拍卖。';
      $('btn-direct-sell').disabled = true;
      $('btn-auction-selected').disabled = true;
    }
  }

  function renderExpeditionArena() {
    $('arena-stamina-tag').textContent = `今日体力: ${state.stamina}/${state.maxStamina}`;
    const stage = $('battle-stage-view');
    const logBox = $('battle-log-box');
    if (!battleSession) {
      stage.innerHTML = `<div class="empty-sub">穿戴自制神装，在下方选择一位秘境 Boss 发起试刀挑战！命中 Boss 弱点元素可触发 <b>+35% 克制暴击</b>！</div>`;
      logBox.innerHTML = `<div style="color:var(--text-muted);">等待远征指令...</div>`;
      return;
    }
    const bs = battleSession;
    const hPct = clamp(bs.heroHp / bs.heroMaxHp * 100, 0, 100);
    const bPct = clamp(bs.bossHp / bs.bossMaxHp * 100, 0, 100);
    stage.innerHTML = `
      <div class="combatant-box">
        <img src="assets/chars/cust_hero.png" alt="雇佣勇者" />
        <b class="cyan-text" style="font-size:12px;">雇佣勇者</b>
        <div class="hp-track"><div class="hp-fill" style="width:${hPct}%;background:var(--green);"></div></div>
        <span class="pixel-num" style="font-size:10px;">${bs.heroHp}/${bs.heroMaxHp}</span>
      </div>
      <div style="text-align:center;">
        <div class="pixel-num gold-text" style="font-size:16px;">VS</div>
        ${bs.matchedWeak.length > 0 ? `<div class="tag-chip chip-gold" style="margin-top:4px;">克制 +${Math.round((bs.elemMult - 1) * 100)}%</div>` : ''}
      </div>
      <div class="combatant-box">
        <img src="${bs.boss.img}" alt="${bs.boss.name}" />
        <b class="red-text" style="font-size:12px;">${bs.boss.name}</b>
        <div class="hp-track"><div class="hp-fill" style="width:${bPct}%;background:var(--red);"></div></div>
        <span class="pixel-num" style="font-size:10px;">${bs.bossHp}/${bs.bossMaxHp}</span>
      </div>`;
    logBox.innerHTML = bs.logs.map((l) => `<div>${l}</div>`).join('');
  }

  function renderExpeditionTab() {
    const hero = computeHeroCombatStats();
    $('hero-slots-grid').innerHTML = HERO_SLOTS.map((sl) => {
      const id = state.heroEquip[sl.id];
      const it = id ? state.inventory.find((x) => x.id === id) : null;
      if (!it) {
        return `<div class="hero-slot-box" data-hero-slot="${sl.id}" title="点击将左侧选中的匹配装备穿戴在此">
          <span class="hero-slot-label">${sl.label}</span>
          <span style="font-size:10px;color:var(--text-muted);">未穿戴</span>
        </div>`;
      }
      const rar = RARITIES[it.rarity];
      return `<div class="hero-slot-box rarity-${rar.css}" data-hero-slot="${sl.id}" title="点击查看鉴赏卡 / 卸下">
        <img src="${getItemArtUrl(it)}" onerror="this.onerror=null;this.src='${getItemFallbackUrl(it)}'" />
        <span class="hero-slot-name txt-${rar.css}">${it.name}</span>
        <span class="hero-slot-label">+${it.level} · ${it.power}</span>
      </div>`;
    }).join('');

    $('hero-slots-grid').querySelectorAll('[data-hero-slot]').forEach((box) => {
      box.addEventListener('click', () => {
        const slot = box.dataset.heroSlot;
        const curId = state.heroEquip[slot];
        if (curId) { openInspectModal(curId); return; }
        const sel = getSelectedItem();
        if (sel) {
          const rec = getRecipe(sel.recipeId);
          const s = rec.equipSlot || (rec.category === 'weapon' ? 'weapon' : rec.subCat);
          if (s === slot) { toggleEquipHero(sel.id); return; }
        }
        showToast(`可点击【一键穿戴最强】，或在左侧选中一件【${HERO_SLOTS.find((x) => x.id === slot).label}】后在鉴赏卡中点击穿戴！`);
      });
    });

    $('hero-total-stats').innerHTML = `
      <span class="stat-chip cyan-text">出战总战力 ${hero.power}</span>
      <span class="stat-chip red-text">攻 ${hero.atk}</span>
      <span class="stat-chip cyan-text">防 ${hero.def}</span>
      <span class="stat-chip green-text">血 ${hero.hp}</span>
      <span class="stat-chip gold-text">暴 ${hero.crit}%</span>
    `;
    $('hero-elem-tags').innerHTML = `<span>已激活克制元素:</span>` +
      (hero.elemTags.length > 0 ? hero.elemTags.map(elemBadgeHtml).join('') : '<span style="color:var(--text-muted);">无（给武器防具附魔/镶嵌宝石可激活）</span>');

    renderExpeditionArena();

    $('boss-list-grid').innerHTML = EXPEDITIONS.map((b) => {
      const locked = state.realm < b.realmReq;
      const clears = state.bossClears[b.id] || 0;
      const weakHit = b.weakTags.filter((w) => hero.elemTags.includes(w));
      return `<div class="boss-card ${locked ? 'boss-locked' : ''} ${clears > 0 ? 'boss-cleared' : ''}">
        <div class="boss-head">
          <img src="${b.img}" alt="${b.name}" />
          <div style="min-width:0;flex:1;">
            <div style="font-size:10px;color:var(--cyan);">${b.dungeon} ${clears > 0 ? `· 已斩杀 ${clears} 次` : '· 首通双倍奖!'}</div>
            <div style="font-size:13px;font-weight:800;color:var(--gold);">${b.name}</div>
            <div style="font-size:11px;color:var(--text-dim);">推荐战力 <b class="${hero.power >= b.recPower ? 'green-text' : 'red-text'} pixel-num">${b.recPower}</b> · HP ${b.hp}</div>
          </div>
        </div>
        <div style="font-size:11px;color:var(--text-dim);">${b.desc}</div>
        <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-size:11px;">
          <span>元素弱点:</span>${b.weakTags.map(elemBadgeHtml).join('')}
          ${weakHit.length > 0 ? `<span class="green-text" style="font-size:10px;font-weight:700;">(已触发 +${weakHit.length * 35}%)</span>` : ''}
        </div>
        <button class="pixel-btn btn-small ${locked ? '' : 'btn-fire'}" data-fight-boss="${b.id}" ${locked || state.stamina < 1 || (battleSession && battleSession.timer) ? 'disabled' : ''}>
          ${locked ? `需晋升至${getRealmObj(b.realmReq).name}` : state.stamina < 1 ? '今日体力不足' : '发起远征试刀 (消耗 1 体力)'}
        </button>
      </div>`;
    }).join('');
    $('boss-list-grid').querySelectorAll('[data-fight-boss]').forEach((btn) => btn.addEventListener('click', () => startExpedition(btn.dataset.fightBoss)));
  }

  function renderSkillsTab() {
    $('skill-sp-avail').textContent = String(state.skillPoints);
    $('skill-bs-level').textContent = `Lv.${state.level} ${getTitleForLevel(state.level)}`;
    const branches = [
      { id: 'forge', title: '火锤宗师系 (锻造强化)', css: 'branch-forge' },
      { id: 'enchant', title: '秘法附魔系 (元素战魂)', css: 'branch-enchant' },
      { id: 'trade', title: '商道星运系 (委托拍卖)', css: 'branch-trade' },
    ];
    $('skill-tree-branches').innerHTML = branches.map((br) => {
      const skills = SKILL_TREE.filter((s) => s.branch === br.id);
      const spent = skills.reduce((a, s) => a + getSkillLv(s.id), 0);
      return `<div class="skill-branch-col ${br.css}">
        <div class="branch-title"><span>${br.title}</span><span class="tag-chip pixel-num">${spent} 点</span></div>
        ${skills.map((sk) => {
          const lv = getSkillLv(sk.id);
          const maxed = lv >= sk.maxLv;
          const levelLocked = state.level < sk.reqLevel;
          const canLearn = !maxed && !levelLocked && state.skillPoints > 0;
          const pips = Array.from({ length: sk.maxLv }, (_, i) => `<span class="skill-pip ${i < lv ? 'filled' : ''}"></span>`).join('');
          return `<div class="skill-card ${maxed ? 'skill-maxed' : lv > 0 ? 'skill-active' : ''} ${levelLocked ? 'skill-locked' : ''}">
            <div class="skill-card-head"><span class="skill-name">${sk.name}</span><span class="tag-chip pixel-num">Lv.${lv}/${sk.maxLv}</span></div>
            <div class="skill-pips">${pips}</div>
            <div class="skill-desc">${sk.desc(lv)}</div>
            <button class="pixel-btn btn-small ${canLearn ? 'btn-gold' : ''}" data-learn-skill="${sk.id}" ${!canLearn ? 'disabled' : ''}>
              ${maxed ? '已满级 MAX' : levelLocked ? `需铁匠 Lv.${sk.reqLevel}` : state.skillPoints > 0 ? '加点升级 (1 SP)' : '技能点不足'}
            </button>
          </div>`;
        }).join('')}
      </div>`;
    }).join('');
    $('skill-tree-branches').querySelectorAll('[data-learn-skill]').forEach((b) => b.addEventListener('click', () => upgradeSkill(b.dataset.learnSkill)));
  }

  function renderAchievementsTab() {
    const pts = getAchievementPoints();
    const doneCount = Object.keys(state.claimedAch).filter((k) => state.claimedAch[k]).length;
    const claimable = getClaimableAchievements();
    $('ach-pts-chip').textContent = `成就点: ${pts} (${doneCount}/${ACHIEVEMENTS.length})`;
    $('ach-summary-sub').innerHTML = `每 10 点成就点永久提供 <b>锻造品质分 +1 & 全店估价 +1%</b>（当前生效：品质 <b>+${Math.floor(pts / 10)}</b>，估价 <b>+${Math.floor(pts / 10)}%</b>）！`;
    $('btn-claim-all-ach').disabled = claimable.length === 0;
    $('btn-claim-all-ach').textContent = claimable.length > 0 ? `一键领取 (${claimable.length})` : '暂无可领奖励';

    const list = ACHIEVEMENTS.filter((a) => achCatFilter === 'all' || a.cat === achCatFilter);
    // Sort: claimable first, then in-progress, then already claimed
    list.sort((a, b) => {
      const rank = (x) => state.claimedAch[x.id] ? 2 : (getAchMetricValue(x.metric) >= x.target ? 0 : 1);
      return rank(a) - rank(b);
    });

    $('achievements-grid').innerHTML = list.map((a) => {
      const cur = Math.min(a.target, getAchMetricValue(a.metric));
      const claimed = !!state.claimedAch[a.id];
      const ready = !claimed && cur >= a.target;
      const pct = clamp(cur / a.target * 100, 0, 100);
      const rParts = [];
      if (a.reward.gold) rParts.push(`${a.reward.gold}G`);
      if (a.reward.gems) rParts.push(`${a.reward.gems}星钻`);
      if (a.reward.dust) rParts.push(`${a.reward.dust}尘`);
      if (a.reward.matId) rParts.push(`${MATERIALS[a.reward.matId].name}×${a.reward.matQty}`);
      if (a.reward.xp) rParts.push(`${a.reward.xp}XP`);

      return `<div class="ach-card ${ready ? 'ach-claimable' : claimed ? 'ach-done' : ''}">
        <div class="ach-head">
          <b class="${ready ? 'gold-text' : claimed ? 'green-text' : ''}" style="font-size:13px;">${claimed ? '✓ ' : ready ? '★ ' : ''}${a.name}</b>
          <span class="tag-chip chip-gold pixel-num">+${a.pts}点</span>
        </div>
        <div style="font-size:11px;color:var(--text-dim);">${a.desc}</div>
        <div class="ach-prog-row">
          <div class="mini-bar" style="flex:1;"><span style="width:${pct}%;background:${claimed ? 'var(--green)' : ready ? 'var(--gold)' : 'var(--cyan)'}"></span></div>
          <span class="pixel-num">${cur}/${a.target}</span>
        </div>
        <div style="font-size:10px;color:var(--cyan);">奖励: ${rParts.join(' + ')}</div>
        ${ready ? `<button class="pixel-btn btn-small btn-gold" data-claim-ach="${a.id}">领取成就奖励!</button>`
          : claimed ? `<div style="font-size:10px;color:var(--green);font-weight:700;">已达成并领取</div>` : ''}
      </div>`;
    }).join('');
    $('achievements-grid').querySelectorAll('[data-claim-ach]').forEach((b) => b.addEventListener('click', () => claimAchievement(b.dataset.claimAch)));
  }

  function renderWorkshopTab() {
    // 1. 5-Realm Progression Card
    const curRealm = getRealmObj();
    const nextStatus = checkNextRealmStatus();
    if (nextStatus) {
      const { next, reqs, allMet } = nextStatus;
      $('realm-progress-card').innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div>
            <div style="font-size:15px;font-weight:900;color:var(--gold);">当前境界：${curRealm.subtitle} · ${curRealm.name}</div>
            <div style="font-size:11px;color:var(--text-dim);margin-top:2px;">下一境界【${next.name}】解锁：${next.unlockDesc}</div>
          </div>
          <button id="btn-promote-realm" class="pixel-btn ${allMet ? 'btn-gold' : ''}" ${!allMet ? 'disabled' : ''}>
            ${allMet ? `★ 立即晋升【${next.name}】!` : '晋升条件未齐'}
          </button>
        </div>
        <div class="realm-reqs-grid">
          ${reqs.map((r) => `<span class="req-chip ${r.ok ? 'req-met' : ''}">${r.ok ? '✓' : '○'} ${r.label} (${Math.min(r.cur, r.need)}/${r.need})</span>`).join('')}
        </div>`;
      const pBtn = $('btn-promote-realm');
      if (pBtn) pBtn.addEventListener('click', promoteRealm);
    } else {
      $('realm-progress-card').innerHTML = `
        <div style="font-size:15px;font-weight:900;color:var(--gold);">★ 已登临终极境界：${curRealm.subtitle} · ${curRealm.name}！</div>
        <div style="font-size:12px;color:var(--text-dim);">全部 5 座秘境 Boss、最高 Lv.10 设施与无上限珍宝客流已全面开放，冲击 52 全典故图鉴与 42 项满成就吧！</div>`;
    }

    // 2. Hall of Fame (6 Showcase Pedestals)
    const showcased = state.inventory.filter((i) => i.showcased).slice(0, 6);
    $('hall-count').textContent = `${showcased.length} / 6`;
    let hallHtml = showcased.map((it) => {
      const rar = RARITIES[it.rarity];
      return `<div class="hall-pedestal rarity-${rar.css}" data-hall-id="${it.id}">
        <span class="rarity-pill pill-${rar.css}" style="font-size:9px;padding:0 4px;">${rar.code}</span>
        <img src="${getItemArtUrl(it)}" onerror="this.onerror=null;this.src='${getItemFallbackUrl(it)}'" />
        <div class="txt-${rar.css}" style="font-size:10px;font-weight:700;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${it.name}</div>
      </div>`;
    }).join('');
    for (let i = showcased.length; i < 6; i++) {
      hallHtml += `<div class="hall-pedestal empty-pedestal">空展位 #${i + 1}<br/>在神器鉴赏卡设为镇店</div>`;
    }
    $('hall-of-fame-grid').innerHTML = hallHtml;
    $('hall-of-fame-grid').querySelectorAll('[data-hall-id]').forEach((el) => el.addEventListener('click', () => openInspectModal(el.dataset.hallId)));

    // 3. Facility Upgrades
    const realmCap = curRealm.maxUpgradeLv;
    $('upgrade-cap-hint').textContent = `当前境界上限: Lv.${realmCap} / 10`;
    $('upgrades-grid').innerHTML = UPGRADES.map((u) => {
      const lv = state.upgrades[u.id] || 1;
      const maxed = lv >= u.maxLevel;
      const capped = !maxed && lv >= realmCap;
      const cost = getUpgradeCost(u, lv);
      return `<div class="upgrade-card">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <b style="color:var(--gold);font-size:13px;">${u.name}</b>
            <span class="tag-chip pixel-num">Lv.${lv}/${u.maxLevel}</span>
          </div>
          <div style="font-size:11px;color:var(--text-dim);margin-top:5px;">${u.effectText(lv)}</div>
        </div>
        <button class="pixel-btn btn-small ${maxed || capped ? '' : 'btn-gold'}" data-upgrade="${u.id}" ${maxed || capped || state.gold < cost ? 'disabled' : ''}>
          ${maxed ? '已满级 MAX' : capped ? `需晋升境界解锁 Lv.${lv + 1}` : `升级至 Lv.${lv + 1} (${cost}G)`}
        </button>
      </div>`;
    }).join('');
    $('upgrades-grid').querySelectorAll('[data-upgrade]').forEach((b) => b.addEventListener('click', () => buyUpgrade(b.dataset.upgrade)));

    // 4. Codex & Stats
    const discoveredCount = Object.keys(state.codex).length;
    $('codex-progress').textContent = `已锻造收集 ${discoveredCount} / ${RECIPES.length}`;
    $('stats-summary').innerHTML = `
      <span>境界: <b class="gold-text">${curRealm.name}</b></span>
      <span>等级: <b class="cyan-text pixel-num">Lv.${state.level}</b></span>
      <span>累计锻造: <b class="cyan-text pixel-num">${state.stats.forged}</b></span>
      <span>总营收: <b class="gold-text pixel-num">${state.stats.earnedGold.toLocaleString()}G</b></span>
      <span>SSR/UR: <b class="purple-text pixel-num">${state.stats.ssrCrafted}/${state.stats.urCrafted}</b></span>
      <span>成就点: <b class="gold-text pixel-num">${getAchievementPoints()}</b></span>
    `;
    $('codex-grid').innerHTML = RECIPES.map((r) => {
      const entry = state.codex[r.id];
      const rar = entry ? RARITIES[entry.highestRarity] : null;
      const fb = Sprites.renderMatrix(r.sprite, MATERIALS.steel_ingot.palette, null, 3);
      return `<div class="codex-card ${entry ? `rarity-${rar.css}` : 'undiscovered'}" title="${r.desc}">
        <img src="${Sprites.getRecipeImgUrl(r.id)}" onerror="this.onerror=null;this.src='${fb}'" alt="${r.name}" />
        <div style="font-size:11px;font-weight:700;">${state.unlockedRecipes[r.id] || entry ? r.name : '未解锁'}</div>
        <div style="font-size:10px;color:var(--text-dim);">${entry ? `最高 <b class="txt-${rar.css}">${entry.highestRarity}</b> · ${entry.count}件` : '尚未锻造'}</div>
      </div>`;
    }).join('');
  }

  function renderAll() {
    renderHUD();
    renderInventory();
    renderForgeTab();
    renderEnchantTab();
    renderGachaTab();
    renderMarketTab();
    renderCounterTab();
    renderExpeditionTab();
    renderSkillsTab();
    renderAchievementsTab();
    renderWorkshopTab();
  }

  function switchTab(tabId) {
    activeTab = tabId;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
    document.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabId}`));
    SFX.click();
    renderAll();
  }

  // =====================================================
  // EVENT WIRING & BOOTSTRAP
  // =====================================================

  function bindEvents() {
    document.querySelectorAll('.tab-btn').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
    $('hud-sp-badge').addEventListener('click', () => switchTab('skills'));
    $('hud-realm').addEventListener('click', () => switchTab('workshop'));

    $('btn-sound').addEventListener('click', () => {
      state.soundOn = !state.soundOn; SFX.setEnabled(state.soundOn); if (state.soundOn) SFX.click();
      saveGame(true); renderHUD();
    });
    $('btn-save').addEventListener('click', () => saveGame(false));
    $('btn-help').addEventListener('click', () => { SFX.click(); $('modal-help').classList.remove('hidden'); });
    $('btn-close-help').addEventListener('click', () => { SFX.click(); $('modal-help').classList.add('hidden'); });
    $('btn-reset').addEventListener('click', () => {
      if (confirm('确定要清空存档并重新开始星炉铁匠铺 v3.0 吗？')) {
        localStorage.removeItem(SAVE_KEY);
        state = createFreshState();
        rollMarketPrices(); generateCustomers(); ensureBounties();
        selectedItemId = null; inspectItemId = null; battleSession = null;
        WorkshopCanvas.syncState(state); saveGame(true); renderAll();
        showToast('已重置为全新 v3.0 铁匠铺存档！', 'success');
      }
    });

    // Multi-Dimensional Armory Controls
    $('inv-search').addEventListener('input', renderInventory);
    $('inv-filter-slot').addEventListener('change', renderInventory);
    $('inv-filter-rarity').addEventListener('change', renderInventory);
    $('inv-filter-elem').addEventListener('change', renderInventory);
    $('inv-sort').addEventListener('change', renderInventory);
    $('btn-sort-dir').addEventListener('click', () => {
      sortDir = sortDir === 'desc' ? 'asc' : 'desc';
      SFX.click(); renderInventory();
    });
    $('btn-quicksell-junk').addEventListener('click', quickSellJunk);

    // Inspect Showcase Card Modal
    $('btn-close-inspect').addEventListener('click', () => { SFX.click(); $('modal-inspect').classList.add('hidden'); });
    $('btn-insp-rename').addEventListener('click', () => {
      const item = state.inventory.find((i) => i.id === inspectItemId);
      const val = ($('insp-rename-input').value || '').trim();
      if (!item || !val) return;
      item.name = val.slice(0, 18);
      SFX.coin(); showToast(`已将神器重命名为【${item.name}】！`, 'success');
      saveGame(true); renderInspectModal(); renderAll();
    });
    $('btn-insp-showcase').addEventListener('click', () => toggleShowcase(inspectItemId));
    $('btn-insp-equip').addEventListener('click', () => toggleEquipHero(inspectItemId));
    $('btn-insp-enchant').addEventListener('click', () => {
      $('modal-inspect').classList.add('hidden');
      selectedItemId = inspectItemId;
      switchTab('enchant');
    });
    $('btn-insp-lock').addEventListener('click', () => {
      const item = state.inventory.find((i) => i.id === inspectItemId);
      if (!item) return;
      item.locked = !item.locked;
      SFX.click(); saveGame(true); renderInspectModal(); renderAll();
    });

    // Forge
    $('btn-start-forge').addEventListener('click', startForge);
    $('btn-hammer-hit').addEventListener('click', handleHammerStrike);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && forgeSession) { e.preventDefault(); handleHammerStrike(); }
    });
    $('btn-result-close').addEventListener('click', () => { SFX.click(); $('modal-forge-result').classList.add('hidden'); });
    $('btn-result-enchant').addEventListener('click', () => { $('modal-forge-result').classList.add('hidden'); switchTab('enchant'); });
    $('btn-result-inspect').addEventListener('click', () => {
      $('modal-forge-result').classList.add('hidden');
      if (selectedItemId) openInspectModal(selectedItemId);
    });

    // Enchant
    $('btn-ench-inspect').addEventListener('click', () => { if (selectedItemId) openInspectModal(selectedItemId); });
    $('btn-lock-item').addEventListener('click', () => {
      const item = getSelectedItem(); if (!item) return;
      item.locked = !item.locked; SFX.click(); saveGame(true); renderAll();
    });
    $('btn-add-affix').addEventListener('click', handleAddAffix);
    $('btn-strengthen').addEventListener('click', handleStrengthen);
    $('chk-use-charm').addEventListener('change', renderEnchantTab);
    $('btn-reforge').addEventListener('click', handleReforge);
    $('btn-infuse-gem').addEventListener('click', handleInfuseGem);

    // Gacha
    $('btn-pull-1').addEventListener('click', () => executeGacha(activeBannerId, 1));
    $('btn-pull-10').addEventListener('click', () => executeGacha(activeBannerId, 10));
    $('btn-exchange-gems').addEventListener('click', () => {
      if ((state.dailyGemExchanges || 0) >= 5) { SFX.fail(); showToast('今日金币换星钻已达 5 次上限，明日再来！', 'error'); return; }
      const cost = getNextGemExchangeCost();
      if (state.gold < cost) { SFX.fail(); showToast(`金币不足！需要 ${cost}G`, 'error'); return; }
      state.gold -= cost; state.gems += 1; state.dailyGemExchanges = (state.dailyGemExchanges || 0) + 1;
      SFX.coin(); showToast(`兑换成功！获得 1 星钻 (-${cost}G)`, 'success');
      saveGame(true); renderAll();
    });
    $('btn-reveal-all').addEventListener('click', revealAllCards);
    $('btn-close-gacha').addEventListener('click', () => { SFX.click(); $('modal-gacha').classList.add('hidden'); });
    $('btn-gacha-ok').addEventListener('click', () => { SFX.click(); $('modal-gacha').classList.add('hidden'); });
    $('btn-gacha-again').addEventListener('click', () => { if (lastGachaAction) executeGacha(lastGachaAction.bannerId, lastGachaAction.count); });

    // Market
    $('btn-refresh-market').addEventListener('click', () => {
      if (state.gold < 45) { SFX.fail(); showToast('刷新市场行情需要 45G！', 'error'); return; }
      state.gold -= 45; rollMarketPrices(); SFX.click(); showToast('商队带来了全新报价！', 'success');
      saveGame(true); renderAll();
    });
    $('btn-open-bag').addEventListener('click', () => {
      marketCatFilter = 'bag';
      document.querySelectorAll('[data-market-cat]').forEach((b) => b.classList.toggle('active', b.dataset.marketCat === 'bag'));
      SFX.click(); renderMarketTab();
    });
    document.querySelectorAll('[data-market-cat]').forEach((btn) => btn.addEventListener('click', () => {
      marketCatFilter = btn.dataset.marketCat;
      document.querySelectorAll('[data-market-cat]').forEach((b) => b.classList.toggle('active', b === btn));
      SFX.click(); renderMarketTab();
    }));

    // Counter & Auction
    $('btn-next-day').addEventListener('click', () => advanceDay(false));
    $('btn-direct-sell').addEventListener('click', directSellSelected);
    $('btn-open-auction').addEventListener('click', () => { SFX.click(); openAuctionModal(getSelectedItem()); });
    $('btn-auction-selected').addEventListener('click', () => { SFX.click(); openAuctionModal(getSelectedItem()); });
    $('btn-close-auction').addEventListener('click', () => {
      if (auctionSession && auctionSession.timer) clearInterval(auctionSession.timer);
      auctionSession = null; SFX.click(); $('modal-auction').classList.add('hidden');
    });

    // Expedition
    $('btn-auto-equip').addEventListener('click', autoEquipHero);

    // Skills
    $('btn-reset-skills').addEventListener('click', resetSkills);

    // Achievements
    $('btn-claim-all-ach').addEventListener('click', claimAllAchievements);
    document.querySelectorAll('[data-ach-cat]').forEach((btn) => btn.addEventListener('click', () => {
      achCatFilter = btn.dataset.achCat;
      document.querySelectorAll('[data-ach-cat]').forEach((b) => b.classList.toggle('active', b === btn));
      SFX.click(); renderAchievementsTab();
    }));
  }

  function init() {
    loadGame();
    SFX.setEnabled(state.soundOn);
    hydrateStaticIcons();
    WorkshopCanvas.init($('workshop-canvas'));
    WorkshopCanvas.syncState(state);
    bindEvents();
    renderAll();
  }

  window.addEventListener('DOMContentLoaded', init);
})();
