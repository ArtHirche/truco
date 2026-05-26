import {
  Card,
  Player,
  GameState,
  getCardStrength,
  calculateEnvidoPoints,
  hasFlor,
  calculateFlorPoints
} from './engine';

// Evaluates the strength of cards remaining in the bot's hand
// Returns a score from 0 (very weak) to 10 (extremely strong)
export function evaluateHandStrength(cards: Card[], vira: Card | null, gameType: string): number {
  if (cards.length === 0) return 0;

  const strengths = cards.map(c => getCardStrength(c, vira, gameType as any));
  const maxPossible = 100; // Manilha Zap
  const avgStrength = strengths.reduce((sum, s) => sum + s, 0) / cards.length;

  // Let's scale it between 0 and 10
  // In Paulista/Mineiro, non-manilhas go up to 10 (the 3). Manilhas are 97-100.
  // In Gaudério, non-manilhas go up to 14 (the 3). Manilhas are 97-100.
  let score = 0;
  strengths.forEach(s => {
    if (s >= 97) score += 3.33; // Each manilha adds massive score
    else if (s >= 10) score += 1.5; // High cards (3, 2, A)
    else if (s >= 6) score += 0.8;  // Medium cards (K, J, Q / figures)
    else score += 0.2;              // Low cards
  });

  return Math.min(10, score);
}

export interface BotDecision {
  action: 'play_card' | 'respond_challenge' | 'call_truco' | 'call_envido' | 'call_flor' | 'none';
  cardId?: string;
  covered?: boolean;
  challengeResponse?: 'aceitar' | 'correr' | 'aumentar';
}

