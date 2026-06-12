const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const boardCanvas = document.getElementById("board");
const boardCtx = boardCanvas.getContext("2d");

const nextCanvas = document.getElementById("next");
const nextCtx = nextCanvas.getContext("2d");

const holdCanvas = document.getElementById("hold");
const holdCtx = holdCanvas.getContext("2d");

const scoreEl = document.getElementById("score");
const linesEl = document.getElementById("lines");
const levelEl = document.getElementById("level");
const highScoreEl = document.getElementById("highscore");
const restartButton = document.getElementById("restart");
const speedModeSelect = document.getElementById("speed-mode");

// 一般的なテトリミノ配色
const COLORS = {
  I: "#00f0f0", // cyan
  J: "#0000f0", // blue
  L: "#f0a000", // orange
  O: "#f0f000", // yellow
  S: "#00f000", // green
  T: "#a000f0", // purple
  Z: "#f00000"  // red
};

const SHAPES = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0]
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0]
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0]
  ],
  O: [
    [1, 1],
    [1, 1]
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0]
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0]
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0]
  ]
};

const TYPES = ["I", "J", "L", "O", "S", "T", "Z"];

// キー設定: ここを編集すれば操作を自由に変更できます
const KEY_BINDINGS = {
  moveLeft: ["ArrowLeft", "j", "J"],
  moveRight: ["ArrowRight", "l", "L"],
  softDrop: ["ArrowDown", "k", "K"],
  rotateRight: ["ArrowUp", "x", "X", "f", "F"],
  rotateLeft: ["z", "Z", "d", "D"],
  hardDrop: ["i", "I"],
  hold: ["c", "C", "Shift"],
  pause: ["p", "P"],
  restart: ["r", "R"]
};

// 音声設定: 各操作に対応するMP3ファイルのパスを指定します（空文字列の場合は音なし）
const SOUNDS = {
  moveLeft: "決定ボタンを押す2.mp3",           // 左移動
  moveRight: "決定ボタンを押す2.mp3",          // 右移動
  softDrop: "決定ボタンを押す38.mp3",           // ソフトドロップ
  rotateRight: "決定ボタンを押す52.mp3",        // 右回転
  rotateLeft: "決定ボタンを押す52.mp3",         // 左回転
  hardDrop: "ビープ音3.mp3",           // ハードドロップ
  hold: "カーソル移動1.mp3",               // ホールド
  lineClear: "決定ボタンを押す53.mp3"           // ラインクリア
};

function getActionFromKey(event) {
  const key = event.key;
  const lower = typeof key === "string" ? key.toLowerCase() : key;

  for (const action in KEY_BINDINGS) {
    const binds = KEY_BINDINGS[action];

    for (const b of binds) {
      // 英字は小文字で比較、それ以外はそのまま比較
      if (b.length === 1 && /[a-z]/i.test(b)) {
        if (lower === b.toLowerCase()) return action;
      } else {
        if (key === b) return action;
      }
    }
  }

  return null;
}

// 音声再生関数: 指定したアクションの音声ファイルがあれば再生します
function playSound(action) {
  const soundPath = SOUNDS[action];
  if (!soundPath) return; // 空文字列または未設定の場合は再生しない

  const audio = new Audio(soundPath);
  audio.play().catch(e => {
    // 音声再生に失敗した場合（ファイルが見つからない、ブラウザの制限など）
    console.log(`音声再生失敗 (${action}):`, e.message);
  });
}

let board;
let active;
let nextQueue;
let bag;
let holdType;
let canHold;

let score;
let lines;
let level;
let highScore;
let speedMode;

let dropCounter;
let lastTime;
let paused;
let gameOver;

function createEmptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function cloneMatrix(matrix) {
  return matrix.map(row => row.slice());
}

function createPiece(type) {
  const matrix = cloneMatrix(SHAPES[type]);

  return {
    type,
    matrix,
    x: Math.floor(COLS / 2) - Math.ceil(matrix[0].length / 2),
    y: type === "I" ? -1 : 0
  };
}

