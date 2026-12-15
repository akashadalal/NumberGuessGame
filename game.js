const elements = {
  form: document.querySelector("#guess-form"),
  input: document.querySelector("#guess-input"),
  submitButton: document.querySelector("#guess-form button[type='submit']"),
  feedback: document.querySelector("#feedback"),
  feedbackText: document.querySelector("#feedback-text"),
  attemptCount: document.querySelector("#attempt-count"),
  currentScore: document.querySelector("#current-score"),
  timeRemaining: document.querySelector("#time-remaining"),
  bestScore: document.querySelector("#best-score"),
  newGameButton: document.querySelector("#new-game"),
  newGameLabel: document.querySelector("#new-game-label"),
  rangeLabel: document.querySelector("#range-label"),
  difficultyButtons: [...document.querySelectorAll(".difficulty-option")],
  leaderboardList: document.querySelector("#leaderboard-list"),
  themeButtons: [...document.querySelectorAll(".theme-button")],
  themeColor: document.querySelector('meta[name="theme-color"]'),
  soundToggle: document.querySelector("#sound-toggle"),
  soundIcon: document.querySelector("#sound-toggle .sound-icon"),
  soundLabel: document.querySelector("#sound-toggle .sound-label")
};

const difficulties = {
  easy: { max: 50 },
  medium: { max: 100 },
  hard: { max: 500 }
};

const storageKeys = {
  bestScores: "lucky-number-best",
  leaderboard: "lucky-number-leaderboard",
  theme: "lucky-number-theme",
  sound: "lucky-number-sound"
};

const initialScore = 100;
const pointsPerMiss = 5;
const leaderboardLimit = 5;
const roundDurationSeconds = 60;
const audio = {
  context: null,
  enabled: true
};

const game = {
  difficulty: "medium",
  secretNumber: null,
  guesses: 0,
  score: initialScore,
  started: false,
  over: false,
  previousGuess: undefined,
  timerDeadline: null,
  remainingSeconds: roundDurationSeconds,
  timerInterval: null
};

// Storage

function readBestScores() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKeys.bestScores) || "{}");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      return saved;
    }

    // Older versions stored a single best score for Medium as a number.
    if (Number.isInteger(saved) && saved > 0) {
      return { medium: saved };
    }
  } catch (error) {
    console.warn("Could not read saved best scores.", error);
  }

  return {};
}

function saveBestScore(score) {
  try {
    const bestScores = readBestScores();
    bestScores[game.difficulty] = score;
    localStorage.setItem(storageKeys.bestScores, JSON.stringify(bestScores));
  } catch (error) {
    console.warn("Could not save your best score.", error);
  }
}

function readLeaderboard() {
  try {
    const savedScores = JSON.parse(localStorage.getItem(storageKeys.leaderboard) || "[]");
    if (!Array.isArray(savedScores)) {
      console.warn("Saved leaderboard data is invalid.");
      return [];
    }

    return savedScores
      .filter(isValidLeaderboardEntry)
      .sort((first, second) => second.score - first.score)
      .slice(0, leaderboardLimit);
  } catch (error) {
    console.warn("Could not read the leaderboard.", error);
    return [];
  }
}

function isValidLeaderboardEntry(entry) {
  return entry
    && Number.isInteger(entry.score)
    && Object.hasOwn(difficulties, entry.difficulty)
    && Number.isInteger(entry.guesses)
    && entry.guesses > 0;
}

function saveLeaderboardScore() {
  try {
    const scores = readLeaderboard();
    scores.push({
      score: game.score,
      difficulty: game.difficulty,
      guesses: game.guesses
    });
    scores.sort((first, second) => second.score - first.score);
    localStorage.setItem(storageKeys.leaderboard, JSON.stringify(scores.slice(0, leaderboardLimit)));
  } catch (error) {
    console.warn("Could not save the leaderboard.", error);
  }

  renderLeaderboard();
}

// Rendering

function setFeedback(message, state = "") {
  elements.feedbackText.textContent = message;
  if (state) {
    elements.feedback.dataset.state = state;
  } else {
    delete elements.feedback.dataset.state;
  }
}

function renderAttempts() {
  elements.attemptCount.textContent = String(game.guesses);
}

function renderScore() {
  elements.currentScore.textContent = String(game.score);
}

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function renderRemainingTime() {
  elements.timeRemaining.textContent = formatTime(game.remainingSeconds);
  elements.timeRemaining.classList.toggle("time-warning", game.remainingSeconds <= 10);
}

function handleTimerExpired() {
  if (!game.started || game.over) return;

  game.remainingSeconds = 0;
  renderRemainingTime();
  setFeedback(`Time’s up! The number was ${game.secretNumber}. Start a new game to try again.`, "error");
  finishGame();
  playSound("timeout");
}

function updateTimer() {
  if (game.timerDeadline === null) return;

  game.remainingSeconds = Math.max(0, Math.ceil((game.timerDeadline - Date.now()) / 1000));
  renderRemainingTime();
  if (game.remainingSeconds === 0) handleTimerExpired();
}

