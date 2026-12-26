const fs = require('fs');

const BASE_DATA_URL = 'https://githubusercontent.com';

const FILES = {
    moc: `${BASE_DATA_URL}/ExcelOutput/ChallengeMazeConfig.json`,
    pf: `${BASE_DATA_URL}/ExcelOutput/ChallengeStoryMazeConfig.json`,
    as: `${BASE_DATA_URL}/ExcelOutput/ChallengeBossMazeConfig.json`,
    stages: `${BASE_DATA_URL}/ExcelOutput/StageConfig.json`,
    monsters: `${BASE_DATA_URL}/ExcelOutput/MonsterConfig.json`,
    templates: `${BASE_DATA_URL}/ExcelOutput/MonsterTemplateConfig.json`,
    eliteGroups: `${BASE_DATA_URL}/ExcelOutput/EliteGroup.json`,
    levelCurves: `${BASE_DATA_URL}/ExcelOutput/HardLevelGroup.json`,
    textMapVI: `${BASE_DATA_URL}/TextMap/TextMapVI.json`,
    textMapEN: `${BASE_DATA_URL}/TextMap/TextMapEN.json`
};

const ALL_ELEMENTS = ['Physical', 'Fire', 'Ice', 'Lightning', 'Wind', 'Quantum', 'Imaginary'];

function resolveName(nameObj, textMapVI, textMapEN) {
    if (!nameObj || !nameObj.Hash) return 'Unknown Boss';
    const hashKey = String(nameObj.Hash);
    return textMapVI[hashKey] || textMapEN[hashKey] || `Monster_${hashKey}`;
}

function parseValue(val, defaultVal = 0) {
    if (val === undefined || val === null) return defaultVal;
    if (typeof val === 'number') return val;
    if (typeof val === 'object' && val.Value !== undefined) return Number(val.Value);
    return Number(val) || defaultVal;
}

async function fetchJsonSafe(url, fallback = {}) {
    try {
        const res = await fetch(url);
        if (!res.ok) return fallback;
        return await res.json();
    } catch {
        return fallback;
    }
}

