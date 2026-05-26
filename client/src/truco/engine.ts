export type TrucoType = 'paulista' | 'mineiro' | 'gauderio';
export type DeckType = 'limpo' | 'sujo';

export interface Card {
  id: string; // e.g. "paus-4"
  suit: 'paus' | 'copas' | 'espadas' | 'ouros' | 'bastos' | 'oros'; // bastos/oros for Spanish
  rank: string; // "4", "5", "Q", "12", "1", etc.
  name: string; // "4 de Paus", "Sete de Ouros", "1 de Espadas"
  isSpanish: boolean;
}

export interface Player {
  id: string;
  nick: string;
  isBot: boolean;
  cards: Card[];
  team: 1 | 2;
  ready: boolean;
}

export interface GameState {
  gameType: TrucoType;
  deckType: DeckType;
  teamSize: 1 | 2 | 3;
  players: Player[];
  score: { team1: number; team2: number };
  currentHand: HandState | null;
  history: string[];
}

export interface HandState {
  dealerIndex: number;
  currentPlayerIndex: number;
  turnIndex: number; // 0, 1, 2 (rounds inside a hand)
  vira: Card | null;
  rounds: RoundState[];
  scoreThisHand: number;
  trucoState: {
    multiplier: number; // 1, 3, 6, 9, 12 for Paulista; 2, 4, 8, 10, 12 for Mineiro; 1, 2, 3, 4 for Gaudério
    lastChallengedBy: string | null; // player ID
    pendingChallenge: 'truco' | 'retruco' | 'valequatro' | 'envido' | 'realenvido' | 'faltaenvido' | 'flor' | 'contraflor' | null;
    challengeTargetTeam: 1 | 2 | null;
    accepted: boolean;
  };
  envidoState?: {
    canted: boolean;
    points: { [playerId: string]: number };
    calledBy: string;
    accepted: boolean;
    value: number;
    winnerTeam: 1 | 2 | null;
  };
  florState?: {
    canted: boolean;
    playersWithFlor: string[]; // player IDs
    calledBy: string;
    accepted: boolean;
    value: number;
    winnerTeam: 1 | 2 | null;
  };
  cardsPlayedThisRound: { playerId: string; card: Card; covered: boolean }[];
  firstPlayerThisRound: number;
}

export interface RoundState {
  winnerTeam: 1 | 2 | null; // null for draw
  winningCardValue: number;
  plays: { playerId: string; card: Card; covered: boolean }[];
}

// Order of ranks in Brazilian Truco (non-manilha)
// 4, 5, 6, 7, Q, J, K, A, 2, 3
export const FRENCH_RANK_ORDER = ['4', '5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3'];

// Order of ranks in Spanish Truco Gaudério
// 4, 5, 6, 7, 10 (Sota), 11 (Caballo), 12 (Rey), 1 (Ancho), 2, 3
export const SPANISH_RANK_ORDER = ['4', '5', '6', '7', '10', '11', '12', '1', '2', '3'];

export function getCleanDeckRanks(gameType: TrucoType): string[] {
  if (gameType === 'gauderio') {
    // For Gaudério: clean deck removes 4, 5, 6, 7 (leaves 10, 11, 12, 1, 2, 3)
    return ['10', '11', '12', '1', '2', '3'];
  } else {
    // For Paulista/Mineiro: clean deck removes 4, 5, 6, 7 (leaves Q, J, K, A, 2, 3)
    return ['Q', 'J', 'K', 'A', '2', '3'];
  }
}