function startTimer() {
  stopTimer();
  game.remainingSeconds = roundDurationSeconds;
  game.timerDeadline = Date.now() + roundDurationSeconds * 1000;
  renderRemainingTime();
  game.timerInterval = window.setInterval(updateTimer, 250);
}

function stopTimer() {
  if (game.timerInterval !== null) {
    window.clearInterval(game.timerInterval);
    game.timerInterval = null;
  }
  if (game.timerDeadline !== null) {
    game.remainingSeconds = Math.max(0, Math.ceil((game.timerDeadline - Date.now()) / 1000));
    renderRemainingTime();
  }
  game.timerDeadline = null;
}

function renderBestScore() {
  const best = readBestScores()[game.difficulty];
  elements.bestScore.textContent = Number.isInteger(best) && best > 0
    ? `${best} ${best === 1 ? "guess" : "guesses"}`
    : "—";
}

function createLeaderboardRow(entry, index) {
  const row = document.createElement("li");
  row.className = "leaderboard-entry";

  const rank = document.createElement("span");
  rank.className = "leaderboard-rank";
  rank.textContent = String(index + 1).padStart(2, "0");

  const details = document.createElement("span");
  details.className = "leaderboard-details";

  const mode = document.createElement("strong");
  mode.textContent = `${entry.difficulty[0].toUpperCase()}${entry.difficulty.slice(1)}`;

  const attempts = document.createElement("small");
  attempts.textContent = `${entry.guesses} ${entry.guesses === 1 ? "guess" : "guesses"}`;

  const points = document.createElement("strong");
  points.className = "leaderboard-points";
  points.textContent = `${entry.score} pts`;

  details.append(mode, attempts);
  row.append(rank, details, points);
  return row;
}

function renderLeaderboard() {
  const scores = readLeaderboard();
  elements.leaderboardList.replaceChildren();

  if (scores.length === 0) {
    const emptyState = document.createElement("li");
    emptyState.className = "leaderboard-empty";
    emptyState.textContent = "No scores yet. Win a game to claim the top spot!";
    elements.leaderboardList.append(emptyState);
    return;
  }

  scores.forEach((entry, index) => {
    elements.leaderboardList.append(createLeaderboardRow(entry, index));
  });
}

// Theme preference

function setTheme(theme, persist = true) {
  if (theme !== "light" && theme !== "dark") return;

  document.documentElement.dataset.theme = theme;
  elements.themeButtons.forEach((button) => {
    const selected = button.dataset.themeChoice === theme;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  elements.themeColor.content = theme === "light" ? "#f2f5f0" : "#101522";

  if (persist) {
    try {
      localStorage.setItem(storageKeys.theme, theme);
    } catch (error) {
      console.warn("Could not save your theme preference.", error);
    }
  }
}

function loadThemePreference() {
  try {
    const savedTheme = localStorage.getItem(storageKeys.theme);
    setTheme(savedTheme === "light" ? "light" : "dark", false);
  } catch (error) {
    console.warn("Could not read your theme preference.", error);
    setTheme("dark", false);
  }
}

// Audio

function setSoundEnabled(enabled, persist = true) {
  audio.enabled = enabled;
  elements.soundToggle.setAttribute("aria-pressed", String(enabled));
  elements.soundToggle.setAttribute("aria-label", `Turn sound ${enabled ? "off" : "on"}`);
  elements.soundIcon.textContent = enabled ? "♫" : "♪";
  elements.soundLabel.textContent = `Sound ${enabled ? "on" : "off"}`;

  if (persist) {
    try {
      localStorage.setItem(storageKeys.sound, String(enabled));
    } catch (error) {
      console.warn("Could not save your sound preference.", error);
    }
  }
}

function loadSoundPreference() {
  try {
    audio.enabled = localStorage.getItem(storageKeys.sound) !== "false";
  } catch (error) {
    console.warn("Could not read your sound preference.", error);
    audio.enabled = true;
  }
  setSoundEnabled(audio.enabled, false);
}

function getAudioContext() {
  if (audio.context) return audio.context;

  const AudioContextConstructor = window.AudioContext;
  if (!AudioContextConstructor) {
    console.warn("Web Audio is not supported in this browser.");
    return null;
  }

  audio.context = new AudioContextConstructor();
  return audio.context;
}

function playTone(frequency, startTime, duration, volume = 0.08, wave = "sine") {
  const context = getAudioContext();
  if (!context) return;

  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(frequency, startTime);
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration + 0.02);
}

function playSound(kind) {
  if (!audio.enabled) return;

  try {
    const context = getAudioContext();
    if (!context) return;
    if (context.state === "suspended") {
      context.resume().catch((error) => {
        console.warn("Could not start game audio.", error);
      });
    }

    const now = context.currentTime;
    if (kind === "win") {
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        playTone(frequency, now + index * 0.11, 0.38, 0.075, "sine");
      });
      return;
    }

    if (kind === "miss") {
      playTone(392, now, 0.14, 0.045, "triangle");
      playTone(293.66, now + 0.09, 0.2, 0.035, "sine");
      return;
    }

    if (kind === "timeout") {
      playTone(349.23, now, 0.3, 0.055, "triangle");
      playTone(261.63, now + 0.18, 0.45, 0.045, "sine");
      return;
    }

    if (kind === "start") {
      playTone(587.33, now, 0.12, 0.035, "sine");
      playTone(783.99, now + 0.07, 0.16, 0.035, "sine");
    }
  } catch (error) {
    console.warn("Could not play the game sound.", error);
  }
}