// 7-bag方式
function createBag() {
  const newBag = TYPES.slice();

  for (let i = newBag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newBag[i], newBag[j]] = [newBag[j], newBag[i]];
  }

  return newBag;
}

function refillNextQueue() {
  while (nextQueue.length < 5) {
    if (bag.length === 0) {
      bag = createBag();
    }

    nextQueue.push(bag.pop());
  }
}

function spawnPiece() {
  refillNextQueue();

  const type = nextQueue.shift();
  active = createPiece(type);

  refillNextQueue();
  canHold = true;

  if (!isValidPosition(active.matrix, active.x, active.y)) {
    gameOver = true;
  }

  updatePanels();
}

function isValidPosition(matrix, offsetX, offsetY) {
  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix[y].length; x++) {
      if (!matrix[y][x]) continue;

      const boardX = offsetX + x;
      const boardY = offsetY + y;

      if (boardX < 0 || boardX >= COLS) return false;
      if (boardY >= ROWS) return false;

      if (boardY >= 0 && board[boardY][boardX]) {
        return false;
      }
    }
  }

  return true;
}

function mergePiece() {
  for (let y = 0; y < active.matrix.length; y++) {
    for (let x = 0; x < active.matrix[y].length; x++) {
      if (!active.matrix[y][x]) continue;

      const boardX = active.x + x;
      const boardY = active.y + y;

      if (boardY < 0) {
        gameOver = true;
        return;
      }

      board[boardY][boardX] = active.type;
    }
  }
}

function clearLines() {
  let cleared = 0;

  for (let y = ROWS - 1; y >= 0; y--) {
    const full = board[y].every(cell => cell !== null);

    if (full) {
      board.splice(y, 1);
      board.unshift(Array(COLS).fill(null));
      cleared++;
      y++;
    }
  }

  if (cleared > 0) {
    const points = [0, 100, 300, 500, 800];
    score += points[cleared] * level;
    lines += cleared;
    level = Math.floor(lines / 10) + 1;
    playSound("lineClear"); // ラインクリア時に音を再生
  }
}

function lockPiece() {
  mergePiece();

  if (!gameOver) {
    clearLines();
    spawnPiece();
  }

  dropCounter = 0;
  updateStats();
}

function movePiece(dx) {
  if (gameOver || paused) return;

  if (isValidPosition(active.matrix, active.x + dx, active.y)) {
    active.x += dx;
  }
}

function softDrop() {
  if (gameOver || paused) return;

  if (isValidPosition(active.matrix, active.x, active.y + 1)) {
    active.y++;
    score += 1;
    updateStats();
  } else {
    lockPiece();
  }

  dropCounter = 0;
}

function hardDrop() {
  if (gameOver || paused) return;

  let distance = 0;

  while (isValidPosition(active.matrix, active.x, active.y + 1)) {
    active.y++;
    distance++;
  }

  score += distance * 2;
  lockPiece();
}

function rotateMatrixClockwise(matrix) {
  const size = matrix.length;
  const rotated = Array.from({ length: size }, () => Array(size).fill(0));

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      rotated[x][size - 1 - y] = matrix[y][x];
    }
  }

  return rotated;
}

function rotateMatrixCounterClockwise(matrix) {
  const size = matrix.length;
  const rotated = Array.from({ length: size }, () => Array(size).fill(0));

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      rotated[size - 1 - x][y] = matrix[y][x];
    }
  }

  return rotated;
}

function rotatePiece(direction) {
  if (gameOver || paused) return;
  if (active.type === "O") return;

  const rotated =
    direction === "right"
      ? rotateMatrixClockwise(active.matrix)
      : rotateMatrixCounterClockwise(active.matrix);

  // 簡易ウォールキック
  const kicks = [
    { x: 0, y: 0 },
    { x: -1, y: 0 },
    { x: 1, y: 0 },
    { x: -2, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: -1 }
  ];

  for (const kick of kicks) {
    const newX = active.x + kick.x;
    const newY = active.y + kick.y;

    if (isValidPosition(rotated, newX, newY)) {
      active.matrix = rotated;
      active.x = newX;
      active.y = newY;
      return;
    }
  }
}