export function generateDeck(gameType: TrucoType, deckType: DeckType): Card[] {
  const deck: Card[] = [];
  const cleanRanks = getCleanDeckRanks(gameType);

  if (gameType === 'gauderio') {
    // Spanish Deck
    const suits: ('espadas' | 'bastos' | 'oros' | 'copas')[] = ['espadas', 'bastos', 'oros', 'copas'];
    const ranks = deckType === 'limpo' ? cleanRanks : SPANISH_RANK_ORDER;

    suits.forEach(suit => {
      ranks.forEach(rank => {
        let name = '';
        if (rank === '1') name = `1 de ${capitalize(suit)}`;
        else if (rank === '10') name = `Sota de ${capitalize(suit)}`;
        else if (rank === '11') name = `Caballo de ${capitalize(suit)}`;
        else if (rank === '12') name = `Rey de ${capitalize(suit)}`;
        else name = `${rank} de ${capitalize(suit)}`;

        // Rename Oros -> Ouros, Bastos -> Paus/Bastos for local Pt-Br naming
        let displaySuitName = suit === 'oros' ? 'Ouros' : suit === 'bastos' ? 'Bastos' : capitalize(suit);
        name = name.replace(capitalize(suit), displaySuitName);

        deck.push({
          id: `${suit}-${rank}`,
          suit,
          rank,
          name,
          isSpanish: true
        });
      });
    });
  } else {
    // French Deck
    const suits: ('paus' | 'copas' | 'espadas' | 'ouros')[] = ['paus', 'copas', 'espadas', 'ouros'];
    const ranks = deckType === 'limpo' ? cleanRanks : FRENCH_RANK_ORDER;

    suits.forEach(suit => {
      ranks.forEach(rank => {
        deck.push({
          id: `${suit}-${rank}`,
          suit,
          rank,
          name: `${rank} de ${capitalize(suit)}`,
          isSpanish: false
        });
      });
    });
  }

  return deck;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Compute the manilha card rank for Paulista
export function getPaulistaManilhaRank(viraRank: string): string {
  const index = FRENCH_RANK_ORDER.indexOf(viraRank);
  if (index === -1) return '';
  const manilhaIndex = (index + 1) % FRENCH_RANK_ORDER.length;
  return FRENCH_RANK_ORDER[manilhaIndex];
}

// Check if a card is a manilha and return its specific strength (97 to 100) or 0
export function getManilhaValue(card: Card, vira: Card | null, gameType: TrucoType): number {
  if (gameType === 'mineiro') {
    // Fixed manilhas: 4 of Clubs, 7 of Hearts, Ace of Spades, 7 of Diamonds
    if (card.suit === 'paus' && card.rank === '4') return 100; // Zap
    if (card.suit === 'copas' && card.rank === '7') return 99;  // Copilha
    if (card.suit === 'espadas' && card.rank === 'A') return 98; // Espadilha
    if (card.suit === 'ouros' && card.rank === '7') return 97;  // Sete de Ouros
  } else if (gameType === 'paulista' && vira) {
    const manilhaRank = getPaulistaManilhaRank(vira.rank);
    if (card.rank === manilhaRank) {
      if (card.suit === 'paus') return 100; // Zap
      if (card.suit === 'copas') return 99;  // Copilha
      if (card.suit === 'espadas') return 98; // Espadilha
      if (card.suit === 'ouros') return 97;  // Ouros
    }
  } else if (gameType === 'gauderio') {
    // Gaudério / South American fixed manilhas (cartas bravas)
    if (card.suit === 'espadas' && card.rank === '1') return 100; // Ancho de Espada
    if (card.suit === 'bastos' && card.rank === '1') return 99;   // Ancho de Basto
    if (card.suit === 'espadas' && card.rank === '7') return 98;  // Siete de Espada
    if (card.suit === 'oros' && card.rank === '7') return 97;     // Siete de Oro
  }
  return 0;
}

// Get numeric card strength for gameplay comparisons
export function getCardStrength(card: Card, vira: Card | null, gameType: TrucoType): number {
  // Check if it's a manilha
  const manilhaValue = getManilhaValue(card, vira, gameType);
  if (manilhaValue > 0) return manilhaValue;

  // Regular card rankings
  if (gameType === 'gauderio') {
    // Spanish deck order (excluding manilhas which are already handled above)
    // 3, 2, 1 (Oros, Copas), 12, 11, 10, 7 (Bastos, Copas), 6, 5, 4
    if (card.rank === '3') return 14;
    if (card.rank === '2') return 13;
    if (card.rank === '1') return 12; // (Since 1 of Spades/Bastos are caught by manilhas)
    if (card.rank === '12') return 11;
    if (card.rank === '11') return 10;
    if (card.rank === '10') return 9;
    if (card.rank === '7') return 8;  // (Since 7 of Spades/Oros are caught by manilhas)
    if (card.rank === '6') return 7;
    if (card.rank === '5') return 6;
    if (card.rank === '4') return 5;
  } else {
    // French deck order (excluding manilhas)
    // 3, 2, A, K, J, Q, 7, 6, 5, 4
    if (card.rank === '3') return 10;
    if (card.rank === '2') return 9;
    if (card.rank === 'A') return 8;
    if (card.rank === 'K') return 7;
    if (card.rank === 'J') return 6;
    if (card.rank === 'Q') return 5;
    if (card.rank === '7') return 4;
    if (card.rank === '6') return 3;
    if (card.rank === '5') return 2;
    if (card.rank === '4') return 1;
  }

  return 0;
}

// Calculate Envido points for a player's hand (3 cards)
export function calculateEnvidoPoints(cards: Card[]): number {
  if (cards.length < 2) return 0;

  // Group cards by suit
  const suitGroups: { [suit: string]: Card[] } = {};
  cards.forEach(card => {
    if (!suitGroups[card.suit]) {
      suitGroups[card.suit] = [];
    }
    suitGroups[card.suit].push(card);
  });

  let maxPoints = 0;

  // For each suit, calculate the envido points
  Object.keys(suitGroups).forEach(suit => {
    const suitCards = suitGroups[suit];
    if (suitCards.length >= 2) {
      // Sort cards of the same suit by their envido card value descending
      const values = suitCards.map(getEnvidoCardValue).sort((a, b) => b - a);
      const points = 20 + values[0] + values[1];
      if (points > maxPoints) maxPoints = points;
    }
  });

  // If no two cards are of the same suit, the score is the value of the highest single card
  if (maxPoints === 0) {
    const values = cards.map(getEnvidoCardValue).sort((a, b) => b - a);
    maxPoints = values[0];
  }

  return maxPoints;
}

// Value of a card in Envido (Spanish deck: 1 to 7 are face values, 10,11,12 are worth 0)
function getEnvidoCardValue(card: Card): number {
  const val = parseInt(card.rank);
  if (isNaN(val)) return 0;
  if (val >= 10 && val <= 12) return 0;
  return val;
}

// Check if player has Flor (3 cards of the same suit)
export function hasFlor(cards: Card[]): boolean {
  if (cards.length < 3) return false;
  return cards[0].suit === cards[1].suit && cards[1].suit === cards[2].suit;
}

// Calculate Flor points (3 cards of the same suit: 20 + sum of values)
export function calculateFlorPoints(cards: Card[]): number {
  if (!hasFlor(cards)) return 0;
  return 20 + getEnvidoCardValue(cards[0]) + getEnvidoCardValue(cards[1]) + getEnvidoCardValue(cards[2]);
}

// Compare played cards to find round winner
export function getRoundWinner(
  plays: { playerId: string; card: Card; covered: boolean }[],
  vira: Card | null,
  gameType: TrucoType,
  players: Player[]
): { winnerPlayerId: string | null; winnerTeam: 1 | 2 | null; strength: number } {
  if (plays.length === 0) {
    return { winnerPlayerId: null, winnerTeam: null, strength: 0 };
  }

  let maxStrength = -1;
  let winnerPlay: typeof plays[0] | null = null;
  let isTie = false;

  plays.forEach(play => {
    // Covered cards are worth 0 strength (lowest possible)
    const strength = play.covered ? -1 : getCardStrength(play.card, vira, gameType);
    if (strength > maxStrength) {
      maxStrength = strength;
      winnerPlay = play;
      isTie = false;
    } else if (strength === maxStrength && strength !== -1) {
      isTie = true;
    }
  });

  if (isTie || !winnerPlay) {
    return { winnerPlayerId: null, winnerTeam: null, strength: maxStrength };
  }

  const p = players.find(player => player.id === (winnerPlay as any).playerId);
  return {
    winnerPlayerId: winnerPlay.playerId,
    winnerTeam: p ? p.team : null,
    strength: maxStrength
  };
}

// Find next active player in clockwise turn
export function getNextPlayerIndex(currentIndex: number, playerCount: number): number {
  return (currentIndex + 1) % playerCount;
}

// Check if a team has won the best of 3 rounds
export function getHandWinner(rounds: RoundState[]): 1 | 2 | null {
  let team1Wins = 0;
  let team2Wins = 0;
  let ties = 0;

  rounds.forEach((round, index) => {
    if (round.winnerTeam === 1) team1Wins++;
    else if (round.winnerTeam === 2) team2Wins++;
    else ties++;
  });

  // Simple scenarios
  if (team1Wins >= 2) return 1;
  if (team2Wins >= 2) return 2;

  // Round 1 tied
  if (rounds[0] && rounds[0].winnerTeam === null) {
    if (rounds[1]) {
      if (rounds[1].winnerTeam === 1) return 1;
      if (rounds[1].winnerTeam === 2) return 2;
      // Round 2 also tied
      if (rounds[2]) {
        if (rounds[2].winnerTeam === 1) return 1;
        if (rounds[2].winnerTeam === 2) return 2;
      }
    }
  }

  // Round 2 tied, but Round 1 had a winner
  if (rounds[1] && rounds[1].winnerTeam === null && rounds[0]) {
    return rounds[0].winnerTeam; // Winner of 1st round wins the hand
  }

  // Round 3 tied, whoever won Round 1 or 2 wins.
  // Wait, if Round 1 is won by Team 1, and Round 2 is won by Team 2, and Round 3 is tied:
  // Usually, the team that won the 1st round wins the hand.
  if (rounds[2] && rounds[2].winnerTeam === null) {
    if (rounds[0] && rounds[0].winnerTeam !== null) {
      return rounds[0].winnerTeam;
    }
  }

  // If 3 rounds are completed and we have wins
  if (rounds.length === 3) {
    if (team1Wins > team2Wins) return 1;
    if (team2Wins > team1Wins) return 2;
  }

  return null;
}