// Round state

function resetRound() {
  stopTimer();
  game.secretNumber = null;
  game.guesses = 0;
  game.score = initialScore;
  game.remainingSeconds = roundDurationSeconds;
  game.started = false;
  game.over = false;
  game.previousGuess = undefined;
  elements.input.value = "";
  elements.input.disabled = true;
  elements.submitButton.disabled = true;
  elements.newGameLabel.textContent = "Start game";
  renderAttempts();
  renderScore();
  renderRemainingTime();
}

function setDifficulty(difficulty) {
  if (game.started && !game.over) return;
  if (!Object.hasOwn(difficulties, difficulty)) {
    console.warn(`Unknown difficulty: ${difficulty}`);
    return;
  }

  game.difficulty = difficulty;
  const max = difficulties[difficulty].max;

  elements.difficultyButtons.forEach((button) => {
    const selected = button.dataset.difficulty === difficulty;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
    button.disabled = false;
  });

  resetRound();
  elements.rangeLabel.textContent = `1 and ${max}`;
  elements.input.max = String(max);
  setFeedback(`Ready for ${difficulty}? Start the game when you’re ready.`);
  renderBestScore();
}

function startGame() {
  stopTimer();
  const max = difficulties[game.difficulty].max;

  // Multiplying by the range and adding one includes both endpoints.
  game.secretNumber = Math.floor(Math.random() * max) + 1;
  game.guesses = 0;
  game.score = initialScore;
  game.remainingSeconds = roundDurationSeconds;
  game.started = true;
  game.over = false;
  game.previousGuess = undefined;

  elements.input.value = "";
  elements.input.min = "1";
  elements.input.max = String(max);
  elements.input.disabled = false;
  elements.submitButton.disabled = false;
  elements.difficultyButtons.forEach((button) => {
    button.disabled = true;
  });
  elements.newGameLabel.textContent = "Restart game";
  setFeedback("Your first instinct is usually the best one.");
  renderAttempts();
  renderScore();
  startTimer();
  playSound("start");
  elements.input.focus();
}

function finishGame() {
  game.over = true;
  stopTimer();
  elements.input.disabled = true;
  elements.submitButton.disabled = true;
  elements.difficultyButtons.forEach((button) => {
    button.disabled = false;
  });
}

function recordWin() {
  setFeedback(
    `You found it in ${game.guesses} ${game.guesses === 1 ? "guess" : "guesses"}! Final score: ${game.score} points.`,
    "success"
  );
  saveLeaderboardScore();

  const best = readBestScores()[game.difficulty];
  if (!Number.isInteger(best) || game.guesses < best) {
    saveBestScore(game.guesses);
    renderBestScore();
    elements.feedbackText.textContent += " New personal best!";
  }

  finishGame();
  playSound("win");
}

// Guess handling

function readGuess() {
  const guess = Number(elements.input.value);
  const max = difficulties[game.difficulty].max;

  if (!elements.input.value.trim() || !Number.isInteger(guess) || guess < 1 || guess > max) {
    setFeedback(`Enter a whole number between 1 and ${max}.`, "error");
    elements.input.focus();
    return null;
  }

  if (guess === game.previousGuess) {
    setFeedback("You already tried that number. Go with a different hunch.", "error");
    elements.input.select();
    return null;
  }

  return guess;
}

function handleGuess(event) {
  event.preventDefault();
  if (!game.started || game.over) return;

  updateTimer();
  if (game.over) return;

  const guess = readGuess();
  if (guess === null) return;

  game.previousGuess = guess;
  game.guesses += 1;
  renderAttempts();

  if (guess === game.secretNumber) {
    recordWin();
    return;
  }

  game.score -= pointsPerMiss;
  renderScore();
  playSound("miss");
  setFeedback(guess > game.secretNumber
    ? "Too high! Try a lower number."
    : "Too low! Try a higher number.");
  elements.input.value = "";
  elements.input.focus();
}

// Event wiring and initial view

function handleDifficultyClick(event) {
  setDifficulty(event.currentTarget.dataset.difficulty);
}

elements.form.addEventListener("submit", handleGuess);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) updateTimer();
});
elements.newGameButton.addEventListener("click", startGame);
elements.difficultyButtons.forEach((button) => {
  button.addEventListener("click", handleDifficultyClick);
});
elements.themeButtons.forEach((button) => {
  button.addEventListener("click", () => setTheme(button.dataset.themeChoice));
});
elements.soundToggle.addEventListener("click", () => {
  setSoundEnabled(!audio.enabled);
});

loadThemePreference();
loadSoundPreference();
setDifficulty(game.difficulty);
renderLeaderboard();
