import MatchResults from './MatchResults';
import { STAGES } from '../maps/campaign';
import VortexScene from './FloatingTiles';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import FieldGuide from './FieldGuide';
import GameBoard from './GameBoard';
import RaceMascot from './RaceMascot';
import { RACES } from '../constants/races';
import { MapRouteKey } from './MapRouteArtwork';
import { seaRoutes } from '../utils/mapRoutes';
import BoardDice from './BoardDice';
import { PLAYER_COLORS } from '../constants/playerColors';
import { mountainAttackMinimum } from '../utils/combatDice';
import { defendingDiceCount, useGameLogic } from '../hooks/useGameLogic';
import { buildingFamilies, buildingSupply, connectedDepots, TERRITORY_UPGRADES, nextTerritoryBuilds, upgradeBlock } from '../utils/territoryUpgrades';
import { TERRAIN } from '../utils/terrain';
import { advanceAllocation } from '../utils/commandPosts';
import { useAccount } from '../account/AccountContext';
import { titleName, victoryGold } from '../account/catalog';
import { getHQAbility, HQ_AIRDROP } from '../utils/hqAbilities';
import { PRACTICE_RACE_IDS, practiceLesson } from '../maps/training';
import './match.css';
import './board-hud.css';
import PlayerAvatar from './PlayerAvatar';

const TURN_PHASES = [['REINFORCE', 'Reinforce'], ['ATTACK', 'Attack / Transfer'], ['SPOILS', 'Spoils']];

function TroopTransferDialog({ decision, onConfirm, onCancel, paused, rolledDice }) {
  const dialogRef = useRef(null);
  const sliderRef = useRef(null);
  const [amount, setAmount] = useState(decision.initialAmount);
  const fortifying = decision.kind === 'fortify';
  const actionLabel = fortifying ? 'Transfer troops' : 'Advance troops';
  const { garrison, targetUnits } = fortifying
    ? { garrison: decision.sourceUnits - amount, targetUnits: amount }
    : advanceAllocation(decision, amount);

  useEffect(() => {
    if (paused) return;
    const dialog = dialogRef.current;
    const delay = rolledDice && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 850 : 0;
    const timer = window.setTimeout(() => {
      dialog.showModal();
      sliderRef.current.focus();
    }, delay);
    return () => {
      window.clearTimeout(timer);
      if (dialog.open) dialog.close();
    };
  }, [paused, rolledDice]);

  return (
    <dialog ref={dialogRef} className="match-dialog advance-dialog" aria-labelledby="advance-heading"
      onCancel={event => { event.preventDefault(); if (fortifying) onCancel(); }}>
      <h2 id="advance-heading">{actionLabel}</h2>
      <form onSubmit={event => { event.preventDefault(); onConfirm(amount); }}>
        <div className="advance-allocation" aria-live="polite">
          <span><strong>{garrison}</strong> Stay behind</span>
          <span><strong>{targetUnits}</strong> Move in</span>
        </div>
        <input ref={sliderRef} type="range" aria-label="Troops to move in" aria-valuetext={targetUnits + ' move in'}
          min={decision.minAdvance} max={decision.maxAdvance} value={amount}
          onChange={event => setAmount(Number(event.target.value))} />
        {fortifying && <p className="match-muted">
          Destination garrison: {decision.destinationUnits + targetUnits + decision.militia}
          {decision.militia > 0 && ' (includes 1 militia)'}
        </p>}
        <button type="submit" className="match-button primary">{actionLabel}</button>
        {fortifying && <button type="button" className="match-button" onClick={onCancel}>Cancel</button>}
      </form>
    </dialog>
  );
}

function ReinforcementLegend({ forecast, breakdown, placing, remaining }) {
  if (!forecast) return null;
  const totals = placing && breakdown ? breakdown : forecast;
  const raceBonus = totals.ancientBonus + totals.divinityBonus + totals.outpostBonus;
  return (
    <details className="board-reinforcements">
      <summary>
        <span>{placing ? 'Reinforcements' : 'Next turn'}</span>
        <strong>{placing ? remaining + ' left' : '+' + (totals.total + totals.depotBonus) + ' armies'}</strong>
      </summary>
      <dl>
        <div><dt>Base armies</dt><dd>+{totals.base}</dd></div>
        <div><dt>Connected supply ({totals.bestSupply})</dt><dd>+{totals.territoryBonus}</dd></div>
        {raceBonus > 0 && <div><dt>Race bonus</dt><dd>+{raceBonus}</dd></div>}
        <div><dt>Total to place</dt><dd>{totals.total}</dd></div>
        {totals.depotBonus > 0 && <div><dt>Placed by upgrades</dt><dd>+{totals.depotBonus}</dd></div>}
      </dl>
      <p>Every 3 supply in your strongest connected group adds one army.</p>
    </details>
  );
}

function getPrompt(state, activeName) {
  const { gamePhase, turnSubPhase, currentPlayer, humanPlayerId, openingPhase,
    selectedTerritoryId, claimableIds, transferIds, playerArmies, reinforcementsAvailable } = state;
  if (gamePhase === 'GAME_OVER') return 'Match complete';
  if (currentPlayer !== humanPlayerId) return activeName + ' is taking their turn.';
  if (gamePhase === 'SETUP_HQ') return 'Choose an owned territory for your headquarters.';
  if (gamePhase === 'SETUP_SELECTION') {
    if (openingPhase === 'hidden') return 'Choose your first territory. Picks are revealed together.';
    if (state.claimAdjacentOnly) return 'Claim a highlighted territory next to your land.';
    if (state.setupRules.expansion === 'connected' && territoriesOwned(state)) {
      return 'Your borders are blocked. Claim any open territory to start a new foothold.';
    }
    return 'Claim any open territory.';
  }
  if (gamePhase === 'SETUP_DISTRIBUTION') return 'Deploy your reserves. ' + playerArmies[humanPlayerId] + ' left.';
  if (turnSubPhase === 'REINFORCE') return 'Place reinforcements. ' + reinforcementsAvailable + ' left.';
  if (turnSubPhase === 'SPOILS') return 'Place spoils on your territories. ' + reinforcementsAvailable + ' left.';
  if (selectedTerritoryId === null) {
    if (turnSubPhase === 'ATTACK' && state.roundStats?.battles > 0) {
      return 'You can keep attacking. Select another territory with at least two armies.';
    }
    return 'Select an owned territory with at least two armies.';
  }
  if (!claimableIds?.length && !transferIds.length) return 'No legal targets from here. Try another territory.';
  return turnSubPhase === 'ATTACK' ? 'Click an enemy to attack, or a green-outlined ally to transfer and finish attacking.' : 'Click a green-outlined ally to transfer.';
}

