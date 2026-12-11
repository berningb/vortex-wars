import React, { useEffect, useMemo, useRef, useState } from 'react';
import GameBoard from './GameBoard';
import RaceMascot from './RaceMascot';
import { RACES } from '../constants/races';
import { MapRouteKey } from './MapRouteArtwork';
import { seaRoutes } from '../utils/mapRoutes';
import BoardDice from './BoardDice';
import { PLAYER_COLORS } from '../constants/playerColors';
import { defendingDiceCount, useGameLogic } from '../hooks/useGameLogic';
import { TERRITORY_UPGRADES, upgradeBlock } from '../utils/territoryUpgrades';
import { TERRAIN } from '../utils/terrain';
import { advanceAllocation } from '../utils/commandPosts';
import { useAccount } from '../account/AccountContext';
import { titleName, victoryGold } from '../account/catalog';
import { getHQAbility, HQ_MUSTER } from '../utils/hqAbilities';
import { PRACTICE_RACE_IDS, practiceLesson } from '../maps/training';
import './match.css';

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
        {totals.depotBonus > 0 && <div><dt>Placed at Depots</dt><dd>+{totals.depotBonus}</dd></div>}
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
  const hasDetails = result.headquartersBonus || result.mountainBonus || result.huntingBonus
    || result.marshLimit || result.comebackTriggered || result.armorSaved || result.overwhelmSaved
    || result.mycelianBonus || result.forestBonus || result.foresight || result.beachhead;
  if (!hasDetails) return null;
  return (
    <section className="match-battle" aria-label="Combat effects">
      {result.headquartersBonus && <p className="match-muted">HQ defense granted a second die.</p>}
      {result.mountainBonus && <p className="match-muted">Mountain defense granted a second die.</p>}
      {result.huntingBonus > 0 && <p className="match-muted">Hunting supplies added +1 to the highest attack die.</p>}
      {result.marshLimit && <p className="match-muted">Marsh limited the attack to two dice.</p>}
      {result.comebackTriggered && <p className="match-muted">Comeback turned one lost comparison into a win.</p>}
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
  const { gameState: state, actions } = useGameLogic(gameConfig);
  const { account, setName, setPracticeRace: savePracticeRace } = useAccount();
  const [practiceStarted, setPracticeStarted] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [practiceName, setPracticeName] = useState(() =>
    !firstPractice || account?.customName || account?.provider === 'google' ? account?.name || 'Commander' : '');
  const replay = training && (!firstPractice || matchNumber > 0);
  const profileReady = Boolean(state.playerProfiles[state.humanPlayerId]);
  const [practiceRace, setPracticeRace] = useState(() => replay ? account?.practiceRace || 'human' : null);
  useEffect(() => {
    if (replay && profileReady && !practiceStarted) {
      actions.startPracticeOpening(practiceName, practiceRace);
      setPracticeStarted(true);
    }
  }, [replay, profileReady, practiceStarted, actions, practiceName, practiceRace]);
  const [nameError, setNameError] = useState('');
  const [postSeen, setPostSeen] = useState(false);
  const [paidDropId, setPaidDropId] = useState(null);
  const lesson = training ? practiceLesson(state, practiceStarted, postSeen) : null;
  const placementNotice = lesson?.action === 'acknowledge'
    && ['blue-reinforce', 'blue-spoils'].includes(state.trainingNotice?.kind);
  const intro = lesson?.step === 0;
  const firstMove = lesson?.action === 'blue-claim' && state.territories.every(t => !t.owner);
  const rivalMessage = intro
    ? practiceName ? 'What banner do you fight under, ' + practiceName + '?'
      : 'So you have decided to fight me? Very well. Who do I have the privilege of defeating today?'
    : firstMove ? 'Very well, ' + practiceName + '. Let us play.'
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
  const [reward, setReward] = useState(0);
  const [showRoster, setShowRoster] = useState(false);
  const [territoryMenu, setTerritoryMenu] = useState(null);
  const [inspectedId, setInspectedId] = useState(null);
  const [showTerrain, setShowTerrain] = useState(true);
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
  const inspectedDrop = supply?.drops.find(drop => drop.territoryId === inspected?.id);
  const playerRace = playerProfiles[humanPlayerId]?.race.id;
  const winningPlayer = isFinished ? winnerId : null;
  useEffect(() => {
    if (training || winningPlayer !== humanPlayerId) return;
    const amount = victoryGold(gameConfig);
    setReward(awardVictory(`${gameConfig.startedAt}:${matchNumber}`, amount));
  }, [training, winningPlayer, humanPlayerId, gameConfig, matchNumber, awardVictory]);
  const setupPhases = [
    ['SETUP_SELECTION', 'Claim'],
    ['SETUP_HQ', 'Headquarters'],
    ['SETUP_DISTRIBUTION', 'Deploy']
  ].filter(([id]) => (id !== 'SETUP_SELECTION' || setupRules.claimMode !== 'random')
    && (id !== 'SETUP_HQ' || setupRules.headquarters));
  const phases = isSetup ? setupPhases : TURN_PHASES;
  const activePhase = isSetup ? gamePhase : turnSubPhase === 'FORTIFY' ? 'ATTACK' : turnSubPhase;

  return (
    <div className={training ? "match-shell match-training" : "match-shell"}>
      <header className="match-header">
        <button className="match-button" onClick={actions.pause}>Menu</button>
        <div className="match-turn" style={{ '--owner': PLAYER_COLORS[playerColorMap[currentPlayer]] }}>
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
        {!training && <button className="match-button roster-toggle" aria-expanded={showRoster} aria-controls="commander-roster"
          onClick={() => setShowRoster(open => !open)}>Commanders</button>}
      </header>

      <div className="match-body">
        <main className="match-map" data-board={gameConfig?.boardBackground || 'bg-standard'} aria-label="Territory map"
          onClick={placementNotice ? actions.acknowledgePracticeNotice : undefined}>
          <div className="match-board-stage">
            <GameBoard onTerritoryMenu={(id, x, y) => setTerritoryMenu({ id, x, y })}
              menuTerritoryId={territoryMenu?.id} fitZoom={training ? .72 : 1} gameState={state} onHexClick={clickTerritory} trainingTargets={training ? trainingTargets : undefined}
              trainingHighlight={lesson?.highlight ?? paidDropId} revealTrainingPost={lesson?.action === 'reveal-post'} hideTrainingPost={!!state.trainingNotice?.final && lesson?.action !== 'reveal-post'}
              onInspectTerritory={setInspectedId} playerColorMap={playerColorMap}
              mapSize={gameConfig?.mapSize} combatHighlight={showBattle ? lastCombatResult : null} combatPreview={lesson?.attackPreview}
              showTerrain={showTerrain} />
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
                left: Math.max(8, Math.min(territoryMenu.x - 128, window.innerWidth - 264)),
                top: Math.max(8, Math.min(territoryMenu.y - 128, window.innerHeight - 280))
              }} onClick={event => event.stopPropagation()} onKeyDown={event => {
                if (event.key === 'Escape') setTerritoryMenu(null);
              }}>
                <div className="territory-wheel-info">
                  <button className="match-button" aria-label="Close territory menu" autoFocus onClick={() => setTerritoryMenu(null)}>×</button>
                  <strong>{menuTerritory.name || menuTerrain.label}</strong>
                  <p>{menuTerritory.owner ? playerName(menuTerritory.owner) : 'Unclaimed'} · {menuTerritory.units} armies</p>
                  <p>{menuTerrain.label} · {menuTerrain.supply ?? 1} supply</p>
                  <p>{menuTerrain.description}</p>
                  {menuTerritory.upgrade && <strong>{TERRITORY_UPGRADES[menuTerritory.upgrade].name}</strong>}
                </div>
                {humanTurn && menuTerritory.owner === humanPlayerId && isHQSelection
                  && (!training || trainingTargets.includes(menuTerritory.id)) && (
                  <button className="match-button primary territory-wheel-hq" onClick={() => {
                    actions.handleTerritoryClick(menuTerritory.id);
                    actions.confirmHeadquarters();
                    setTerritoryMenu(null);
                  }}>Set HQ</button>
                )}
                {humanTurn && menuTerritory.owner === humanPlayerId && !isSetup && turnSubPhase === 'REINFORCE' &&
                  Object.entries(TERRITORY_UPGRADES).map(([kind, upgrade]) => {
                    const blocked = upgradeBlock(menuTerritory, upgrade, state.builtThisTurn);
                    return (
                      <button className={'match-button territory-wheel-' + kind} key={kind} disabled={!!blocked}
                        title={upgrade.description} onClick={() => actions.buildTerritoryUpgrade(menuTerritory.id, kind)}>
                        <strong>{upgrade.name}</strong>
                        <span>{blocked || (upgrade.cost + ' armies · ' + (menuTerritory.units - upgrade.cost) + ' stay')}</span>
                        <small>{upgrade.description}</small>
                      </button>
                    );
                  })}
              </section>
            </div>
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
                      <RaceMascot raceId={race.id} />
                      <span>{race.name}</span>
                    </label>
                  ))}
                  <button type="button" className="match-button primary training-action" disabled={!practiceRace}
                    onClick={() => {
                      savePracticeRace(practiceRace);
                      actions.startPracticeOpening(practiceName, practiceRace);
                      setPracticeStarted(true);
                    }}>Let us play</button>
                </fieldset>
              )}
              {lessonTerrain && (
                <div className="training-terrain">
                  <strong><i style={{ backgroundColor: lessonTerrain.color }} />{lessonTerrain.label}</strong>
                  <p>{lessonTerrain.description}</p>
                </div>
              )}
              {trainingTargetName && <p className="training-target"><span />{trainingTargetName}</p>}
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
              {lesson.action === 'call-drop' && (
                <button className="match-button primary training-action" onClick={actions.useHQAbility}>Call HQ airdrop</button>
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
                      <RaceMascot raceId={race.id} />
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
            {isFinished ? (
              <div className="match-action-row">
                <strong>{winningPlayer === humanPlayerId ? 'Victory' : winningPlayer ? playerName(winningPlayer) + ' wins' : 'Draw'}</strong>
                {commandPosts && winningPlayer && (commandScore[winningPlayer] || 0) >= 5 && (
                  <p className="match-muted">Won by holding capture points.</p>
                )}
                {reward > 0 && <p className="match-muted">+{reward} gold added to your store balance.</p>}
                <button className="match-button primary" onClick={onRematch}>Rematch</button>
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
                      {humanTurn && hasHQ && !pendingTransfer && (
                        <button className="match-button"
                          disabled={dropWait > 0 || (ownAbility.id !== HQ_MUSTER && !hasSupplyTarget)}
                          title={ownAbility.description}
                          onClick={actions.useHQAbility}>
                          {dropWait ? ownAbility.name + ' in ' + dropWait + (dropWait === 1 ? ' round' : ' rounds')
                            : ownAbility.id === HQ_MUSTER ? 'Use HQ Muster'
                            : !state.supplyDropsEnabled ? 'Airdrops disabled'
                            : hasSupplyTarget ? 'Call HQ airdrop' : 'No frontline drop target'}
                        </button>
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

      <dialog ref={menuRef} className="match-dialog" aria-labelledby="match-menu-heading" onCancel={actions.resume}>
        <h2 id="match-menu-heading">Match menu</h2>
        <button className="match-button primary" onClick={actions.resume}>Return to board</button>
        <button className="match-button" onClick={onLeave}>Leave match</button>
      </dialog>
    </div>
  );
}

export default function GameView(props) {
  const [matchNumber, setMatchNumber] = useState(0);
  return <Skirmish key={matchNumber} {...props} matchNumber={matchNumber} onRematch={() => setMatchNumber(number => number + 1)} />;
}
