import {
  createState,
  tryMove,
  isSolved,
  neighbors,
  shuffleBoard,
} from "./engine.js";
import { WorkshopMusic } from "./music.js";
const pictures = {
  workshop: "images/winter-snowfall.svg",
  village: "images/winter-aurora.svg",
  gifts: "images/winter-gifts.svg",
};
const pictureNames = {
  workshop: "Snowfall",
  village: "Aurora",
  gifts: "Gifts",
};
const $ = (id) => document.getElementById(id);
let csrf = "",
  user = null,
  run = null,
  state = null,
  started = 0,
  finished = false,
  busy = false,
  hintTimer,
  previewTimer;
let visitHistory = [],
  visitMagic = 3,
  visitStory = 0,
  visitGifts = new Set(),
  visitDifficulty = "normal";
const music = new WorkshopMusic();
const chapters = [
  "Santa opened the workshop and found all the pictures mixed up. The elves needed them to sort the Christmas deliveries.",
  "With the workshop ready, the elves carried their list to the snowy village. A family had left a light on to guide them.",
  "The last gifts were missing their labels. The elves put the pictures together and found the right addresses.",
  "By Christmas morning every gift had reached its home. Santa and the elves went back to the workshop for breakfast.",
];
const giftNames = {
  first_finish: "First finished puzzle",
  three_finished: "Three finished puzzles",
  no_magic: "Finished without magic",
  large_puzzle: "Finished a large puzzle",
};
function message(text) {
  $("saveStatus").textContent = text;
}
async function api(action, data) {
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const path =
      action === "finish" ? "finish.php" : "api.php?action=" + action;
    const response = await fetch(path, {
      method: data === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: controller.signal,
    });
    let result;
    try {
      result = await response.json();
    } catch {
      throw Error("Could not read the server response. Save not confirmed.");
    }
    if (result.csrf) csrf = result.csrf;
    if (!response.ok || !result.ok)
      throw Error(result.error?.message || "The request was rejected.");
    return result;
  } catch (e) {
    if (e.name === "AbortError")
      throw Error("Request timed out. Save not confirmed.");
    if (e instanceof TypeError)
      throw Error("Server unavailable. Save not confirmed.");
    throw e;
  } finally {
    clearTimeout(timeout);
  }
}
function setBusy(value) {
  busy = value;
  document.querySelectorAll("button").forEach((b) => {
    b.disabled = value;
  });
  if (!value && finished)
    document
      .querySelectorAll("#board button")
      .forEach((b) => (b.disabled = true));
}
async function action(work) {
  if (busy) return;
  setBusy(true);
  try {
    await work();
  } catch (e) {
    message(e.message);
  } finally {
    setBusy(false);
  }
}
function applyAccount(result) {
  if (!result.authenticated) return;
  user = result;
  $("accountForm").hidden = true;
  $("logout").hidden = false;
  $("accountStatus").textContent =
    "Signed in as " + user.profile.display_name + ".";
  $("theme").value = user.preferences.theme;
  $("profileInfo").textContent =
    "Next game: " +
    user.profile.difficulty +
    ". Magic: " +
    user.profile.magic +
    ". Story chapters: " +
    user.profile.story +
    " of 3.";
  $("gifts").textContent =
    "Gifts: " +
    (user.inventory.map((g) => giftNames[g.gift] || g.gift).join(", ") ||
      "none") +
    ".";
  setTheme();
  updateAssist();
}
function setTheme() {
  const selected = $("theme").value;
  const hour = new Date().getHours();
  const automatic =
    run?.theme ||
    user?.preferences.last_theme ||
    (hour >= 6 && hour < 18 ? "day" : "night");
  document.body.dataset.theme = selected === "auto" ? automatic : selected;
}
function updateAssist() {
  const balance = user ? user.profile.magic : visitMagic;
  $("assistStatus").textContent =
    "Magic: " +
    balance +
    ". Uses this game: " +
    (run?.assists || 0) +
    " of " +
    (run?.allowance || 0) +
    ". Hint: 3 seconds. Preview: 5 seconds. Each costs 1 magic.";
}
function buildBoard() {
  const board = $("board");
  board.replaceChildren();
  board.style.setProperty("--n", state.size);
  board.classList.remove("won");
  for (let tile = 1; tile < state.board.length; tile++) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.tile = tile;
    button.setAttribute("aria-label", "Tile " + tile);
    const span = document.createElement("span");
    span.textContent = tile;
    button.append(span);
    button.style.backgroundImage = `url("${pictures[run?.mode || $("mode").value]}")`;
    const x = (tile - 1) % state.size,
      y = Math.floor((tile - 1) / state.size);
    button.style.backgroundPosition = `${(x / (state.size - 1)) * 100}% ${(y / (state.size - 1)) * 100}%`;
    button.addEventListener("click", () => move(tile));
    button.addEventListener("keydown", (e) => {
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key))
        return;
      e.preventDefault();
      const z = state.board.indexOf(0),
        n = state.size;
      const i = {
        ArrowUp: z + n,
        ArrowDown: z - n,
        ArrowLeft: z + 1,
        ArrowRight: z - 1,
      }[e.key];
      if (neighbors(state.board, n).includes(i)) move(state.board[i]);
      else $("gameStatus").textContent = "No tile can slide that way.";
    });
    board.append(button);
  }
  draw();
}
function draw() {
  const legal = neighbors(state.board, state.size);
  for (const button of $("board").children) {
    const tile = Number(button.dataset.tile),
      i = state.board.indexOf(tile);
    button.style.transform = `translate(${(i % state.size) * 100}%,${Math.floor(i / state.size) * 100}%)`;
    button.classList.toggle("movable", legal.includes(i));
    button.setAttribute(
      "aria-label",
      "Tile " + tile + (legal.includes(i) ? ", movable" : ""),
    );
  }
  $("moves").textContent = state.moves.length;
  music.progress =
    state.board.filter((v, i) => v === (i + 1) % state.board.length).length /
    state.board.length;
}
function clearAssistance() {
  clearTimeout(hintTimer);
  clearTimeout(previewTimer);
  $("previewImage").hidden = true;
  document.querySelectorAll(".hint").forEach((e) => e.classList.remove("hint"));
}
function initialize(newRun) {
  clearAssistance();
  run = newRun;
  state = createState(run.board, run.size);
  started = performance.now();
  finished = false;
  $("size").value = String(run.size);
  $("mode").value = run.mode;
  $("timer").textContent = "0";
  $("retry").hidden = true;
  $("gameStatus").dataset.session = run.id || "";
  $("gameStatus").textContent =
    run.difficulty + " game started. " + (run.id ? "" : "Guest game.");
  setTheme();
  buildBoard();
  updateAssist();
  message(
    run.id ? "Game started." : "Guest game. Progress is lost after reload.",
  );
}
function offlineRun(reset = false) {
  const size = reset ? run.size : Number($("size").value),
    difficulty = reset
      ? run.difficulty
      : $("difficulty").value === "adaptive"
        ? visitDifficulty
        : $("difficulty").value;
  const generated = reset
    ? { board: run.board, solution: run.solution }
    : shuffleBoard(size, { easy: 3, normal: 6, hard: 12 }[difficulty]);
  const hour = new Date().getHours();
  return {
    id: null,
    size,
    mode: reset ? run.mode : $("mode").value,
    difficulty,
    board: generated.board,
    solution: generated.solution,
    allowance: { easy: 6, normal: 4, hard: 2 }[difficulty],
    assists: 0,
    theme: hour >= 6 && hour < 18 ? "day" : "night",
  };
}
function visitRecord(status) {
  if (!run || run.id) return;
  visitHistory.unshift({
    id: "visit",
    status,
    mode: run.mode,
    size: run.size,
    difficulty: run.difficulty,
    move_count: state.moves.length,
    elapsed_ms: Math.round(performance.now() - started),
    assists: run.assists,
    started_at: new Date().toISOString(),
  });
}
async function endRun() {
  if (!run || finished) return;
  if (run.id) await api("abandon", { session_id: run.id, moves: state.moves });
  else visitRecord("abandoned");
  finished = true;
}
async function newGame(reset = false) {
  if (user) {
    if (reset && run?.id) {
      const result = await api("reset", {
        session_id: run.id,
        moves: state.moves,
      });
      applyAccount(result);
      initialize(result.run);
    } else {
      await endRun();
      const result = await api("start", {
        size: Number($("size").value),
        mode: $("mode").value,
        difficulty: $("difficulty").value,
      });
      applyAccount(result);
      initialize(result.run);
    }
  } else {
    if (!reset) await endRun();
    else if (!finished) visitRecord("abandoned");
    initialize(offlineRun(reset && !!run));
  }
}
function move(tile) {
  if (busy || finished || !run) return;
  if (!tryMove(state, tile)) {
    $("gameStatus").textContent = "That tile is not next to the empty space.";
    return;
  }
  clearAssistance();
  draw();
  $("gameStatus").textContent = "Moved tile " + tile + ".";
  if (isSolved(state.board)) {
    finished = true;
    $("board").classList.add("won");
    music.victory();
    document
      .querySelectorAll("#board button")
      .forEach((b) => (b.disabled = true));
    if (run.id) action(saveFinish);
    else completeVisit();
  }
}
async function saveFinish() {
  $("gameStatus").textContent = "Puzzle solved. Saving...";
  let result;
  try {
    result = await api("finish", { session_id: run.id, moves: state.moves });
  } catch (e) {
    try {
      const history = await api("history");
      if (
        !history.history.some(
          (r) => Number(r.id) === run.id && r.status === "completed",
        )
      )
        throw e;
      result = await api("me");
    } catch {
      $("gameStatus").textContent = "Puzzle solved. Save not confirmed.";
      $("retry").hidden = false;
      throw e;
    }
  }
  applyAccount(result);
  $("gameStatus").textContent = "Puzzle solved. Saved game " + run.id + ".";
  $("retry").hidden = true;
  message("Game saved. You earned 2 magic.");

  await refresh();
  await scores();
}
function completeVisit() {
  visitRecord("completed");
  visitMagic += 2;
  visitStory = Math.min(3, visitStory + 1);
  visitGifts.add("first_finish");
  if (run.assists === 0) visitGifts.add("no_magic");
  const completed = visitHistory
    .filter((r) => r.status === "completed")
    .slice(0, 3);
  if (completed.length === 3) {
    visitGifts.add("three_finished");
    const seconds = completed.reduce((a, r) => a + r.elapsed_ms / 1000, 0) / 3,
      moves = completed.reduce((a, r) => a + r.move_count, 0) / 3;
    visitDifficulty =
      seconds < 120 && moves < 100
        ? "hard"
        : seconds > 300 || moves > 250
          ? "easy"
          : "normal";
  }
  $("gameStatus").textContent = "Puzzle solved. Guest result.";
  $("profileInfo").textContent =
    "Magic: " + visitMagic + ". Next game: " + visitDifficulty + ".";
  $("gifts").textContent =
    "Gifts: " + [...visitGifts].map((g) => giftNames[g]).join(", ");
  updateAssist();
  renderHistory(visitHistory);
  message("Not saved. Sign in before starting a game to save future results.");
}
async function assist(kind) {
  if (!run || finished) throw Error("Shuffle to start a game first.");
  clearAssistance();
  let result;
  if (run.id) {
    result = await api("assist", {
      session_id: run.id,
      moves: state.moves,
      kind,
      request_id: crypto.randomUUID(),
    });
    applyAccount(result);
    run.assists = result.assists;
  } else {
    if (run.assists >= run.allowance || visitMagic < 1)
      throw Error("No magic uses remain. Complete a puzzle to earn more.");
    visitMagic--;
    run.assists++;
    const path = [...state.moves].reverse().concat(run.solution),
      reduced = [];
    for (const tile of path) {
      if (reduced.at(-1) === tile) reduced.pop();
      else reduced.push(tile);
    }
    result = { tile: reduced[0], seconds: kind === "hint" ? 3 : 5 };
  }
  updateAssist();
  if (kind === "preview") {
    $("previewImage").src = pictures[run.mode];
    $("previewImage").hidden = false;
    previewTimer = setTimeout(
      () => ($("previewImage").hidden = true),
      result.seconds * 1000,
    );
  } else {
    const button = $("board").querySelector(`[data-tile="${result.tile}"]`);
    if (button) {
      button.classList.add("hint");
      hintTimer = setTimeout(
        () => button.classList.remove("hint"),
        result.seconds * 1000,
      );
      $("gameStatus").textContent =
        "Try tile " + result.tile + ". Hint shown for 3 seconds.";
    }
  }
}
function renderHistory(rows) {
  $("historyBody").replaceChildren();
  for (const r of rows) {
    const tr = document.createElement("tr");
    for (const value of [
      r.id,
      pictureNames[r.mode],
      r.size + "x" + r.size,
      r.difficulty,
      r.status,
      r.move_count,
      (r.elapsed_ms / 1000).toFixed(1),
      r.assists,
      r.started_at,
    ]) {
      const td = document.createElement("td");
      td.textContent = value;
      tr.append(td);
    }
    $("historyBody").append(tr);
  }
  const completed = rows.filter((r) => r.status === "completed");
  $("stats").textContent =
    completed.length +
    " completed games. " +
    rows.filter((r) => r.status === "abandoned").length +
    " unfinished games.";
}
async function refresh() {
  if (!user) {
    renderHistory(visitHistory);
    return;
  }
  const history = await api("history");
  renderHistory(history.history);
  const analytics = await api("analytics");
  $("analytics").replaceChildren();
  for (const g of analytics.groups) {
    const p = document.createElement("p");
    p.textContent = `${g.size}x${g.size}, ${pictureNames[g.mode]}, ${g.difficulty}, ${Number(g.assisted) ? "assisted" : "unassisted"}: ${g.completed} completed. Average ${Number(g.average_moves).toFixed(1)} moves and ${Number(g.average_seconds).toFixed(1)} seconds. Best ${Number(g.best_seconds).toFixed(1)} seconds.`;
    $("analytics").append(p);
  }
  for (const g of analytics.behavior) {
    const p = document.createElement("p");
    p.textContent = `${g.event}: ${g.samples} requests, average ${Number(g.average_request_ms).toFixed(2)} ms before commit and response.`;
    $("analytics").append(p);
  }
  for (const g of analytics.popularity) {
    const p = document.createElement("p");
    p.textContent =
      pictureNames[g.mode] + ": " + g.sessions + " started games.";
    $("analytics").append(p);
  }
  message("History updated.");
}
async function scores() {
  if (!user) throw Error("Sign in to view scores.");
  const difficulty =
    run?.difficulty ||
    ($("difficulty").value === "adaptive"
      ? user.profile.difficulty
      : $("difficulty").value);
  const qs = new URLSearchParams({
    size: $("size").value,
    mode: $("mode").value,
    difficulty,
    assisted: $("scoreAssisted").value,
  });
  const result = await api("scores&" + qs);
  $("scores").replaceChildren();
  $("scoreGroup").textContent =
    `${result.group.size}x${result.group.size}, ${pictureNames[result.group.mode]}, ${result.group.difficulty}, ${result.group.assisted === "1" ? "assisted" : "unassisted"}. ${result.scores.length} results.`;
  for (const row of result.scores) {
    const li = document.createElement("li");
    li.textContent =
      row.display_name +
      ": " +
      row.move_count +
      " moves, " +
      (row.elapsed_ms / 1000).toFixed(1) +
      " seconds, game " +
      row.id +
      ".";
    $("scores").append(li);
  }
}
$("accountForm").addEventListener("submit", (event) => {
  event.preventDefault();
  action(async () => {
    const result = await api(event.submitter.value, {
      username: $("username").value,
      password: $("password").value,
      display_name: $("displayName").value || $("username").value,
    });
    run = null;
    finished = false;
    $("password").value = "";
    applyAccount(result);
    await refresh();
  });
});
$("logout").onclick = () =>
  action(async () => {
    await endRun();
    await api("logout", {});
    user = null;
    run = null;
    $("accountForm").hidden = false;
    $("logout").hidden = true;
    $("accountStatus").textContent =
      "Not signed in. Games stay in memory for this visit.";
    $("profileInfo").textContent = "No saved progress.";
    $("gifts").textContent = "Gifts: none.";
    $("analytics").replaceChildren();
    $("scores").replaceChildren();
    renderHistory(visitHistory);
    updateAssist();
    message("Signed out.");
  });