function territoriesOwned(state) {
  return state.territories.some(territory => territory.owner === state.humanPlayerId);
}

function BattleDetails({ result }) {
  const hasDetails = result.militiaSaved || result.watchtowerReroll || result.headquartersBonus || result.mountainBonus || result.huntingBonus || result.upgradeAttack
    || result.marshLimit || result.comebackTriggered || result.armorSaved || result.overwhelmSaved
    || result.mycelianBonus || result.forestBonus || result.foresight || result.beachhead;
  if (!hasDetails) return null;
  return (
    <section className="match-battle" aria-label="Combat effects">
      {result.headquartersBonus && <p className="match-muted">HQ defense granted a second die.</p>}
      {result.mountainBonus && <p className="match-muted">{result.mountainLastStand ? 'A lone mountain defender must lose both comparisons to fall.' : 'Mountain defense granted a second die.'}</p>}
      {result.upgradeAttack > 0 && <p className="match-muted">Your territory upgrade added +1 to the highest attack die.</p>}
      {result.huntingBonus > 0 && <p className="match-muted">Hunting supplies added +1 to the highest attack die.</p>}
      {result.marshLimit && <p className="match-muted">Marsh limited the attack to two dice.</p>}
      {result.comebackTriggered && <p className="match-muted">Comeback turned one lost comparison into a win.</p>}
      {result.militiaSaved && <p className="match-muted">Bastion militia absorbed one loss.</p>}
      {result.watchtowerReroll && <p className="match-muted">Defense building rerolled one die.</p>}
      {result.armorSaved && <p className="match-muted">Reinforced Armor saved one defending army.</p>}
      {result.overwhelmSaved && <p className="match-muted">Overwhelm saved one attacking army.</p>}
      {result.mycelianBonus > 0 && <p className="match-muted">Proliferation granted one army.</p>}
      {result.forestBonus && !result.mycelianBonus && <p className="match-muted">Forest capture counts twice toward Proliferation.</p>}
      {result.beachhead && <p className="match-muted">Beachhead left two armies at the source.</p>}
    </section>
  );
}

const STARTER_RACES = RACES.filter(race => PRACTICE_RACE_IDS.includes(race.id));

function PracticeMessage({ raceId, speaker, color, rival = false, children }) {
  return (
    <div className={'training-dialogue ' + (rival ? 'training-dialogue-blue' : 'training-dialogue-player')}>
      <div className={'training-mascot' + (rival ? ' training-mascot-rival' : '')} style={{ '--owner': color }}>
        <RaceMascot raceId={raceId} animated />
      </div>
      <div className="training-bubble">
        <p className="training-speaker">{speaker}</p>
        <p>{children}</p>
      </div>
    </div>
  );
}

