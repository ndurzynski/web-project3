// Only adjacent tiles can enter the blank. One accepted slide is one move.
export function createState(board, size) {
  if (
    ![3, 4, 6, 8, 10].includes(size) ||
    board.length !== size * size ||
    new Set(board).size !== board.length ||
    !board.every((x) => Number.isInteger(x) && x >= 0 && x < board.length)
  )
    throw Error("Invalid board");
  return { board: [...board], size, moves: [] };
}
export function neighbors(board, size) {
  const z = board.indexOf(0),
    r = Math.floor(z / size),
    c = z % size;
  return [
    r > 0 ? z - size : -1,
    r < size - 1 ? z + size : -1,
    c > 0 ? z - 1 : -1,
    c < size - 1 ? z + 1 : -1,
  ].filter((i) => i >= 0);
}
export function tryMove(state, tile) {
  const i = state.board.indexOf(tile),
    z = state.board.indexOf(0);
  if (tile === 0 || !neighbors(state.board, state.size).includes(i))
    return false;
  [state.board[i], state.board[z]] = [state.board[z], state.board[i]];
  state.moves.push(tile);
  return true;
}
export function isSolved(board) {
  return board.every((v, i) => v === (i + 1) % board.length);
}
export function shuffleBoard(size, depth, random = Math.random) {
  const state = createState(
      Array.from({ length: size * size }, (_, i) => (i + 1) % (size * size)),
      size,
    ),
    inverse = [];
  let previous = -1;
  // A row or column shuffle slides its tiles, one at a time, toward the blank.
  for (let k = 0; k < depth; k++) {
    const z = state.board.indexOf(0),
      r = Math.floor(z / size),
      c = z % size;
    const targets = [];
    for (let i = 0; i < size; i++) {
      if (i !== c) targets.push(r * size + i);
      if (i !== r) targets.push(i * size + c);
    }
    const choices = targets.filter((i) => i !== previous);
    const target = choices[Math.floor(random() * choices.length)];
    const step =
      Math.floor(target / size) === r
        ? target > z
          ? 1
          : -1
        : target > z
          ? size
          : -size;
    const tiles = [];
    for (let i = z + step; step > 0 ? i <= target : i >= target; i += step)
      tiles.push(state.board[i]);
    previous = z;
    for (const tile of tiles) {
      tryMove(state, tile);
      inverse.unshift(tile);
    }
  }
  if (isSolved(state.board)) {
    const tile = state.board[neighbors(state.board, size)[0]];
    tryMove(state, tile);
    inverse.unshift(tile);
  }
  return { board: state.board, solution: inverse };
}
// Undo the moves and then the shuffle.
export function hintPath(moves, solution) {
  return [...moves].reverse().concat(solution);
}