export function getBotDecision(
  botId: string,
  gameState: GameState
): BotDecision {
  const bot = gameState.players.find(p => p.id === botId);
  const hand = gameState.currentHand;

  if (!bot || !hand || bot.cards.length === 0) {
    return { action: 'none' };
  }

  const team = bot.team;
  const isMyTurn = hand.currentPlayerIndex === gameState.players.indexOf(bot);
  const vira = hand.vira;
  const gameType = gameState.gameType;
  const activeChallenge = hand.trucoState.pendingChallenge;
  const targetTeam = hand.trucoState.challengeTargetTeam;

  // 1. Respond to Truco / Retruco / Vale Quatro challenge
  if (activeChallenge && targetTeam === team) {
    const handStrength = evaluateHandStrength(bot.cards, vira, gameType);
    const rand = Math.random();

    // Determine thresholds based on the multiplier level
    const currentMult = hand.trucoState.multiplier;
    let acceptThreshold = 3.5;
    let raiseThreshold = 7.5;

    if (currentMult >= 6) {
      acceptThreshold = 5.5;
      raiseThreshold = 9.0;
    }

    // Risk analysis
    if (handStrength >= raiseThreshold && rand > 0.3) {
      // Very strong hand, let's raise/counter-challenge if possible!
      return { action: 'respond_challenge', challengeResponse: 'aumentar' };
    } else if (handStrength >= acceptThreshold || rand < 0.15) {
      // Accept (includes a 15% bluff call on weak hands)
      return { action: 'respond_challenge', challengeResponse: 'aceitar' };
    } else {
      // Fold
      return { action: 'respond_challenge', challengeResponse: 'correr' };
    }
  }

  // 2. Respond to Envido or Flor (Gaudério specific)
  if (hand.envidoState && hand.envidoState.canted && !hand.envidoState.accepted && hand.envidoState.calledBy !== botId) {
    // Only target team can respond, let's simplify check:
    const caller = gameState.players.find(p => p.id === hand.envidoState!.calledBy);
    if (caller && caller.team !== team) {
      const pts = calculateEnvidoPoints(bot.cards);
      const rand = Math.random();

      if (pts >= 29 && rand > 0.4) {
        return { action: 'respond_challenge', challengeResponse: 'aumentar' }; // Cantar Real Envido/Falta Envido
      } else if (pts >= 24 || rand < 0.12) {
        return { action: 'respond_challenge', challengeResponse: 'aceitar' };
      } else {
        return { action: 'respond_challenge', challengeResponse: 'correr' };
      }
    }
  }

  if (hand.florState && hand.florState.canted && !hand.florState.accepted && hand.florState.calledBy !== botId) {
    const caller = gameState.players.find(p => p.id === hand.florState!.calledBy);
    if (caller && caller.team !== team) {
      const hasMyFlor = hasFlor(bot.cards);
      if (hasMyFlor) {
        const florPts = calculateFlorPoints(bot.cards);
        if (florPts >= 30 && Math.random() > 0.5) {
          return { action: 'respond_challenge', challengeResponse: 'aumentar' }; // Contra-Flor
        }
        return { action: 'respond_challenge', challengeResponse: 'aceitar' };
      } else {
        // Automatically fold if no Flor in hand
        return { action: 'respond_challenge', challengeResponse: 'correr' };
      }
    }
  }

  // 3. Voluntary actions on MY TURN
  if (isMyTurn) {
    // Before playing a card, check for optional Envido or Flor calls in Gaudério
    if (gameType === 'gauderio' && hand.turnIndex === 0 && hand.cardsPlayedThisRound.length === 0) {
      const hasMyFlor = hasFlor(bot.cards);
      // If we have Flor and it hasn't been canted yet
      if (hasMyFlor && (!hand.florState || !hand.florState.canted)) {
        return { action: 'call_flor' };
      }

      // If we don't have Flor, check if we want to call Envido
      if (!hasMyFlor && (!hand.envidoState || !hand.envidoState.canted)) {
        const envPoints = calculateEnvidoPoints(bot.cards);
        if (envPoints >= 27 && Math.random() > 0.4) {
          return { action: 'call_envido' };
        }
      }
    }

    // Decide if we should call Truco voluntarily
    const canTruco = hand.trucoState.lastChallengedBy === null || 
                     (gameState.players.find(p => p.id === hand.trucoState.lastChallengedBy)?.team !== team);
    
    if (canTruco && !activeChallenge) {
      const handStrength = evaluateHandStrength(bot.cards, vira, gameType);
      const rand = Math.random();

      // Strong hand or bluffing
      if (handStrength >= 7.0 || (handStrength >= 4.0 && rand < 0.15)) {
        // Decide to call Truco (Paulista/Mineiro/Gaudério)
        return { action: 'call_truco' };
      }
    }

    // Play a card
    // Strategy:
    // If cardsPlayedThisRound is empty, we are first. Play a card depending on round.
    // If not first, play a card that beats the current highest, or dump a low card if we can't beat it.
    const playedSoFar = hand.cardsPlayedThisRound;
    
    // Find our strongest and weakest cards
    const sortedCards = [...bot.cards].sort((a, b) => 
      getCardStrength(a, vira, gameType) - getCardStrength(b, vira, gameType)
    );

    if (playedSoFar.length === 0) {
      // First to play:
      // If turn 0, play our middle card (often a good strategy) or lowest
      if (sortedCards.length >= 3) {
        return { action: 'play_card', cardId: sortedCards[1].id, covered: false }; // medium card
      } else {
        return { action: 'play_card', cardId: sortedCards[0].id, covered: false }; // lowest card
      }
    } else {
      // Find highest strength played so far
      let maxPlayedStrength = -1;
      playedSoFar.forEach(p => {
        const str = p.covered ? -1 : getCardStrength(p.card, vira, gameType);
        if (str > maxPlayedStrength) maxPlayedStrength = str;
      });

      // Try to find the smallest card that beats the current highest
      const winningCard = sortedCards.find(c => getCardStrength(c, vira, gameType) > maxPlayedStrength);
      
      if (winningCard) {
        // We can win the round! Play it.
        return { action: 'play_card', cardId: winningCard.id, covered: false };
      } else {
        // We can't win. Dump our weakest card.
        // Option to play covered if we want to hide it (rare for bot, let's keep it simple: play face up)
        return { action: 'play_card', cardId: sortedCards[0].id, covered: false };
      }
    }
  }

  return { action: 'none' };
}