function Skirmish({ gameConfig, onLeave, onRematch, matchNumber, onPracticeComplete, firstPractice }) {
  const training = Boolean(gameConfig?.training);
  const stage = STAGES[gameConfig?.campaignIndex];
  const { gameState: state, actions } = useGameLogic(gameConfig);
  const { account, setName, setPracticeRace: savePracticeRace } = useAccount();
  const [practiceStarted, setPracticeStarted] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [practiceName, setPracticeName] = useState(() =>
    !firstPractice || account?.customName || account?.provider === 'google' ? account?.name || 'Commander' : '');
  const replay = training && (!firstPractice || matchNumber > 0);
  const profileReady = Boolean(state.playerProfiles[state.humanPlayerId]);
  const [practiceRace, setPracticeRace] = useState(() => replay ? account?.practiceRace || 'human' : null);
  const startPractice = () => {
    if (!profileReady || !practiceRace) return;
    if (!replay) savePracticeRace(practiceRace);
    actions.startPracticeOpening(practiceName, practiceRace);
    setPracticeStarted(true);
  };
  const [nameError, setNameError] = useState('');
  const [postSeen, setPostSeen] = useState(false);
  const [paidDropId, setPaidDropId] = useState(null);
  const lesson = training ? practiceLesson(state, practiceStarted, postSeen) : null;
  const placementNotice = lesson?.action === 'acknowledge'
    && ['blue-reinforce', 'blue-spoils'].includes(state.trainingNotice?.kind);
  const intro = lesson?.step === 0;
  const firstMove = lesson?.action === 'blue-claim' && state.territories.every(t => !t.owner);
  const rivalMessage = intro
    ? replay ? 'Forget something, ' + practiceName + '? Very well. Let me show you the basics again.'
      : practiceName ? 'What banner do you fight under, ' + practiceName + '?'
      : 'So you have decided to fight me? Very well. Who do I have the privilege of defeating today?'
    : firstMove ? 'Let us play.'
      : lesson?.action === 'blue-claim' ? 'My move.' : lesson?.rivalLine;
  const submitPracticeName = async event => {
    event.preventDefault();
    let result;
    try {
      const { validateCommanderName } = await import('../utils/commanderName');
      result = validateCommanderName(nameDraft);
    } catch {
      setNameError('Could not check your name. Try again.');
      return;
    }
    const { name, error } = result;
    setNameError(error || '');
    if (name) {
      setName(name);
      setPracticeName(name);
    }
  };
  const lessonTerrain = TERRAIN[lesson?.terrain];
  const trainingTargets = lesson?.targets ?? (lesson?.target != null ? [lesson.target] : []);
  const clickTerritory = id => {
    if (training && !trainingTargets.includes(id)) return;
    actions.handleTerritoryClick(id);
  };
  const { awardVictory } = useAccount();
  const [showResults, setShowResults] = useState(true);
  const [reward, setReward] = useState(0);
  const [iso, setIso] = useState(gameConfig?.raisedBoard ?? true);
  const [showRoster, setShowRoster] = useState(false);
  const [territoryMenu, setTerritoryMenu] = useState(null);
  const [inspectedId, setInspectedId] = useState(null);
  const [showTerrain, setShowTerrain] = useState(true);
  const [guideOpen, setGuideOpen] = useState(false);
  const menuRef = useRef(null);
  const { territories, gamePhase, turnSubPhase, currentPlayer, humanPlayerId, playerProfiles,
    timeLeft, selectedTerritoryId, lastCombatResult, combatLog,
    lostHeadquarters, setupRules, paused, reinforcementBreakdown, reinforcementForecast,
    commandScore, winnerId, pendingTransfer, commandPosts, supply, hasSupplyTarget } = state;

  const playerIds = useMemo(() => Object.keys(playerProfiles).map(Number), [playerProfiles]);
  const ownColor = gameConfig?.playerColor || 1;
  const playerColorMap = useMemo(() => {
    const botColors = [1, 2, 3, 4, 5, 6].filter(color => color !== ownColor);
    const colors = { [humanPlayerId]: ownColor };
    playerIds.filter(id => id !== humanPlayerId).forEach((id, i) => { colors[id] = botColors[i]; });
    return colors;
  }, [humanPlayerId, ownColor, playerIds]);
  useEffect(() => {
    const menu = menuRef.current;
    if (paused && !menu.open) menu.showModal();
    if (!paused && menu.open) menu.close();
  }, [paused]);
  useEffect(() => {
    setTerritoryMenu(null);
  }, [currentPlayer, gamePhase, turnSubPhase, paused]);

  const playerName = id => id === humanPlayerId ? 'You' : (playerProfiles[id]?.name || 'Commander');
  const menuTerritory = territories.find(t => t.id === territoryMenu?.id);
  const wheelSize = territoryMenu ? Math.min(440, window.innerWidth - 16, window.innerHeight - 16) : 0;
  const upgradeLesson = lesson?.action === 'practice-upgrade';
  const menuTerrain = TERRAIN[menuTerritory?.terrain] || TERRAIN.plains;
  const humanTurn = currentPlayer === humanPlayerId;
  const isFinished = gamePhase === 'GAME_OVER';
  const isSetup = gamePhase.startsWith('SETUP');
  const isHQSelection = gamePhase === 'SETUP_HQ';
  const highlighted = trainingTargets.length ? trainingTargets : [lesson?.highlight ?? paidDropId];
  const trainingTargetName = training && highlighted.map(id => territories.find(t => t.id === id)?.name).filter(Boolean).join(' or ');
  const battle = lastCombatResult
    && (lastCombatResult.attacker === humanPlayerId || lastCombatResult.defender === humanPlayerId);
  const [dismissedRollId, setDismissedRollId] = useState(null);
  const rollId = battle ? lastCombatResult.rollId : null;
  useEffect(() => {
    if (rollId == null) return;
    const timer = window.setTimeout(() => setDismissedRollId(rollId), 2200);
    return () => window.clearTimeout(timer);
  }, [rollId]);
  const showBattle = battle && dismissedRollId !== rollId && (!training || lesson.step <= 5);
  const selected = territories.find(t => t.id === selectedTerritoryId);
  const comebackChance = humanTurn && turnSubPhase === 'ATTACK'
    && lastCombatResult?.attacker === humanPlayerId && lastCombatResult.sourceId === selectedTerritoryId
    ? lastCombatResult.nextComebackChance : 0;
  const inspected = territories.find(t => t.id === inspectedId) || selected;
  const inspectedTerrain = TERRAIN[inspected?.terrain];
  const hasTerrain = territories.some(t => t.terrain);
  const hasHQ = territories.some(t => t.owner === humanPlayerId && t.isHeadquarters);
  const ownAbility = getHQAbility(playerProfiles[humanPlayerId]?.hqAbility);
  const dropWait = supply ? Math.max(0, (supply.hqReady[humanPlayerId] || 1) - supply.round) : 0;
  const abilityUnavailable = ownAbility.id === HQ_AIRDROP && !state.supplyDropsEnabled ? 'Airdrops disabled'
    : dropWait ? 'Ready in ' + dropWait + (dropWait === 1 ? ' round' : ' rounds')
      : ownAbility.id === HQ_AIRDROP && !hasSupplyTarget ? 'No frontline target' : null;
  const inspectedDrop = supply?.drops.find(drop => drop.territoryId === inspected?.id);
  const playerRace = playerProfiles[humanPlayerId]?.race.id;
  const menuBuilds = menuTerritory ? nextTerritoryBuilds(menuTerritory, playerRace) : [];
  const menuTiers = menuTerritory?.upgrade
    ? buildingFamilies(menuTerritory.terrain, playerRace).find(tiers => tiers.includes(menuTerritory.upgrade))
    : undefined;
  const winningPlayer = isFinished ? winnerId : null;
  useEffect(() => {
    if (training || winningPlayer !== humanPlayerId) return;
    const amount = victoryGold(gameConfig);
    setReward(awardVictory(`${gameConfig.startedAt}:${matchNumber}`, amount, gameConfig.campaignIndex));
  }, [training, winningPlayer, humanPlayerId, gameConfig, matchNumber, awardVictory]);
  const setupPhases = [
    ['SETUP_SELECTION', 'Claim'],
    ['SETUP_HQ', 'Headquarters'],
    ['SETUP_DISTRIBUTION', 'Deploy']
  ].filter(([id]) => (id !== 'SETUP_SELECTION' || setupRules.claimMode !== 'random')
    && (id !== 'SETUP_HQ' || setupRules.headquarters));
  const phases = isSetup ? setupPhases : TURN_PHASES;
  const activePhase = isSetup ? gamePhase : turnSubPhase === 'FORTIFY' ? 'ATTACK' : turnSubPhase;

  const turnBar = <>
        <div className="match-turn" style={{ '--owner': PLAYER_COLORS[playerColorMap[currentPlayer]] }}>
          {stage && <strong className="campaign-location">{stage.index + 1} · {stage.name}</strong>}
          <span className="owner-dot" />
          <span>{lesson?.step === 10 ? 'Practice complete' : training ? (!practiceStarted ? 'Guided practice' : humanTurn ? 'Player 2 / Your turn' : 'Player 1 / Blue turn') : isFinished ? 'Match complete' : humanTurn ? 'Your turn' : playerName(currentPlayer) + '’s turn'}</span>
          {!isFinished && timeLeft !== null && <span className="match-clock" data-urgent={timeLeft <= 5}>{timeLeft}s</span>}
        </div>
        {!isFinished && (
          <ol className="match-phases" aria-label="Match phase">
            {phases.map(([id, label]) => (
              <li key={id} aria-current={id === activePhase ? 'step' : undefined}>{label}</li>
            ))}
          </ol>
        )}
  </>;
  return (
    <div data-view={training ? undefined : iso ? "iso" : "top"} className={training ? "match-shell match-training" : "match-shell"}
      onContextMenuCapture={event => event.preventDefault()}>
      {training && <VortexScene />}
      <header className="match-header">
        {isFinished
          ? <button className="match-button" onClick={() => setShowResults(true)}>Results</button>
          : <button className="match-button" onClick={actions.pause}>Menu</button>}
        {training || !iso ? turnBar : null}
        {!training && <nav className="players-strip" aria-label="Commanders">
          {playerIds.map(id => {
            const race = playerProfiles[id].race;
            const owned = territories.filter(t => t.owner === id);
            return <button key={id} aria-current={currentPlayer === id} title={playerName(id) + ' · ' + race.name}
              style={{ '--owner': PLAYER_COLORS[playerColorMap[id]] }} onClick={() => setShowRoster(v => !v)}>
              {id === humanPlayerId && account?.equipped?.avatar && account.equipped.avatar !== 'default'
                ? <PlayerAvatar account={account}/> : <RaceMascot raceId={race.portraitId || race.id}/>}
              <span><strong>{playerName(id)}</strong>{commandPosts ? (commandScore[id] || 0) + '/5' : owned.length + ' tiles'}</span>
            </button>
          })}
        </nav>}
        {!training && <div className="camera-switch" role="group" aria-label="Board view">
          <button aria-pressed={!iso} onClick={() => {setIso(false); setTerritoryMenu(null);}}>Top down</button>
          <button aria-pressed={iso} onClick={() => {setIso(true); setTerritoryMenu(null);}}>Isometric</button>
        </div>}
        {!training && <button className="match-button roster-toggle" aria-expanded={showRoster} aria-controls="commander-roster"
          onClick={() => setShowRoster(open => !open)}>Commanders</button>}
      </header>

      <div className="match-body">
        <main className="match-map" data-board={gameConfig?.boardBackground || 'bg-standard'} aria-label="Territory map"
          onClick={placementNotice ? actions.acknowledgePracticeNotice : undefined}>
          {!training && <svg className="board-ocean" width="100%" height="100%" aria-hidden="true">
            <defs><pattern id="open-sea" width="580" height="580" patternUnits="userSpaceOnUse" viewBox="0 0 100 100">
              <image href="/materials.png" x="-1" y="-1" width="204" height="204"/>
            </pattern></defs>
            <rect width="100%" height="100%" fill="url(#open-sea)"/>
          </svg>}
          <div className="match-board-stage">
            <GameBoard onTerritoryMenu={(id, x, y) => setTerritoryMenu({ id, x, y })}
              menuTerritoryId={territoryMenu?.id} raisedBoard={iso} onViewChange={training ? undefined : setIso} fitZoom={training ? .88 : 1} gameState={state} onHexClick={clickTerritory} trainingTargets={training ? (upgradeLesson ? [lesson.highlight] : trainingTargets) : undefined}
              trainingHighlight={lesson?.highlight ?? paidDropId} revealTrainingPost={lesson?.action === 'reveal-post'} hideTrainingPost={!!state.trainingNotice?.final && lesson?.action !== 'reveal-post'}
              onInspectTerritory={setInspectedId} playerColorMap={playerColorMap}
              mapSize={gameConfig?.mapSize} combatHighlight={showBattle ? lastCombatResult : null} combatPreview={lesson?.attackPreview}
              showTerrain={showTerrain} />
            {!training && isSetup && <div className="touch-hint">Drag to pan &middot; Pinch to zoom &middot; Hold a tile for actions</div>}
            {showBattle && <BoardDice result={lastCombatResult} playerName={playerName} />}
            <ReinforcementLegend forecast={reinforcementForecast} breakdown={reinforcementBreakdown}
              placing={humanTurn && turnSubPhase === 'REINFORCE'} remaining={state.reinforcementsAvailable} />
            {hasTerrain && (
              <button className="match-button terrain-toggle" aria-pressed={showTerrain}
                onClick={() => setShowTerrain(show => !show)}>Terrain</button>
            )}
            {!!(state.routes?.borders?.length || seaRoutes(state.routes).length) && (
              <details className="match-route-key">
                <summary>Map routes</summary>
                <div><MapRouteKey routes={state.routes} /></div>
              </details>
            )}
          </div>
          {menuTerritory && !paused && (
            <div className="territory-wheel-backdrop" onClick={() => setTerritoryMenu(null)}>
              <section className="territory-wheel" aria-label="Territory actions" style={{
                width: wheelSize,
                left: Math.max(8, Math.min(territoryMenu.x - wheelSize / 2, window.innerWidth - wheelSize - 8)),
                top: Math.max(8, Math.min(territoryMenu.y - wheelSize / 2, window.innerHeight - wheelSize - 8))
              }} onClick={event => event.stopPropagation()} onKeyDown={event => {
                if (event.key === 'Escape') setTerritoryMenu(null);
              }}>
                <button className="territory-wheel-sector territory-wheel-close" aria-label="Close territory menu"
                  autoFocus onClick={() => setTerritoryMenu(null)}><span>Close</span></button>
                <div className="territory-wheel-info" title={menuTerrain.description}>
                  <strong>{menuTerritory.name || menuTerrain.label}</strong>
                  <p>{menuTerritory.owner ? playerName(menuTerritory.owner) : 'Unclaimed'} · {menuTerritory.units} armies</p>
                  <p>{menuTerrain.label} · {(menuTerrain.supply ?? 1) + buildingSupply(menuTerritory, territories, state.adjacencyMap)} supply</p>
                  <p className="territory-wheel-description">{menuTerrain.description}</p>
                  {menuTerritory.upgrade && <>
                    <strong>{TERRITORY_UPGRADES[menuTerritory.upgrade].name}</strong>
                    {menuTiers?.length > 1 && <p>Tier {menuTiers.indexOf(menuTerritory.upgrade) + 1} of {menuTiers.length}</p>}
                  </>}
                </div>
                {humanTurn && menuTerritory.owner === humanPlayerId && isHQSelection
                  && (!training || trainingTargets.includes(menuTerritory.id)) && (
                  <button className="territory-wheel-sector territory-wheel-hq" onClick={() => {
                    actions.handleTerritoryClick(menuTerritory.id);
                    actions.confirmHeadquarters();
                    setTerritoryMenu(null);
                  }}><span>Set HQ</span></button>
                )}
                {humanTurn && gamePhase === 'GAME_LOOP' && !pendingTransfer && !state.trainingNotice
                  && menuTerritory.owner === humanPlayerId && menuTerritory.isHeadquarters
                  && (!training || lesson?.action === 'call-drop') && (
                  <button className="territory-wheel-sector territory-wheel-hq" title={ownAbility.description}
                    disabled={Boolean(abilityUnavailable)} onClick={() => {
                      actions.useHQAbility();
                      setTerritoryMenu(null);
                    }}>
                    <span>{ownAbility.id === HQ_AIRDROP ? "Call airdrop" : ownAbility.name}{abilityUnavailable && <small>{abilityUnavailable}</small>}</span>
                  </button>
                )}
                {humanTurn && menuTerritory.owner === humanPlayerId && !isSetup && turnSubPhase === 'REINFORCE'
                  && !menuTerritory.isHeadquarters && !menuTerritory.isCommandPost
                  && (!upgradeLesson || menuTerritory.id === lesson.highlight) && menuBuilds.length > 0 && (
                    <BuildChoices key={menuTerritory.id} kinds={training ? menuBuilds.slice(0, 3) : menuBuilds}
                      territory={menuTerritory} state={state} race={playerRace}
                      onClose={() => setTerritoryMenu(null)}
                      onBuild={kind => {
                        actions.buildTerritoryUpgrade(menuTerritory.id, kind);
                        setTerritoryMenu(null);
                      }} />
                  )}
              </section>
            </div>
          )}
          {inspectedId != null && inspected?.owner > 0 && inspected.owner !== humanPlayerId && !territoryMenu && !paused && (
            <EnemyEffects territory={inspected} state={state} drop={inspectedDrop} />
          )}
          {lesson && (
            <section className="training-card" aria-label="Tutorial instructions">
              <header className="training-card-heading">
                {intro ? 'Before the battle' : lesson.step === 10 ? 'Practice complete' : 'Lesson ' + lesson.step + ' of 9'}
              </header>
              <div className="training-messages" aria-live="polite">
                {rivalMessage && (
                  <PracticeMessage key={rivalMessage} rival raceId="cyborg" speaker="Cyborg" color={PLAYER_COLORS[1]}>
                    {rivalMessage}
                  </PracticeMessage>
                )}
                {!intro && lesson.action !== 'blue-claim' && (
                  <PracticeMessage key={lesson.title} raceId={practiceRace || 'human'} speaker={practiceName || 'Commander'} color={PLAYER_COLORS[ownColor]}>
                    {lesson.text}
                  </PracticeMessage>
                )}
              </div>
              {intro && replay && (
                <button type="button" className="match-button primary training-action"
                  disabled={!profileReady} onClick={startPractice}>Start practice</button>
              )}
              {intro && !replay && !practiceName && (
                <form className="training-name-form" onSubmit={submitPracticeName}>
                  <label htmlFor="training-commander-name">Commander name</label>
                  <input id="training-commander-name" value={nameDraft} onChange={event => {
                    setNameDraft(event.target.value);
                    setNameError('');
                  }} autoComplete="off" maxLength={40} autoFocus
                    aria-invalid={Boolean(nameError)} aria-describedby={nameError ? 'training-name-error' : undefined} />
                  {nameError && <p id="training-name-error" role="alert">{nameError}</p>}
                  <button className="match-button primary training-action">Continue</button>
                </form>
              )}
              {intro && !replay && practiceName && (
                <fieldset className="training-races">
                  <legend>Choose your race</legend>
                  {STARTER_RACES.map(race => (
                    <label key={race.id}>
                      <input type="radio" name="practice-race" value={race.id}
                        checked={practiceRace === race.id} onChange={() => setPracticeRace(race.id)} />
                      <RaceMascot raceId={race.portraitId || race.id} />
                      <span>{race.name}</span>
                    </label>
                  ))}
                  <button type="button" className="match-button primary training-action" disabled={!profileReady || !practiceRace}
                    onClick={startPractice}>Let us play</button>
                </fieldset>
              )}
              {lessonTerrain && (
                <aside className="training-terrain" aria-label="Territory details" style={{ '--terrain-tint': lessonTerrain.color }}>
                  <header className="training-terrain-heading">
                    <span className="training-terrain-hex" aria-hidden="true" />
                    <div>
                      <strong>{trainingTargetName || lessonTerrain.label}</strong>
                      <span>{lessonTerrain.label}</span>
                    </div>
                    <span className="training-terrain-supply">{lessonTerrain.supply ?? 1} supply</span>
                  </header>
                  <p>{lessonTerrain.description}</p>
                </aside>
              )}
              {upgradeLesson && <button type="button" className="match-button training-action" onClick={event => {
                const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
                setTerritoryMenu({ id: lesson.highlight, x: left + width / 2, y: top + height / 2 });
              }}>Open woods actions</button>}
              {!lessonTerrain && trainingTargetName && <p className="training-target"><span />{trainingTargetName}</p>}
              {state.gamePhase === 'SETUP_HQ' && practiceStarted && postSeen && (
                <button className="match-button primary training-action" disabled={selectedTerritoryId === null}
                  onClick={actions.confirmHeadquarters}>Confirm HQ</button>
              )}
              {placementNotice && (
                <button type="button" className="training-tap" onClick={event => {
                  event.stopPropagation();
                  actions.acknowledgePracticeNotice();
                }}>Click anywhere on the map to continue</button>
              )}
              {lesson.action === 'acknowledge' && !placementNotice && (
                <button className="match-button primary training-action" onClick={actions.acknowledgePracticeNotice}>Continue</button>
              )}
              {lesson.action === 'reveal-post' && (
                <button className="match-button primary training-action" onClick={() => { actions.acknowledgePracticeNotice(); setPostSeen(true); }}>Set up my HQ</button>
              )}
              {lesson.action === 'roll-defense' && (
                <button className="match-button primary training-action" onClick={actions.rollPracticeDefense}>Roll defense dice</button>
              )}
              {lesson.action === 'hold-post' && (
                <button className="match-button primary training-action" onClick={actions.advancePracticeRound}>Hold for another turn</button>
              )}
              {lesson.action === 'next-payout' && (
                <button className="match-button primary training-action" onClick={() => {
                  if (state.supply.round === 2) setPaidDropId(lesson.payoutTarget);
                  actions.advancePracticeRound();
                }}>See HQ payout</button>
              )}
              {lesson.step === 10 && <div className="training-actions">
                <button className="match-button primary training-action" onClick={onPracticeComplete}>{account ? 'Play Skirmish' : 'Main menu'}</button>
                <button className="match-button" onClick={onRematch}>Practice again</button>
              </div>}
            </section>
          )}
        </main>
        {!training && <aside className="match-sidebar">
          <section className={'match-roster' + (showRoster ? ' is-open' : '')} id="commander-roster" aria-label="Commanders">
            <div className="roster-heading">
              <h2>Commanders</h2>
              <button className="match-button roster-toggle" onClick={() => setShowRoster(false)}>Close</button>
            </div>
            {playerIds.map(id => {
              const owned = territories.filter(t => t.owner === id);
              const hq = owned.find(t => t.isHeadquarters);
              const { race } = playerProfiles[id];
              return (
                <div key={id} className="commander" data-active={id === currentPlayer}
                  style={{ '--owner': PLAYER_COLORS[playerColorMap[id]] }}>
                  <details>
                    <summary>
                      <RaceMascot raceId={race.portraitId || race.id} />
                      <span className="commander-name">
                        <strong>{playerName(id)}</strong>
                        <span>{race.name}{id === humanPlayerId ? ' · ' + titleName(gameConfig?.commanderTitle) : ''}</span>
                      </span>
                      {hq && <span className="hq-status">HQ</span>}
                      {lostHeadquarters[id] && <span className="hq-status lost">HQ lost</span>}
                    </summary>
                    <div className="commander-ability">
                      <strong>{race.bonusName}</strong>
                      <p>{race.bonusDesc}</p>
                      <p>{race.drawback}</p>
                      {setupRules.headquarters && <p>HQ ability: {getHQAbility(playerProfiles[id].hqAbility).name}</p>}
                    </div>
                  </details>
                  <div className="commander-stats">
                    <span><strong>{owned.reduce((total, t) => total + t.units, 0)}</strong> armies</span>
                    <span><strong>{owned.length}</strong> territories</span>
                    {commandPosts && <span><strong>{commandScore[id] || 0}/5</strong> points</span>}
                  </div>
                </div>
              );
            })}
          </section>
          <section className="match-orders" aria-label="Turn controls">
            {iso && turnBar}
            {isFinished ? (
              <div className="match-action-row">
                <strong>{winningPlayer === humanPlayerId ? 'Victory' : winningPlayer ? playerName(winningPlayer) + ' wins' : 'Draw'}</strong>
                {commandPosts && winningPlayer && (commandScore[winningPlayer] || 0) >= 5 && (
                  <p className="match-muted">Won by holding capture points.</p>
                )}
                {reward > 0 && <p className="match-muted">+{reward} gold added to your store balance.</p>}
                {stage && (
                  <button className="match-button primary" onClick={onLeave}>
                    {winningPlayer === humanPlayerId && stage.index === STAGES.length - 1 ? 'Campaign complete' : 'Campaign map'}
                  </button>
                )}
                <button className={stage ? 'match-button' : 'match-button primary'} onClick={onRematch}>Rematch</button>
              </div>
            ) : (
              <div className="match-action-row">
                <div>
                  {!training && <p className="match-prompt">{getPrompt(state, playerName(currentPlayer))}</p>}
                  {supply && !isSetup && (
                    <div className="match-supply">
                      <p>Round {supply.round}{supply.drops.length > 0
                        && ' \u00b7 ' + supply.drops.length + (supply.drops.length === 1 ? ' marked drop' : ' marked drops')}</p>
                      {inspectedDrop && <p className="match-muted">Hold this territory through round {inspectedDrop.dueRound} for +{inspectedDrop.armies} armies.</p>}
                      {humanTurn && hasHQ && !pendingTransfer && ownAbility.id !== HQ_AIRDROP && (
                        <button className="match-button" disabled={dropWait > 0} title={ownAbility.description}
                          onClick={actions.useHQAbility}>
                          {dropWait ? ownAbility.name + ' in ' + dropWait + (dropWait === 1 ? ' round' : ' rounds') : 'Use ' + ownAbility.name + ' ' + ownAbility.glyph}
                        </button>
                      )}
                      {humanTurn && hasHQ && ownAbility.id === HQ_AIRDROP && state.supplyDropsEnabled && (
                        <p className="match-muted">Hold or right-click your HQ for Airdrop.</p>
                      )}
                    </div>
                  )}
                  {comebackChance > 0 && (
                    <p className="match-muted">{comebackChance}% comeback chance if the next roll against the same territory wins no comparisons.</p>
                  )}
                  {humanTurn && !isSetup && turnSubPhase === 'REINFORCE' && reinforcementBreakdown && (
                    <p className="match-muted">
                      {reinforcementBreakdown.base} base · +{reinforcementBreakdown.territoryBonus} from {reinforcementBreakdown.bestSupply}
                      {hasTerrain ? ' connected supply' : ' connected territories'}
                      {reinforcementBreakdown.ancientBonus ? ' · +1 Dominion' : ''}
                      {reinforcementBreakdown.divinityBonus ? ' · +2 Divinity' : ''}
                      {reinforcementBreakdown.outpostBonus ? ' · +1 Outpost Network' : ''}
                    </p>
                  )}
                  {humanTurn && turnSubPhase === 'SPOILS' && reinforcementBreakdown?.kind === 'spoils' && (
                    <p className="match-muted">
                      {reinforcementBreakdown.consolation
                        ? '2 armies to rebuild after a failed attack.'
                        : [
                          reinforcementBreakdown.captures
                            ? reinforcementBreakdown.captures + (reinforcementBreakdown.captures === 1 ? ' for a territory taken' : ' for territories taken')
                            : null,
                          reinforcementBreakdown.fought ? '1 for attacking' : null
                        ].filter(Boolean).join(', ') + '.'}
                    </p>
                  )}
                  {inspectedTerrain && (
                    <div className="terrain-inspector">
                      <strong>{inspectedTerrain.label} · {inspected.owner > 0 ? playerName(inspected.owner) : 'Neutral'}</strong>
                      <p className="match-muted">{inspected.crossingWidth && ("Crossing width: " + inspected.crossingWidth + (inspected.crossingWidth === 1 ? " hex. " : " hexes. "))}{inspectedTerrain.description}</p>
                    </div>
                  )}
                  {humanTurn && !isSetup && turnSubPhase === 'ATTACK' && selected?.terrain === 'forest' && inspected !== selected && (
                    <p className="match-muted">Hunting supplies add +1 to your highest attack die.</p>
                  )}
                  {humanTurn && !isSetup && turnSubPhase === 'ATTACK' && playerRace === 'mycelian'
                    && inspected?.terrain === 'forest' && inspected.owner > 0 && inspected.owner !== humanPlayerId && (
                    <p className="match-muted">Capturing this forest counts twice toward Proliferation.</p>
                  )}
                  {humanTurn && !isSetup && turnSubPhase === 'FORTIFY' && playerRace === 'nomad' && hasTerrain && (
                    <p className="match-muted">An all-plains route extends your reach to four territories. Move up to four armies.</p>
                  )}
                  {inspected?.isCommandPost && (
                    <p className="match-muted">{inspected.name ? inspected.name + '. ' : ''}Capture point. Holding it at the start of your turn scores 1. First to 5 wins.</p>
                  )}
                  {isHQSelection && <p className="match-muted">An HQ rolls two defense dice with two armies.</p>}
                  {!isHQSelection && inspected?.isHeadquarters && (
                    <p className="match-muted">
                      {playerName(inspected.owner)} · HQ · {defendingDiceCount(inspected) === 1 ? '1 defense die' : '2 defense dice'}
                    </p>
                  )}
                  {humanTurn && turnSubPhase === 'ATTACK' && inspected?.owner !== humanPlayerId
                    && inspected && mountainAttackMinimum(inspected, playerRace) > 0 && (
                      <p className="match-muted">Bring {mountainAttackMinimum(inspected, playerRace)} armies to roll both attack dice.</p>
                    )}
                  {!isHQSelection && inspected && !inspected.isHeadquarters && selectedTerritoryId !== null
                    && inspected.id !== selectedTerritoryId && state.claimableIds
                    && !state.claimableIds.includes(inspected.id) && !state.transferIds.includes(inspected.id) && (
                      <p className="match-muted">That territory is outside this move’s legal targets.</p>
                    )}
                </div>
                {isHQSelection && (
                  <button className="match-button primary" disabled={selectedTerritoryId === null}
                    onClick={actions.confirmHeadquarters}>Confirm HQ</button>
                )}
                {!training && humanTurn && !pendingTransfer && !isSetup && turnSubPhase !== 'REINFORCE' && turnSubPhase !== 'SPOILS' && (
                  <button className="match-button primary" onClick={actions.nextPhase}>
                    End turn
                  </button>
                )}
              </div>
            )}
          </section>
          {battle && <BattleDetails result={lastCombatResult} />}
          <details className="match-feed">
            <summary>Match history</summary>
            {combatLog.length ? (
              <ol>{combatLog.map(entry => <li key={entry.id}>{entry.msg}</li>)}</ol>
            ) : <p className="match-muted">Events will appear here.</p>}
          </details>
        </aside>}
      </div>

      {pendingTransfer && (
        <TroopTransferDialog decision={pendingTransfer} paused={paused} onCancel={actions.cancelTransfer}
          rolledDice={pendingTransfer.kind !== 'fortify' && Boolean(lastCombatResult?.attackerDice?.length)}
          onConfirm={amount => {
            actions.confirmTransfer(amount);
            if (rollId != null) setDismissedRollId(rollId);
          }} />
      )}

      {isFinished && (
        <MatchResults state={state} stage={stage} reward={reward} training={training}
          open={showResults} onClose={() => setShowResults(false)} onLeave={onLeave}
          onRematch={onRematch} onPracticeComplete={onPracticeComplete} />
      )}
      <dialog ref={menuRef} className="match-dialog" aria-labelledby="match-menu-heading" onCancel={actions.resume}>
        <h2 id="match-menu-heading">Match menu</h2>
        <button className="match-button primary" onClick={actions.resume}>Return to board</button>
        <button className="match-button" onClick={() => setGuideOpen(true)}>Field Guide</button>
        <button className="match-button" onClick={onLeave}>Leave match</button>
      </dialog>
      {guideOpen && <FieldGuide onClose={() => setGuideOpen(false)} />}
    </div>
  );
}

