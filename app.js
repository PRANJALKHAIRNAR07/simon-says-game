/* ============================================================
   SIMON SAYS - core state (kept from the original project)
   ============================================================ */
let gameSeq = [];
let userSeq = [];
let btns = ["yellow", "red", "purple", "green"];
let started = false;
let level = 0;

/* ============================================================
   NEW state added for the enhanced version
   ============================================================ */
let gameActive = false;      // true while a game is in progress (until Game Over)
let acceptingInput = false;  // true only while the player is allowed to click
let score = 0;
let best = 0;
let combo = 0;
let lives = 3;
let difficulty = "medium";
let soundEnabled = true;
let messageTimeout = null;
let achievedLevels = new Set();
let achievedCombos = new Set();
let audioCtx = null; // created lazily on first sound (browser autoplay rules)

const difficultyDelays = { easy: 700, medium: 450, hard: 250 };
const colorFrequencies = { yellow: 329.63, red: 261.63, purple: 392.0, green: 440.0 };
const feedbackMessages = ["Perfect! ✨", "Great!", "Nice!", "Awesome!"];

/* ============================================================
   DOM references
   ============================================================ */
let h2 = document.querySelector("#message");
let levelValue = document.querySelector("#levelValue");
let scoreValue = document.querySelector("#scoreValue");
let bestValue = document.querySelector("#bestValue");
let livesValue = document.querySelector("#livesValue");
let comboValue = document.querySelector("#comboValue");
let comboItem = document.querySelector("#comboItem");
let startBtn = document.querySelector("#startBtn");
let playAgainBtn = document.querySelector("#playAgainBtn");
let gameOverOverlay = document.querySelector("#gameOverOverlay");
let finalScore = document.querySelector("#finalScore");
let finalBest = document.querySelector("#finalBest");
let finalLevel = document.querySelector("#finalLevel");
let soundToggleBtn = document.querySelector("#soundToggle");
let toastContainer = document.querySelector("#toastContainer");
let gameArea = document.querySelector("#gameArea");
let diffButtons = document.querySelectorAll(".diff-btn");

/* ============================================================
   HIGH SCORE (localStorage) - wrapped so a storage error
   never breaks the game
   ============================================================ */
function loadHighScore() {
    try {
        let saved = localStorage.getItem("simonHighScore");
        return saved ? parseInt(saved, 10) || 0 : 0;
    } catch (err) {
        return 0;
    }
}

function saveHighScore(value) {
    try {
        localStorage.setItem("simonHighScore", value);
    } catch (err) {
        // ignore storage errors, game keeps working
    }
}

best = loadHighScore();

/* ============================================================
   UI helpers
   ============================================================ */
function updateInfoPanel() {
    levelValue.textContent = level;
    scoreValue.textContent = score;
    bestValue.textContent = best;
    livesValue.textContent = "❤️ ".repeat(lives).trim() || "💔";
    comboValue.textContent = `🔥 ${combo}x`;
}

function showMessage(text, revertDelay) {
    clearTimeout(messageTimeout);
    h2.textContent = text;
    if (revertDelay) {
        messageTimeout = setTimeout(() => {
            if (gameActive) {
                h2.textContent = `Level ${level}`;
            }
        }, revertDelay);
    }
}

function showToast(text) {
    let toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = text;
    toastContainer.appendChild(toast);
    setTimeout(() => {
        toast.remove();
    }, 2800);
}

function pulseCombo() {
    comboItem.classList.remove("combo-pulse");
    // force reflow so the animation can replay
    void comboItem.offsetWidth;
    comboItem.classList.add("combo-pulse");
}

function shakeGameArea() {
    gameArea.classList.remove("shake");
    void gameArea.offsetWidth;
    gameArea.classList.add("shake");
}

/* ============================================================
   SOUND (Web Audio API - no external files needed)
   ============================================================ */
function getAudioContext() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    return audioCtx;
}

function playTone(color) {
    if (!soundEnabled) return;
    try {
        let ctx = getAudioContext();
        let oscillator = ctx.createOscillator();
        let gainNode = ctx.createGain();

        oscillator.type = "sine";
        oscillator.frequency.value = colorFrequencies[color] || 300;

        gainNode.gain.setValueAtTime(0.25, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);

        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);

        oscillator.start();
        oscillator.stop(ctx.currentTime + 0.3);
    } catch (err) {
        // if the browser blocks/doesn't support audio, just skip sound
    }
}

function toggleSound() {
    soundEnabled = !soundEnabled;
    soundToggleBtn.textContent = soundEnabled ? "🔊 Sound On" : "🔇 Sound Off";
}

/* ============================================================
   DIFFICULTY
   ============================================================ */
function setDifficulty(newDifficulty) {
    if (gameActive) return; // locked while a game is running
    difficulty = newDifficulty;
    diffButtons.forEach((btn) => {
        btn.classList.toggle("selected", btn.dataset.difficulty === difficulty);
    });
}

function getFlashDelay() {
    let base = difficultyDelays[difficulty];
    // speed gradually increases with level, but never below a safe floor
    let reduced = base - (level - 1) * 12;
    return Math.max(reduced, 150);
}

/* ============================================================
   BUTTON FLASH ANIMATIONS (each button flashes only once)
   ============================================================ */
function gameFlash(btn, duration) {
    btn.classList.add("flash");
    setTimeout(function () {
        btn.classList.remove("flash");
    }, duration);
}

function userFlash(btn) {
    btn.classList.add("userflash");
    setTimeout(function () {
        btn.classList.remove("userflash");
    }, 200);
}

/* ============================================================
   ACHIEVEMENTS (toast notifications, no alert())
   ============================================================ */