function holdPiece() {
  if (gameOver || paused) return;
  if (!canHold) return;

  if (holdType === null) {
    holdType = active.type;
    spawnPiece();
  } else {
    const currentType = active.type;
    active = createPiece(holdType);
    holdType = currentType;

    if (!isValidPosition(active.matrix, active.x, active.y)) {
      gameOver = true;
    }
  }

  canHold = false;
  updatePanels();
}

function getGhostPiece() {
  const ghost = {
    type: active.type,
    matrix: active.matrix,
    x: active.x,
    y: active.y
  };

  while (isValidPosition(ghost.matrix, ghost.x, ghost.y + 1)) {
    ghost.y++;
  }

  return ghost;
}

function drawCell(ctx, x, y, type, size) {
  const px = x * size;
  const py = y * size;

  ctx.fillStyle = COLORS[type];
  ctx.fillRect(px, py, size, size);

  ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 1, py + 1, size - 2, size - 2);

  ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
  ctx.fillRect(px + 3, py + 3, size - 6, 4);
}

function drawBoard() {
  boardCtx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);

  boardCtx.fillStyle = "#020617";
  boardCtx.fillRect(0, 0, boardCanvas.width, boardCanvas.height);

  drawGrid();

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const type = board[y][x];

      if (type) {
        drawCell(boardCtx, x, y, type, BLOCK);
      }
    }
  }

  if (active && !gameOver) {
    drawGhost();
    drawPiece(active, boardCtx, BLOCK);
  }

  if (paused) {
    drawOverlay("PAUSED");
  }

  if (gameOver) {
    drawOverlay("GAME OVER");
  }
}

function drawGrid() {
  boardCtx.strokeStyle = "rgba(148, 163, 184, 0.14)";
  boardCtx.lineWidth = 1;

  for (let x = 0; x <= COLS; x++) {
    boardCtx.beginPath();
    boardCtx.moveTo(x * BLOCK, 0);
    boardCtx.lineTo(x * BLOCK, ROWS * BLOCK);
    boardCtx.stroke();
  }

  for (let y = 0; y <= ROWS; y++) {
    boardCtx.beginPath();
    boardCtx.moveTo(0, y * BLOCK);
    boardCtx.lineTo(COLS * BLOCK, y * BLOCK);
    boardCtx.stroke();
  }
}

function drawPiece(piece, ctx, size) {
  for (let y = 0; y < piece.matrix.length; y++) {
    for (let x = 0; x < piece.matrix[y].length; x++) {
      if (!piece.matrix[y][x]) continue;

      const boardX = piece.x + x;
      const boardY = piece.y + y;

      if (boardY >= 0) {
        drawCell(ctx, boardX, boardY, piece.type, size);
      }
    }
  }
}

function drawGhost() {
  const ghost = getGhostPiece();

  boardCtx.save();
  boardCtx.globalAlpha = 0.25;
  drawPiece(ghost, boardCtx, BLOCK);
  boardCtx.restore();
}

function drawOverlay(text) {
  boardCtx.fillStyle = "rgba(2, 6, 23, 0.75)";
  boardCtx.fillRect(0, 0, boardCanvas.width, boardCanvas.height);

  boardCtx.fillStyle = "#f9fafb";
  boardCtx.font = "bold 32px system-ui";
  boardCtx.textAlign = "center";
  boardCtx.textBaseline = "middle";
  boardCtx.fillText(text, boardCanvas.width / 2, boardCanvas.height / 2);

  if (gameOver) {
    boardCtx.font = "16px system-ui";
    boardCtx.fillText("Press R to restart", boardCanvas.width / 2, boardCanvas.height / 2 + 40);
  }
}

function drawMiniPiece(ctx, canvas, type) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#020617";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (!type) return;

  const matrix = SHAPES[type];
  const size = 22;
  const pieceWidth = matrix[0].length * size;
  const pieceHeight = matrix.length * size;
  const offsetX = Math.floor((canvas.width - pieceWidth) / 2);
  const offsetY = Math.floor((canvas.height - pieceHeight) / 2);

  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix[y].length; x++) {
      if (!matrix[y][x]) continue;

      const px = offsetX + x * size;
      const py = offsetY + y * size;

      ctx.fillStyle = COLORS[type];
      ctx.fillRect(px, py, size, size);

      ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 1, py + 1, size - 2, size - 2);
    }
  }
}