export default function GameView(props) {
  const [matchNumber, setMatchNumber] = useState(0);
  return <Skirmish key={matchNumber} {...props} matchNumber={matchNumber} onRematch={() => setMatchNumber(number => number + 1)} />;
}


function BuildChoices({ kinds, territory, state, race, onClose, onBuild }) {
  const [group, setGroup] = useState(null);
  const blocked = kind => upgradeBlock(territory, kind, state.builtThisTurn, state.territories, race);
  const art = kind => <img className="territory-wheel-art" src={'/board-pieces/' + TERRITORY_UPGRADES[kind].art + '.png'} alt="" />;
  if (kinds.length <= 3) return kinds.map((kind, index) => {
    const upgrade = TERRITORY_UPGRADES[kind];
    return (
      <button className={'territory-wheel-sector territory-wheel-build-' + index} key={kind}
        disabled={!!blocked(kind)} title={upgrade.description} onClick={() => onBuild(kind)}>
        <span>{art(kind)}<strong>{territory.upgrade ? 'Upgrade to ' : ''}{upgrade.name}</strong><small>{blocked(kind) || upgrade.cost + ' armies'}</small>{territory.upgrade && <small>{upgrade.label}</small>}</span>
      </button>
    );
  });

  const groups = { Economy: [], Defense: [], Military: [], Logistics: [] };
  for (const kind of kinds) {
    const upgrade = TERRITORY_UPGRADES[kind];
    if (upgrade.reroll || kind === 'bastion') groups.Defense.push(kind);
    else if (upgrade.attack || kind === 'stable' || kind === 'barracks' || kind === 'guardBarracks' || kind === 'musterHall' || kind === 'beachDepot') groups.Military.push(kind);
    else if (upgrade.supply || kind === 'relay') groups.Logistics.push(kind);
    else groups.Economy.push(kind);
  }
  if (Object.values(groups).every(list => list.length)) {
    groups.Economy.push(...groups.Logistics);
    groups.Logistics = [];
  }
  if (!group) return Object.entries(groups).filter(([, list]) => list.length).map(([name, list], index) => {
    const signature = list.find(kind => TERRITORY_UPGRADES[kind].race);
    return (
      <button key={name} className={'territory-wheel-sector territory-wheel-build-' + index} onClick={() => setGroup(name)}>
        <span>{art(signature || list[0])}<strong>{name}</strong>
          <small>{list.length} {list.length === 1 ? 'option' : 'options'}{signature && ' ★'}</small>
        </span>
      </button>
    );
  });
  return (
    <div className="build-options" onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); setGroup(null); }
    }}>
      <header><button autoFocus onClick={() => setGroup(null)}>‹ Back</button><strong>{group}</strong><button onClick={onClose}>Close</button></header>
      <small>{territory.name || TERRAIN[territory.terrain]?.label} · {territory.units} armies · Keep one here</small>
      {groups[group].map(kind => {
        const upgrade = TERRITORY_UPGRADES[kind];
        const reason = blocked(kind);
        return (
          <button key={kind} disabled={!!reason} onClick={() => onBuild(kind)}>
            {art(kind)}
            <span><strong>{upgrade.race && '★ '}{upgrade.name} · {upgrade.cost} armies</strong>
              <small>{upgrade.description}</small>{reason && <em>{reason}</em>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function EnemyEffects({ territory, state, drop }) {
  const { owner, upgrade, units } = territory;
  const profile = state.playerProfiles[owner];
  const race = profile?.race;
  const terrain = TERRAIN[territory.terrain] || TERRAIN.plains;
  const piece = TERRITORY_UPGRADES[upgrade];
  const extra = buildingSupply(territory, state.territories, state.adjacencyMap);
  let status = 'Active';
  if (piece?.income) {
    status = connectedDepots(owner, state.territories, state.adjacencyMap).includes(territory.id)
      ? 'Next turn +' + piece.income : 'Inactive · ' + (piece.frontlineOnly ? 'needs HQ link and enemy border' : 'no HQ link');
  }
  if (piece?.reroll) status = territory.watchtowerReady ? 'Ready' : territory.guardActivated ? 'Spent' : 'Ready next turn';
  if (piece?.attack && !territory.upgradeAttack) status = 'Ready next turn';
  if (piece?.supply && !extra) status = 'Inactive';
  if (upgrade === 'bastion') status = territory.militiaReady ? 'Ready' : 'Spent';
  const ability = getHQAbility(profile?.hqAbility);
  const wait = Math.max(0, (state.supply?.hqReady?.[owner] || 1) - (state.supply?.round || 1));
  const abilityStatus = ability.id === HQ_AIRDROP && !state.supplyDropsEnabled ? 'Disabled' : wait ? 'Ready in ' + wait + ' rounds' : 'Ready';
  const bonusKey = { ancient: 'ancientBonus', celestial: 'divinityBonus', steward: 'outpostBonus' }[race?.id];
  const forecast = bonusKey && state.gamePhase === 'GAME_LOOP' ? state.forecastFor(owner)[bonusKey] : null;
  const used = { seer: 'foresightUsed', specter: 'specterRecovered', mycelian: 'mycelianBonusUsed', vanguard: 'beachheadUsed' }[race?.id];
  return (
    <aside className="enemy-effects" role="tooltip">
      <strong>{territory.name || terrain.label} · {profile?.name}</strong>
      <p>{units} armies · {defendingDiceCount(territory)} defense {defendingDiceCount(territory) === 1 ? 'die' : 'dice'} · {(terrain.supply ?? 1) + extra} supply</p>
      <p><b>{terrain.label}</b> {terrain.description}</p>
      {piece && <p><b>{piece.name} · {status}</b> {piece.description}</p>}
      {race && <p><b>{race.name} · {race.bonusName}{used && state.raceStatus[used]?.[owner] && ' · Spent'}</b> {race.bonusDesc}</p>}
      {forecast != null && <p>Projected race bonus · +{forecast} reinforcements</p>}
      {territory.isHeadquarters && <p><b>HQ · {ability.name} · {abilityStatus}</b> Two defense dice from two armies. {ability.description}</p>}
      {territory.isCommandPost && <p>Capture point · +1 point at turn start.</p>}
      {drop && <p>Hold through round {drop.dueRound} for +{drop.armies} armies.</p>}
    </aside>
  );
}
