import React, { useEffect, useMemo, useRef, useState } from 'react';
import GameBoard from './GameBoard';
import { MapRouteKey } from './MapRouteArtwork';
import { seaRoutes } from '../utils/mapRoutes';
import BoardDice from './BoardDice';
import { PLAYER_COLORS } from '../constants/playerColors';
import { defendingDiceCount, useGameLogic } from '../hooks/useGameLogic';
import { TERRAIN } from '../utils/terrain';
import { advanceAllocation } from '../utils/commandPosts';
import { useAccount } from '../account/AccountContext';
import { titleName, victoryGold } from '../account/catalog';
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

function Skirmish({ gameConfig, onLeave, onRematch, matchNumber }) {
  const { gameState: state, actions } = useGameLogic(gameConfig);
  const { awardVictory } = useAccount();
  const [reward, setReward] = useState(0);
  const [showRoster, setShowRoster] = useState(false);
  const [inspectedId, setInspectedId] = useState(null);
  const [showTerrain, setShowTerrain] = useState(true);
  const menuRef = useRef(null);
  const { territories, gamePhase, turnSubPhase, currentPlayer, humanPlayerId, playerProfiles,
    timeLeft, selectedTerritoryId, lastCombatResult, combatLog,
    lostHeadquarters, setupRules, paused, reinforcementBreakdown,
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
  const playerName = id => id === humanPlayerId ? 'You' : (playerProfiles[id]?.name || 'Commander');
  const humanTurn = currentPlayer === humanPlayerId;
  const isFinished = gamePhase === 'GAME_OVER';
  const isSetup = gamePhase.startsWith('SETUP');
  const isHQSelection = gamePhase === 'SETUP_HQ';
  const battle = lastCombatResult
    && (lastCombatResult.attacker === humanPlayerId || lastCombatResult.defender === humanPlayerId);
  const selected = territories.find(t => t.id === selectedTerritoryId);
  const comebackChance = humanTurn && turnSubPhase === 'ATTACK'
    && lastCombatResult?.attacker === humanPlayerId && lastCombatResult.sourceId === selectedTerritoryId
    ? lastCombatResult.nextComebackChance : 0;
  const inspected = territories.find(t => t.id === inspectedId) || selected;
  const inspectedTerrain = TERRAIN[inspected?.terrain];
  const hasTerrain = territories.some(t => t.terrain);
  const hasHQ = territories.some(t => t.owner === humanPlayerId && t.isHeadquarters);
  const dropWait = supply ? Math.max(0, (supply.hqReady[humanPlayerId] || 1) - supply.round) : 0;
  const inspectedDrop = supply?.drops.find(drop => drop.territoryId === inspected?.id);
  const playerRace = playerProfiles[humanPlayerId]?.race.id;
  const winningPlayer = isFinished ? winnerId : null;
  useEffect(() => {
    if (winningPlayer !== humanPlayerId) return;
    const amount = victoryGold(gameConfig);
    setReward(awardVictory(`${gameConfig.startedAt}:${matchNumber}`, amount));
  }, [winningPlayer, humanPlayerId, gameConfig, matchNumber, awardVictory]);
  const setupPhases = [
    ['SETUP_SELECTION', 'Claim'],
    ['SETUP_HQ', 'Headquarters'],
    ['SETUP_DISTRIBUTION', 'Deploy']
  ].filter(([id]) => (id !== 'SETUP_SELECTION' || setupRules.claimMode !== 'random')
    && (id !== 'SETUP_HQ' || setupRules.headquarters));
  const phases = isSetup ? setupPhases : TURN_PHASES;
  const activePhase = isSetup ? gamePhase : turnSubPhase === 'FORTIFY' ? 'ATTACK' : turnSubPhase;

  return (
    <div className="match-shell">
      <header className="match-header">
        <button className="match-button" onClick={actions.pause}>Menu</button>
        <div className="match-turn" style={{ '--owner': PLAYER_COLORS[playerColorMap[currentPlayer]] }}>
          <span className="owner-dot" />
          <span>{isFinished ? 'Match complete' : humanTurn ? 'Your turn' : playerName(currentPlayer) + '’s turn'}</span>
          {!isFinished && timeLeft !== null && <span className="match-clock" data-urgent={timeLeft <= 5}>{timeLeft}s</span>}
        </div>
        {!isFinished && (
          <ol className="match-phases" aria-label="Match phase">
            {phases.map(([id, label]) => (
              <li key={id} aria-current={id === activePhase ? 'step' : undefined}>{label}</li>
            ))}
          </ol>
        )}
        <button className="match-button roster-toggle" aria-expanded={showRoster} aria-controls="commander-roster"
          onClick={() => setShowRoster(open => !open)}>Commanders</button>
      </header>

      <div className="match-body">
        <main className="match-map" data-board={gameConfig?.boardBackground || 'bg-standard'} aria-label="Territory map">
          <GameBoard gameState={state} onHexClick={actions.handleTerritoryClick}
            onInspectTerritory={setInspectedId} playerColorMap={playerColorMap}
            mapSize={gameConfig?.mapSize} combatHighlight={lastCombatResult} showTerrain={showTerrain} />
          {battle && <BoardDice result={lastCombatResult} playerName={playerName} />}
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
        </main>
        <aside className="match-sidebar">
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
                      <img src={race.emblem} alt="" />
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
                  <p className="match-muted">Won by holding command posts.</p>
                )}
                {reward > 0 && <p className="match-muted">+{reward} gold added to your store balance.</p>}
                <button className="match-button primary" onClick={onRematch}>Rematch</button>
              </div>
            ) : (
              <div className="match-action-row">
                <div>
                  <p className="match-prompt">{getPrompt(state, playerName(currentPlayer))}</p>
                  {supply && !isSetup && (
                    <div className="match-supply">
                      <p>Round {supply.round}{supply.drops.length > 0
                        && ' \u00b7 ' + supply.drops.length + (supply.drops.length === 1 ? ' marked drop' : ' marked drops')}</p>
                      {inspectedDrop && <p className="match-muted">Hold this territory through round {inspectedDrop.dueRound} for +{inspectedDrop.armies} armies.</p>}
                      {humanTurn && hasHQ && !pendingTransfer && (
                        <button className="match-button" disabled={dropWait > 0 || !hasSupplyTarget}
                          title="Call in +5 armies on a random frontline territory. Its owner at the end of the next round receives them."
                          onClick={actions.callSupplyDrop}>{dropWait ? 'HQ airdrop in ' + dropWait + (dropWait === 1 ? ' round' : ' rounds')
                            : hasSupplyTarget ? 'Call HQ airdrop' : 'No frontline drop target'}</button>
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
                    <p className="match-muted">{inspected.name ? inspected.name + '. ' : ''}Command post. Holding it at the start of your turn scores 1. First to 5 wins.</p>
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
                {humanTurn && !pendingTransfer && !isSetup && turnSubPhase !== 'REINFORCE' && turnSubPhase !== 'SPOILS' && (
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
        </aside>
      </div>

      {pendingTransfer && (
        <TroopTransferDialog decision={pendingTransfer} paused={paused} onCancel={actions.cancelTransfer}
          rolledDice={pendingTransfer.kind !== 'fortify' && Boolean(lastCombatResult?.attackerDice?.length)}
          onConfirm={actions.confirmTransfer} />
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