async function extractAllEndgameBosses() {
    console.log('⏳ Đang tải dữ liệu từ StarRailData...');

    const [
        mocData, pfData, asData,
        stagesData, monstersData, templatesData,
        eliteGroupsData, levelCurvesData,
        textMapVI, textMapEN
    ] = await Promise.all([
        fetchJsonSafe(FILES.moc),
        fetchJsonSafe(FILES.pf),
        fetchJsonSafe(FILES.as),
        fetchJsonSafe(FILES.stages),
        fetchJsonSafe(FILES.monsters),
        fetchJsonSafe(FILES.templates),
        fetchJsonSafe(FILES.eliteGroups),
        fetchJsonSafe(FILES.levelCurves),
        fetchJsonSafe(FILES.textMapVI),
        fetchJsonSafe(FILES.textMapEN)
    ]);

    const exportedBosses = [];
    const seenKeys = new Set();

    function parseStageBosses(modeName, challengeItem, stageId, sideLabel) {
        const stage = stagesData[stageId];
        if (!stage || !Array.isArray(stage.MonsterList)) return;

        const level = stage.Level || 95;
        const hardGroup = stage.HardLevelGroup || 1;
        const eliteGroupId = stage.EliteGroup || 1;

        const levelCurveEntry = levelCurvesData[hardGroup]?.[level] || {};
        const eliteEntry = eliteGroupsData[eliteGroupId] || {};

        stage.MonsterList.forEach((waveObj, waveIdx) => {
            Object.values(waveObj).forEach(monsterId => {
                const monster = monstersData[monsterId];
                if (!monster) return;

                const template = templatesData[monster.MonsterTemplateID];
                if (!template) return;

                const toughness = (parseValue(monster.StanceCount) || parseValue(template.StanceBase)) / 3;
                const isBoss = ['BigBoss', 'Boss'].includes(template.Rank) || toughness >= 90;
                if (!isBoss) return;

                const bossName = resolveName(monster.MonsterName, textMapVI, textMapEN);

                const baseHp = parseValue(template.HPBase, 10000);
                const finalHp = Math.round(
                    baseHp *
                    parseValue(monster.HPRatio, 1) *
                    parseValue(levelCurveEntry.HPRatio, 1) *
                    parseValue(eliteEntry.HPRatio, 1)
                );

                const baseSpd = parseValue(template.SpeedBase, 100);
                const curveSpdRatio = parseValue(levelCurveEntry.SpeedRatio, level >= 86 ? 1.32 : 1.0);
                const finalSpd = Number(((baseSpd * parseValue(monster.SpeedRatio, 1) + parseValue(monster.SpeedModifyValue, 0)) * curveSpdRatio).toFixed(1));

                const totalEffectRes = Math.round(
                    (parseValue(template.StatusResistanceBase, 0) +
                     parseValue(levelCurveEntry.StatusResistance, level >= 95 ? 0.30 : 0.20) +
                     parseValue(monster.StatusResistanceModifyValue, 0)) * 100
                );

                const weaknesses = monster.WeaknessList || template.WeaknessList || [];
                const overrideResMap = {};
                (monster.DamageTypeResistance || template.DamageTypeResistance || []).forEach(item => {
                    if (item.DamageType) overrideResMap[item.DamageType] = parseValue(item.Value, 0);
                });

                const elementalRes = {};
                ALL_ELEMENTS.forEach(elem => {
                    if (overrideResMap[elem] !== undefined) {
                        elementalRes[elem] = Math.round(overrideResMap[elem] * 100);
                    } else if (weaknesses.includes(elem)) {
                        elementalRes[elem] = 0;
                    } else {
                        elementalRes[elem] = 20;
                    }
                });

                const uniqueKey = `${modeName}_${challengeItem.ID}_${sideLabel}_${monsterId}`;
                if (seenKeys.has(uniqueKey)) return;
                seenKeys.add(uniqueKey);

                exportedBosses.push({
                    id: monsterId,
                    name: bossName,
                    mode: `${modeName} — Tầng ${challengeItem.Floor || '?'} (${sideLabel} - Wave ${waveIdx + 1})`,
                    challengeId: challengeItem.ID,
                    level: level,
                    maxHp: finalHp,
                    spd: finalSpd,
                    maxToughness: Math.round(toughness),
                    effectRes: totalEffectRes,
                    weaknesses: weaknesses,
                    elementalRes: elementalRes
                });
            });
        });
    }

    Object.values(mocData).forEach(item => {
        if (item.Floor >= 10) {
            if (item.MazeGroupID1) parseStageBosses('MoC', item, item.MazeGroupID1, 'Nửa Trên');
            if (item.MazeGroupID2) parseStageBosses('MoC', item, item.MazeGroupID2, 'Nửa Dưới');
        }
    });

    Object.values(pfData).forEach(item => {
        if (item.Floor >= 4) {
            if (item.MazeGroupID1) parseStageBosses('Pure Fiction', item, item.MazeGroupID1, 'Nửa Trên');
            if (item.MazeGroupID2) parseStageBosses('Pure Fiction', item, item.MazeGroupID2, 'Nửa Dưới');
        }
    });

    Object.values(asData).forEach(item => {
        if (item.Floor >= 4) {
            if (item.MazeGroupID1) parseStageBosses('Apocalyptic Shadow', item, item.MazeGroupID1, 'Nửa Trên');
            if (item.MazeGroupID2) parseStageBosses('Apocalyptic Shadow', item, item.MazeGroupID2, 'Nửa Dưới');
        }
    });

    exportedBosses.sort((a, b) => b.challengeId - a.challengeId);

    fs.writeFileSync('bosses.json', JSON.stringify(exportedBosses, null, 2), 'utf-8');
    console.log(`✅ Đã xuất ${exportedBosses.length} Boss ra file bosses.json.`);
}

extractAllEndgameBosses();