function updatePanels() {
  drawMiniPiece(nextCtx, nextCanvas, nextQueue[0]);
  drawMiniPiece(holdCtx, holdCanvas, holdType);
}

function updateStats() {
  scoreEl.textContent = score;
  linesEl.textContent = lines;
  levelEl.textContent = level;

  // 最高スコアを更新して localStorage に保存
  if (typeof highScore === "number") {
    if (score > highScore) {
      highScore = score;
      try {
        localStorage.setItem("tetris_highscore", String(highScore));
      } catch (e) {
        // localStorage が使えない環境では無視
      }
    }
  }

  if (highScoreEl) highScoreEl.textContent = highScore;
}

function getDropInterval() {
  if (speedMode === "fixed") {
    return 1000;
  }

  return Math.max(80, 1000 - (level - 1) * 80);
}

function setSpeedMode(mode) {
  speedMode = mode === "fixed" ? "fixed" : "accelerate";

  if (speedModeSelect) {
    speedModeSelect.value = speedMode;
  }

  try {
    localStorage.setItem("tetris_speed_mode", speedMode);
  } catch (e) {
    // localStorage が使えない環境では無視
  }
}

function update(time = 0) {
  const deltaTime = time - lastTime;
  lastTime = time;

  if (!paused && !gameOver) {
    dropCounter += deltaTime;

    if (dropCounter > getDropInterval()) {
      if (isValidPosition(active.matrix, active.x, active.y + 1)) {
        active.y++;
      } else {
        lockPiece();
      }

      dropCounter = 0;
    }
  }

  drawBoard();
  requestAnimationFrame(update);
}

function restartGame() {
  board = createEmptyBoard();
  active = null;
  nextQueue = [];
  bag = [];
  holdType = null;
  canHold = true;

  score = 0;
  lines = 0;
  level = 1;

  dropCounter = 0;
  lastTime = 0;
  paused = false;
  gameOver = false;

  spawnPiece();
  updateStats();
  updatePanels();
}

if (speedModeSelect) {
  speedModeSelect.addEventListener("change", event => {
    setSpeedMode(event.target.value);
  });
}

document.addEventListener("keydown", event => {
  const action = getActionFromKey(event);

  if (!action) return;

  if (action === "restart") {
    restartGame();
    return;
  }

  if (action === "pause") {
    if (!gameOver) paused = !paused;
    return;
  }

  if (gameOver || paused) return;

  switch (action) {
    case "moveLeft":
      event.preventDefault();
      movePiece(-1);
      playSound("moveLeft");
      break;
    case "moveRight":
      event.preventDefault();
      movePiece(1);
      playSound("moveRight");
      break;
    case "softDrop":
      event.preventDefault();
      softDrop();
      playSound("softDrop");
      break;
    case "rotateRight":
      event.preventDefault();
      rotatePiece("right");
      playSound("rotateRight");
      break;
    case "rotateLeft":
      event.preventDefault();
      rotatePiece("left");
      playSound("rotateLeft");
      break;
    case "hardDrop":
      event.preventDefault();
      hardDrop();
      playSound("hardDrop");
      break;
    case "hold":
      event.preventDefault();
      holdPiece();
      playSound("hold");
      break;
  }
});

restartButton.addEventListener("click", restartGame);

// 初期化: localStorage から最高スコアを読み込む
try {
  const saved = parseInt(localStorage.getItem("tetris_highscore"), 10);
  highScore = Number.isNaN(saved) ? 0 : saved;
} catch (e) {
  highScore = 0;
}

try {
  const savedSpeedMode = localStorage.getItem("tetris_speed_mode");
  setSpeedMode(savedSpeedMode === "fixed" ? "fixed" : "accelerate");
} catch (e) {
  setSpeedMode("accelerate");
}

if (highScoreEl) highScoreEl.textContent = highScore;

restartGame();
requestAnimationFrame(update);