function checkAchievements() {
    if ((level === 5 || level === 10 || level === 15) && !achievedLevels.has(level)) {
        achievedLevels.add(level);
        showToast(`🏆 Reached Level ${level}`);
    }
    if ((combo === 5 || combo === 10) && !achievedCombos.has(combo)) {
        achievedCombos.add(combo);
        showToast(`🔥 ${combo} Round Combo`);
    }
}

/* ============================================================
   CORE GAME FLOW
   ============================================================ */
function startGame() {
    gameSeq = [];
    userSeq = [];
    level = 0;
    score = 0;
    combo = 0;
    lives = 3;
    achievedLevels = new Set();
    achievedCombos = new Set();
    gameActive = true;
    started = true;
    acceptingInput = false;

    gameOverOverlay.classList.add("hidden");
    startBtn.disabled = true;
    diffButtons.forEach((btn) => (btn.disabled = true));

    updateInfoPanel();
    showMessage("Get ready...");

    setTimeout(nextLevel, 700);
}

function nextLevel() {
    if (!gameActive) return;
    userSeq = [];
    level++;
    updateInfoPanel();
    showMessage(`Level ${level}`);

    let randIdx = Math.floor(Math.random() * btns.length);
    let randColor = btns[randIdx];
    gameSeq.push(randColor);

    // Only show the newly added color - the sequence is NOT replayed from the start
    playNewStep();
}

// Flashes just the latest color that was added to the sequence (normal level-up)
function playNewStep() {
    acceptingInput = false;
    let delay = getFlashDelay();
    let flashDuration = Math.min(delay - 60, 250);
    let color = gameSeq[gameSeq.length - 1];
    let btn = document.querySelector(`.${color}`);

    setTimeout(() => {
        if (!gameActive) return;
        gameFlash(btn, flashDuration);
        playTone(color);
        setTimeout(() => {
            acceptingInput = true;
        }, flashDuration + 150);
    }, 400);
}

// Replays the ENTIRE sequence from the start - used only when the player
// needs to see the sequence again after losing a life
function playFullSequence() {
    acceptingInput = false;
    let delay = getFlashDelay();
    let flashDuration = Math.min(delay - 60, 250);

    function playStep(i) {
        if (!gameActive) return;
        if (i >= gameSeq.length) {
            acceptingInput = true;
            return;
        }
        let color = gameSeq[i];
        let btn = document.querySelector(`.${color}`);
        gameFlash(btn, flashDuration);
        playTone(color);
        setTimeout(() => playStep(i + 1), delay);
    }

    setTimeout(() => playStep(0), 400);
}

function checkAns(idx) {
    if (userSeq[idx] === gameSeq[idx]) {
        if (userSeq.length === gameSeq.length) {
            acceptingInput = false;
            levelComplete();
        }
    } else {
        wrongAnswer();
    }
}

function levelComplete() {
    combo++;
    let basePoints = level * 10;
    let comboBonus = combo > 1 ? (combo - 1) * 5 : 0;
    score += basePoints + comboBonus;

    updateInfoPanel();
    pulseCombo();
    checkAchievements();

    let feedback = feedbackMessages[Math.floor(Math.random() * feedbackMessages.length)];
    showMessage(`${feedback} +${basePoints + comboBonus}`);

    setTimeout(nextLevel, 900);
}

function wrongAnswer() {
    acceptingInput = false;
    lives--;
    combo = 0;
    updateInfoPanel();
    shakeGameArea();
    showMessage("❌ Not quite - watch closely!");

    if (lives <= 0) {
        setTimeout(gameOver, 500);
    } else {
        setTimeout(() => {
            userSeq = [];
            showMessage(`Watch again - Level ${level}`);
            playFullSequence();
        }, 900);
    }
}

function gameOver() {
    gameActive = false;
    started = false;
    acceptingInput = false;

    let isNewHighScore = score > best;
    if (isNewHighScore) {
        best = score;
        saveHighScore(best);
    }

    updateInfoPanel();

    finalScore.textContent = score;
    finalBest.textContent = best;
    finalLevel.textContent = level;
    gameOverOverlay.classList.remove("hidden");

    if (isNewHighScore) {
        showMessage("🏆 New High Score!");
        showToast("👑 New High Score!");
    } else {
        showMessage("Game Over - press Play Again");
    }

    startBtn.textContent = "Play Again";
    startBtn.disabled = false;
    diffButtons.forEach((btn) => (btn.disabled = false));
}

/* ============================================================
   USER INPUT
   ============================================================ */
function btnPress() {
    if (!gameActive || !acceptingInput) return; // block clicks while computer plays / between rounds

    let btn = this;
    userFlash(btn);
    let userColor = btn.getAttribute("id");
    playTone(userColor);
    userSeq.push(userColor);
    checkAns(userSeq.length - 1);
}

/* ============================================================
   EVENT LISTENERS (attached once)
   ============================================================ */
let allBtns = document.querySelectorAll(".btn");
for (let btn of allBtns) {
    btn.addEventListener("click", btnPress);
}

startBtn.addEventListener("click", startGame);
playAgainBtn.addEventListener("click", startGame);
soundToggleBtn.addEventListener("click", toggleSound);

diffButtons.forEach((btn) => {
    btn.addEventListener("click", () => setDifficulty(btn.dataset.difficulty));
});

// keyboard start support, kept from the original project
document.addEventListener("keypress", function () {
    if (!gameActive) {
        startGame();
    }
});

/* ============================================================
   INITIAL SETUP
   ============================================================ */
setDifficulty("medium");
updateInfoPanel();