$("shuffle").onclick = () => action(() => newGame());
$("reset").onclick = () => action(() => newGame(true));
$("abandon").onclick = () =>
  action(async () => {
    await endRun();
    $("gameStatus").textContent = "Game ended.";
    await refresh();
  });
$("hint").onclick = () => action(() => assist("hint"));
$("preview").onclick = () => action(() => assist("preview"));
$("retry").onclick = () => action(saveFinish);
$("refresh").onclick = () => action(refresh);
$("scoresRefresh").onclick = () => action(scores);
$("theme").onchange = () =>
  action(async () => {
    setTheme();
    if (user)
      applyAccount(
        await api("preferences", {
          theme: $("theme").value,
          music: !!music.context,
        }),
      );
  });
$("music").onclick = () =>
  action(async () => {
    if (music.context) {
      await music.stop();
      $("music").textContent = "Start music";
    } else {
      await music.start();
      $("music").textContent = "Stop music";
    }
    if (user)
      applyAccount(
        await api("preferences", {
          theme: $("theme").value,
          music: !!music.context,
        }),
      );
  });
$("readChapter").onclick = () =>
  action(async () => {
    const chapter = Number($("chapter").value);
    if (user) await api("story", { chapter });
    else if (chapter > visitStory)
      throw Error("Complete more puzzles to read this chapter.");
    $("storyText").textContent = chapters[chapter];
    $("storyStatus").textContent =
      chapter === 3
        ? "Story complete."
        : "Finish a puzzle to unlock the next chapter.";
  });
setInterval(() => {
  if (run && !finished) {
    const seconds = Math.floor((performance.now() - started) / 1000);
    $("timer").textContent = seconds;
    music.seconds = seconds;
  }
}, 200);
setInterval(() => {
  if (user && run?.id && !finished && !busy)
    action(() => api("checkpoint", { session_id: run.id, moves: state.moves }));
}, 15000);
state = createState(
  Array.from({ length: 16 }, (_, i) => (i + 1) % 16),
  4,
);
buildBoard();
setTheme();
$("storyText").textContent = chapters[0];
try {
  const result = await api("me");
  if (result.authenticated) {
    applyAccount(result);
    $("chapter").value = String(user.profile.story);
    $("storyText").textContent = chapters[user.profile.story];
    await refresh();
  } else message("");
} catch (e) {
  message(e.message + " You can still play as a guest.");
}
