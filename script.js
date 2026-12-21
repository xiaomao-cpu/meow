let quizConfig = null;
const GOOGLE_SHEETS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbxOGQQezCDKLjf6PwtQ1w4hSNXSrHmd-l5A9HHdLlKIj7mGqgQo5ZGTEZNX2gSoLGma/exec"; // 在此填入部署後的 Google Apps Script 網頁應用程式網址
let currentPath = [];
let currentStep = 0;
let gender = null;
let userAnswers = {};
let userMeta = {
    lineNickname: "",
    playDate: ""
};
let historyStack = [];
let multiSelectState = [];
let isBgmOn = false;
let isIntroActive = false;
let currentIntroStep = 0;
function resolveDmGender() {
    if (window.QUIZ_DM_GENDER === "F" || window.QUIZ_DM_GENDER === "M") {
        return window.QUIZ_DM_GENDER;
    }
    const dmParam = new URLSearchParams(window.location.search).get("dm");
    if (dmParam && (dmParam.toUpperCase() === "M" || dmParam.toUpperCase() === "MALE")) {
        return "M";
    }
    return "F"; // 預設 3男3女版（女游泉／男畔）
}
let dmGender = resolveDmGender();
const SYSTEM_CONFIG_KEY = "__system_config__";

const els = {
    home: document.getElementById("home-screen"),
    quiz: document.getElementById("quiz-screen"),
    result: document.getElementById("result-screen"),
    start: document.getElementById("start-button"),
    restart: document.getElementById("restart-button"),
    prev: document.getElementById("prev-button"),
    next: document.getElementById("next-button"),
    audio: document.getElementById("audio-toggle"),
    copy: document.getElementById("copy-button"),
    copyStatus: document.getElementById("copy-status"),
    progress: document.getElementById("progress-bar"),
    questionCount: document.getElementById("question-count"),
    questionText: document.getElementById("question-text"),
    options: document.getElementById("options"),
    resultContent: document.getElementById("result-content")
};

let bgm = null;
try {
    bgm = new Audio("assets/bgm.mp3");
    if (bgm) bgm.loop = true;
} catch (e) {
    console.warn("BGM 初始化跳過 (相容性保護):", e);
}

let audioCtx = null;
function getAudioContext() {
    if (!audioCtx) {
        const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
        if (AudioCtxClass) audioCtx = new AudioCtxClass();
    }
    if (audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume();
    }
    return audioCtx;
}

function playPaperSFX() {
    try {
        const ctx = getAudioContext();
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(420, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.08);
    } catch (e) { }
}

function playUnlockSFX() {
    try {
        const ctx = getAudioContext();
        if (!ctx) return;
        const now = ctx.currentTime;
        [523.25, 659.25, 783.99, 1046.50].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0, now + i * 0.06);
            gain.gain.linearRampToValueAtTime(0.15, now + i * 0.06 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + i * 0.06);
            osc.stop(now + i * 0.06 + 0.35);
        });
    } catch (e) { }
}

function fadeBGM(targetVolume, duration = 800) {
    if (!bgm) return;
    const startVol = bgm.volume;
    const startTime = performance.now();
    function step(now) {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);
        bgm.volume = startVol + (targetVolume - startVol) * progress;
        if (progress < 1) {
            requestAnimationFrame(step);
        } else if (targetVolume === 0) {
            bgm.pause();
        }
    }
    if (targetVolume > 0 && bgm.paused) {
        bgm.play().catch(() => { });
    }
    requestAnimationFrame(step);
}

const introQuestions = [
    {
        id: "lineNickname",
        label: "LINE 暱稱",
        text: "請輸入你的 LINE 暱稱",
        placeholder: "例如：小貓",
        hint: "",
        error: "請輸入 LINE 暱稱。"
    },
    {
        id: "playDate",
        label: "遊玩時間",
        text: "請輸入你的遊玩時間",
        placeholder: "2026/07/08",
        hint: "只要輸入 8 位數字，系統會自動補上 /，例如 20260708。",
        error: "請使用 xxxx/xx/xx 格式，例如 2026/07/08。"
    }
];

const FALLBACK_QUIZ_CONFIG = {
    "characters": {
        "1": { "name": "畔（男生版）", "image": "assets/畔（男）.jpg", "resultText": "「我們都一樣，心甘情願的被困在以愛為名的囚牢中」" },
        "2": { "name": "默", "image": "assets/默.jpg", "resultText": "「她在，我便在；她走，我跟上。」" },
        "3": { "name": "伽涅", "image": "assets/伽.jpg", "resultText": "「於是我打開鏡子，與你相擁，與我相擁。 」" },
        "4": { "name": "畔（女生版）", "image": "assets/畔（女）.jpg", "resultText": "「我們都一樣，心甘情願的被困在以愛為名的囚牢中」" },
        "5": { "name": "明昔", "image": "assets/明.jpg", "resultText": "「她明知是虛妄，依舊奔赴。」" },
        "6": { "name": "艾蕾", "image": "assets/艾.jpg", "resultText": "「你比我，更像我。 」" },
        "7": { "name": "芙羅拉", "image": "assets/芙.jpg", "resultText": "「你別坐高台，你要掉下來；你這麼好的人，就該和我一樣壞。」" }
    },
    "targetCharacters": { "M": ["1", "2", "3"], "F": ["4", "5", "6", "7"] },
    "paths": { "M": [0, 1, 2, 3, 5, 6, 8], "F": [0, 1, 2, 4, 5, 6, 7] },
    "mutuallyExclusive": { "3": "I", "4": "K" },
    "maxScores": { "1": 8, "2": 7, "3": 7, "4": 8, "5": 6, "6": 7, "7": 6 },
    "questions": [
        { "id": 0, "type": "single", "text": "請選擇您的性別", "options": [{ "val": "M", "text": "我是男生" }, { "val": "F", "text": "我是女生" }] },
        {
            "id": 1, "type": "single", "text": "您遇到一個可以為之付出一切的愛人，您希望他是什麼樣的人？", "options": [
                { "val": "A", "text": "A 願他是先向我俯身的人，將滿腔偏愛毫無保留地傾注於我。\n而這一切的前提，是我們同樣熾熱地深愛著彼此。" },
                { "val": "B", "text": "B 愛從來不是一場衡量得失的付出。\n我甘願為你燃盡所有，只因在漫長晦暗的歲月裡，你曾是我生命中無可替代的微光。" },
                { "val": "C", "text": "C 我本不信世間會有這樣一個人，畢竟我最深愛的永遠是自己。\n可那個人終究會出現，只不過是因為我在他眼底，看見了與我如出一轍的倒影。" },
                { "val": "D", "text": "D 我從不打算交出真心，我只享受掌控這場情感博弈的愉悅。\n作為暗處的獵手，甚至披上楚楚可憐的皮囊誘他步步淪陷，才最令我沉醉。", "femaleOnly": true }
            ]
        },
        {
            "id": 2, "type": "single", "text": "您更想體驗哪種愛情？", "options": [
                { "val": "A", "text": "A 命運總讓我們在擦肩的縫隙裡不斷錯過。\n我們彼此互為心底遙不可及的白月光，明明「深愛」入骨，卻始終欠缺一場真正「相愛」的光陰。\n那是刻在餘生裡的遺憾，而我願耗盡所有，去填補這份未盡的圓滿。" },
                { "val": "B", "text": "B 用「愛情」來定義這段關係，未免太過庸俗。\n世上最值得傾心的終究是自己，可你偏偏是我的鏡中倒影，是塵世裡唯一能看透我本質的人。\n正因我如此瘋狂地迷戀著自己，才同樣無可救藥地沉溺於你。" },
                { "val": "C", "text": "C 互為彼此最深的鐐銬，才是這場羈絆最真實的模樣。\n兩顆殘缺而惶恐的心，只能以最極端的姿態將對方死死扣留在身旁，即便身軀被刻下疼痛的烙印，只要能換來永恆的相守，於我而言便是極致的幸福。" },
                { "val": "D", "text": "D 我們不問真心，只談佔有。\n你曾是我仰望過最潔淨無瑕的存在，可我偏想親手將你拉下神壇。\n唯有染上與我同樣的汙濁與罪孽，你才能徹底成為只屬於我的所有物。", "femaleOnly": true }
            ]
        },
        {
            "id": 3, "type": "multi", "text": "您絕對不能接受的雷點是？（多選題）", "options": [
                { "val": "A", "text": "A 我無法接受我的 cp 擁有一條姐妹線，占比程度大過於我。即使我與我的 cp 在故事中都沒有把愛情線放在第一位，即便我忙得不可開交有其他的事情要做，我也無法接受。" },
                { "val": "B", "text": "B 我無法接受偽替身文學。（您在故事中是知情，且甘願的情況下。）" },
                { "val": "C", "text": "C 我無法接受外顯女 A 男 O 的感覺。（女 A 男 O 的粗略解釋：在一段感情中，女生是看起來更強勢的那一方。）" },
                { "val": "D", "text": "D 我無法接受游離主線。" },
                { "val": "E", "text": "E 我無法接受與 NPC 談戀愛。" },
                { "val": "F", "text": "F 我無法接受自身道德底線過低。" },
                { "val": "G", "text": "G 我無法接受自己與 cp 以外的玩家有大輸出互動。" },
                { "val": "H", "text": "H 我無法接受 cp 與自己以外的玩家有大輸出互動。" },
                { "val": "I", "text": "I 以上我都可以接受。" }
            ]
        },
        {
            "id": 4, "type": "multi", "text": "您絕對不能接受的雷點是？（多選題）", "options": [
                { "val": "A", "text": "A 我無法接受我擁有一條「超越友情」的，邪門的姐妹線。" },
                { "val": "B", "text": "B 我無法接受視角低，哪怕低視角會讓我看到更多的反轉，會讓我「擁有」更多的反轉。" },
                { "val": "C", "text": "C 我無法接受在一段感情中，外顯女 A 男 O 的感覺。（女 A 男 O 的粗略解釋：在一段感情中，女生是看起來強勢的那一方。）" },
                { "val": "D", "text": "D 我實在無法接受成為小丑，哪怕是會得到很好的體驗，我也絕對不想成為小丑。" },
                { "val": "E", "text": "E 我無法接受被背刺。" },
                { "val": "F", "text": "F 我無法接受與 NPC 互動。" },
                { "val": "G", "text": "G 我無法接受自身道德底線過低。" },
                { "val": "H", "text": "H 我無法接受類女同線。" },
                { "val": "I", "text": "I 我無法接受自己與 cp 以外的玩家有大輸出互動。" },
                { "val": "J", "text": "J 我無法接受 cp 與自己以外的玩家有大輸出互動。" },
                { "val": "K", "text": "K 以上都可接受。" }
            ]
        },
        {
            "id": 5, "type": "single", "text": "您是否能扛壓？", "options": [
                { "val": "A", "text": "A 我是脆弱的小花花，我無法抗壓。" },
                { "val": "B", "text": "B 一般般，可以接受抗壓。" },
                { "val": "C", "text": "C 我能扛著十公斤壓力跑二十公里！" }
            ]
        },
        {
            "id": 6, "type": "single", "text": "在劇本體驗過程中，您是否喜歡互動輸出？", "options": [
                { "val": "A", "text": "A 我只想在角落縮著看大家表演。" },
                { "val": "B", "text": "B 一般般，給我大卡還是能演得起來。" },
                { "val": "C", "text": "C 全體目光朝我看齊！" }
            ]
        },
        {
            "id": 7, "type": "multi", "text": "您更喜歡以下哪些情感體驗呢？（多選）", "options": [
                { "val": "A", "text": "A NPC 沉浸式戀愛，又戀又陪。" },
                { "val": "B", "text": "B 偏愛。" },
                { "val": "C", "text": "C 強制愛。" },
                { "val": "D", "text": "D 被強制愛。" },
                { "val": "E", "text": "E 主動出擊，把高嶺之花拉下神壇。" },
                { "val": "F", "text": "F 純愛。" },
                { "val": "G", "text": "G 背刺。" },
                { "val": "H", "text": "H 被背刺。" },
                { "val": "I", "text": "I 權謀。" },
                { "val": "J", "text": "J 偏執。" },
                { "val": "K", "text": "K 愧疚。" }
            ]
        },
        {
            "id": 8, "type": "multi", "text": "您更喜歡以下哪些情感體驗呢？（多選）", "options": [
                { "val": "A", "text": "A NPC 沉浸式戀愛，又戀又陪。" },
                { "val": "B", "text": "B 偏愛。" },
                { "val": "C", "text": "C 強制愛。" },
                { "val": "D", "text": "D 被強制愛。" },
                { "val": "E", "text": "E 隱忍。" },
                { "val": "F", "text": "F 純愛。" },
                { "val": "G", "text": "G 背刺。" },
                { "val": "H", "text": "H 復仇。" },
                { "val": "I", "text": "I 權謀。" },
                { "val": "J", "text": "J 偏執。" },
                { "val": "K", "text": "K 愧疚。" }
            ]
        }
    ],
    "scoring": {
        "M": [
            { "questionId": 1, "value": "A", "scores": { "1": 1 } },
            { "questionId": 1, "value": "B", "scores": { "2": 1 } },
            { "questionId": 1, "value": "C", "scores": { "3": 1 } },
            { "questionId": 2, "value": "A", "scores": { "2": 1 } },
            { "questionId": 2, "value": "B", "scores": { "3": 1 } },
            { "questionId": 2, "value": "C", "scores": { "1": 1 } },
            { "questionId": 3, "value": "C", "scores": { "1": -1 } },
            { "questionId": 3, "value": "D", "scores": { "1": -1 } },
            { "questionId": 3, "value": "E", "scores": { "1": -1 } },
            { "questionId": 3, "value": "B", "scores": { "2": -1 } },
            { "questionId": 3, "value": "A", "scores": { "3": -1 } },
            { "questionId": 3, "value": "F", "scores": { "3": -1 } },
            { "questionId": 3, "value": "G", "scores": { "3": -1 } },
            { "questionId": 3, "value": "H", "scores": { "3": -1 } },
            { "questionId": 5, "value": "B", "scores": { "1": 1 } },
            { "questionId": 5, "value": "C", "scores": { "1": 1, "2": 1, "3": 1 } },
            { "questionId": 6, "value": "B", "scores": { "1": 1 } },
            { "questionId": 6, "value": "C", "scores": { "1": 1, "2": 1, "3": 1 } },
            { "questionId": 8, "value": "A", "scores": { "1": 1 } },
            { "questionId": 8, "value": "B", "scores": { "1": 1, "2": 1 } },
            { "questionId": 8, "value": "C", "scores": { "3": 1 } },
            { "questionId": 8, "value": "D", "scores": { "1": 1 } },
            { "questionId": 8, "value": "E", "scores": { "2": 1 } },
            { "questionId": 8, "value": "F", "scores": { "2": 1 } },
            { "questionId": 8, "value": "G", "scores": { "3": 1 } },
            { "questionId": 8, "value": "H", "scores": { "2": 1, "3": 1 } },
            { "questionId": 8, "value": "I", "scores": { "3": 1 } },
            { "questionId": 8, "value": "J", "scores": { "3": 1 } },
            { "questionId": 8, "value": "K", "scores": { "1": 1 } }
        ],
        "F": [
            { "questionId": 1, "value": "A", "scores": { "4": 1 } },
            { "questionId": 1, "value": "B", "scores": { "5": 1 } },
            { "questionId": 1, "value": "C", "scores": { "6": 1 } },
            { "questionId": 1, "value": "D", "scores": { "7": 1 } },
            { "questionId": 2, "value": "A", "scores": { "5": 1 } },
            { "questionId": 2, "value": "B", "scores": { "6": 1 } },
            { "questionId": 2, "value": "C", "scores": { "4": 1 } },
            { "questionId": 2, "value": "D", "scores": { "7": 1 } },
            { "questionId": 4, "value": "C", "scores": { "4": -1 } },
            { "questionId": 4, "value": "F", "scores": { "4": -1 } },
            { "questionId": 4, "value": "A", "scores": { "5": -1, "6": -1 } },
            { "questionId": 4, "value": "B", "scores": { "5": -1 } },
            { "questionId": 4, "value": "E", "scores": { "5": -1 } },
            { "questionId": 4, "value": "G", "scores": { "6": -1 } },
            { "questionId": 4, "value": "H", "scores": { "6": -1 } },
            { "questionId": 4, "value": "I", "scores": { "6": -1, "7": -1 } },
            { "questionId": 4, "value": "J", "scores": { "6": -1 } },
            { "questionId": 4, "value": "D", "scores": { "7": -1 } },
            { "questionId": 5, "value": "B", "scores": { "4": 1, "7": 1 } },
            { "questionId": 5, "value": "C", "scores": { "4": 1, "5": 1, "6": 1, "7": 1 } },
            { "questionId": 6, "value": "A", "scores": { "5": 1 } },
            { "questionId": 6, "value": "B", "scores": { "4": 1 } },
            { "questionId": 6, "value": "C", "scores": { "5": 1, "6": 1, "7": 1 } },
            { "questionId": 7, "value": "A", "scores": { "4": 1, "7": 1 } },
            { "questionId": 7, "value": "B", "scores": { "4": 1, "5": 1, "7": 1 } },
            { "questionId": 7, "value": "C", "scores": { "7": 1 } },
            { "questionId": 7, "value": "D", "scores": { "4": 1 } },
            { "questionId": 7, "value": "E", "scores": { "7": 1 } },
            { "questionId": 7, "value": "F", "scores": { "4": 1, "5": 1, "7": 1 } },
            { "questionId": 7, "value": "G", "scores": { "6": 1 } },
            { "questionId": 7, "value": "H", "scores": { "5": 1 } },
            { "questionId": 7, "value": "I", "scores": { "6": 1 } },
            { "questionId": 7, "value": "J", "scores": { "6": 1 } },
            { "questionId": 7, "value": "K", "scores": { "4": 1 } }
        ]
    }
};

quizConfig = FALLBACK_QUIZ_CONFIG;

// 核心按鈕同步綁定（同時支援 onclick 與 addEventListener，重疊保護）
function bindCoreEvents() {
    try {
        const startBtn = document.getElementById("start-button");
        const briefingContinueBtn = document.getElementById("briefing-continue-button");
        const restartBtn = document.getElementById("restart-button");
        const copyBtn = document.getElementById("copy-button");
        const prevBtn = document.getElementById("prev-button");
        const nextBtn = document.getElementById("next-button");
        const audioBtn = document.getElementById("audio-toggle");

        if (startBtn) {
            startBtn.onclick = startQuiz;
        }
        if (briefingContinueBtn) {
            briefingContinueBtn.onclick = enterIntroFromBriefing;
        }
        if (restartBtn) {
            restartBtn.onclick = restartQuiz;
        }
        if (copyBtn) {
            copyBtn.onclick = copyResult;
        }
        if (prevBtn) {
            prevBtn.onclick = prevQuestion;
        }
        if (nextBtn) {
            nextBtn.onclick = nextQuestion;
        }
        if (audioBtn) {
            audioBtn.onclick = toggleAudio;
        }
    } catch (e) {
        console.warn("bindCoreEvents 綁定失敗:", e);
    }
}

bindCoreEvents();
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindCoreEvents);
}
window.addEventListener("load", bindCoreEvents);

init();

async function init() {
    try {
        const response = await fetch("quiz.json", { cache: "no-store" });
        if (response.ok) {
            const data = await response.json();
            if (data && data.questions) quizConfig = data;
        }
    } catch (error) {
        console.info("使用內建題目資料。", error);
    }

    // 依各版本頁面鎖定對應游泉性別（3m3f.html = F，2m4f.html = M）
    dmGender = resolveDmGender();

    // 跨裝置同步解析（記憶牆與信件）
    checkUrlSyncMemories();
    syncMemoriesFromCloud(false);
}

let toastTimer = null;
function showToast(message) {
    let toastEl = document.getElementById("toast-notice");
    if (!toastEl) {
        toastEl = document.createElement("div");
        toastEl.id = "toast-notice";
        toastEl.className = "toast-notice";
        document.body.appendChild(toastEl);
    }
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toastEl.classList.remove("show");
    }, 2800);
}

function startQuiz() {
    try { if (bgm) startBgm(); } catch (e) { }
    currentPath = [];
    currentStep = 0;
    gender = null;
    userAnswers = {};
    userMeta = { lineNickname: "", playDate: "" };
    historyStack = [];
    multiSelectState = [];
    isIntroActive = false;
    currentIntroStep = 0;
    showScreen("briefing");
}

function enterIntroFromBriefing() {
    isIntroActive = true;
    currentIntroStep = 0;
    showScreen("quiz");
    renderIntroQuestion();
}

window.startQuiz = startQuiz;
window.enterIntroFromBriefing = enterIntroFromBriefing;
window.showScreen = showScreen;
window.restartQuiz = restartQuiz;
window.nextQuestion = nextQuestion;
window.prevQuestion = prevQuestion;

function showScreen(name) {
    const homeEl = document.getElementById("home-screen");
    const briefingEl = document.getElementById("briefing-screen");
    const quizEl = document.getElementById("quiz-screen");
    const resultEl = document.getElementById("result-screen");
    const secretPanScreen = document.getElementById("secret-pan-screen");

    if (homeEl) {
        if (name === "home") homeEl.classList.remove("hidden");
        else homeEl.classList.add("hidden");
    }
    if (briefingEl) {
        if (name === "briefing") briefingEl.classList.remove("hidden");
        else briefingEl.classList.add("hidden");
    }
    if (quizEl) {
        if (name === "quiz") quizEl.classList.remove("hidden");
        else quizEl.classList.add("hidden");
    }
    if (resultEl) {
        if (name === "result") resultEl.classList.remove("hidden");
        else resultEl.classList.add("hidden");
    }
    if (secretPanScreen) {
        if (name === "secret-pan") {
            secretPanScreen.classList.remove("hidden");
            if (document.body && document.body.classList) {
                document.body.classList.add("secret-room-locked");
            }
        } else {
            secretPanScreen.classList.add("hidden");
            if (document.body && document.body.classList) {
                document.body.classList.remove("secret-room-locked");
            }
            if (typeof VintageVinylEngine !== "undefined" && VintageVinylEngine.stop) {
                VintageVinylEngine.stop();
            }
        }
    }
}

function startBgm() {
    if (!bgm) return;
    bgm.currentTime = 0;
    isBgmOn = true;
    updateAudioButton();
    bgm.play().catch(error => {
        isBgmOn = false;
        updateAudioButton();
        console.error(error);
    });
}

function toggleAudio() {
    if (!bgm) return;
    if (isBgmOn) {
        bgm.pause();
        isBgmOn = false;
        updateAudioButton();
        return;
    }
    isBgmOn = true;
    updateAudioButton();
    bgm.play().catch(error => {
        isBgmOn = false;
        updateAudioButton();
        console.error(error);
    });
}

function updateAudioButton() {
    if (!els.audio) return;
    els.audio.textContent = isBgmOn ? "關閉 BGM" : "開啟 BGM";
    els.audio.setAttribute("aria-pressed", isBgmOn ? "true" : "false");
}

function renderQuestion() {
    const question = currentPath[currentStep];
    const isMulti = question.type === "multi";
    if (isMulti) {
        multiSelectState = userAnswers[question.id] ? [...userAnswers[question.id]] : [];
    }
    const totalQuestions = question.id === 0
        ? Math.max(quizConfig.paths.M.length, quizConfig.paths.F.length)
        : currentPath.length;
    els.questionText.textContent = question.text;
    els.questionCount.classList.remove("hidden");
    els.questionCount.textContent = `第 ${currentStep + 1} 題 / 共 ${totalQuestions} 題`;
    els.progress.style.width = `${(currentStep / Math.max(1, totalQuestions - 1)) * 100}%`;
    els.prev.classList.toggle("hidden", currentStep === 0 && historyStack.length === 0);
    els.next.classList.toggle("hidden", !isMulti);
    els.next.textContent = "下一題";
    els.options.innerHTML = "";

    // 先過濾出要顯示的選項，再重新依序編號，不讓玩家看出缺口
    const visibleOptions = question.options.filter(option => {
        if (option.femaleOnly && gender === "M") return false;
        // 若 GM（游泉）性別與玩家相同，隱藏「畔」的唯一綁定選項：Q1-A / Q2-C
        if (gender === dmGender) {
            if ((question.id === 1 && option.val === "A") ||
                (question.id === 2 && option.val === "C")) return false;
        }
        return true;
    });

    visibleOptions.forEach((option, index) => {
        const newLabel = String.fromCharCode(65 + index); // A, B, C, D...
        // 取代選項文字開頭的字母（格式如 "A 內文" 或 "B 內文"）
        const displayText = option.text.replace(/^[A-Z]\s/, newLabel + " ");

        const button = document.createElement("button");
        button.type = "button";
        button.className = "option-button";
        button.textContent = displayText;
        button.dataset.value = option.val;
        if (isMulti && multiSelectState.includes(option.val)) {
            button.classList.add("selected");
        }
        button.addEventListener("click", () => {
            if (isMulti) {
                handleMultiChoice(button, option.val, question.id);
            } else {
                handleSingleChoice(question.id, option.val);
            }
        });
        els.options.appendChild(button);
    });
}

function renderIntroQuestion() {
    const question = introQuestions[currentIntroStep];
    const value = userMeta[question.id] || "";
    els.questionText.textContent = question.text;
    els.questionCount.textContent = "";
    els.questionCount.classList.add("hidden");
    els.progress.style.width = `${(currentIntroStep / introQuestions.length) * 100}%`;
    els.prev.classList.toggle("hidden", currentIntroStep === 0 && historyStack.length === 0);
    els.next.classList.remove("hidden");
    els.next.textContent = currentIntroStep === introQuestions.length - 1 ? "下一步" : "下一題";
    els.options.innerHTML = `
        <label class="input-card" for="intro-${question.id}">
            <span class="input-label">${question.label}</span>
            <input
                id="intro-${question.id}"
                class="text-input"
                type="text"
                value="${escapeHtml(value)}"
                placeholder="${question.placeholder}"
                autocomplete="off"
                ${question.id === "playDate" ? 'inputmode="numeric" maxlength="10"' : 'maxlength="40"'}
            >
            ${question.hint ? `<p class="input-hint">${question.hint}</p>` : ""}
            <p id="intro-error" class="input-error" aria-live="polite"></p>
        </label>
    `;
    const input = els.options.querySelector(".text-input");
    const error = els.options.querySelector("#intro-error");
    input.addEventListener("input", () => {
        if (question.id === "playDate") {
            input.value = formatDateInput(input.value);
        }
        userMeta[question.id] = input.value;
        error.textContent = "";
    });
    input.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            nextQuestion();
        }
    });
}

function saveState() {
    historyStack.push({
        currentStep,
        gender,
        userAnswers: JSON.parse(JSON.stringify(userAnswers)),
        userMeta: { ...userMeta },
        currentPath: currentPath.map(question => question.id),
        isIntroActive,
        currentIntroStep
    });
}

function handleSingleChoice(questionId, value) {
    saveState();
    userAnswers[questionId] = value;
    if (questionId === 0) {
        gender = value;
        currentPath = quizConfig.paths[gender].map(getQuestion);
    }
    advance();
}

function handleMultiChoice(button, value, questionId) {
    const mutexValue = quizConfig.mutuallyExclusive[String(questionId)];
    const isSelected = multiSelectState.includes(value);
    if (mutexValue) {
        if (value === mutexValue) {
            multiSelectState = isSelected ? [] : [mutexValue];
            els.options.querySelectorAll(".option-button").forEach(item => item.classList.remove("selected"));
            button.classList.toggle("selected", !isSelected);
            return;
        }
        if (multiSelectState.includes(mutexValue)) {
            multiSelectState = [];
            const mutexButton = els.options.querySelector(`[data-value="${mutexValue}"]`);
            if (mutexButton) mutexButton.classList.remove("selected");
        }
    }
    if (isSelected) {
        multiSelectState = multiSelectState.filter(item => item !== value);
        button.classList.remove("selected");
    } else {
        multiSelectState.push(value);
        button.classList.add("selected");
    }
}

function nextQuestion() {
    if (isIntroActive) {
        nextIntroQuestion();
        return;
    }
    const question = currentPath[currentStep];
    if (question.type === "multi") {
        if (multiSelectState.length === 0) {
            els.next.classList.add("shake");
            setTimeout(() => els.next.classList.remove("shake"), 400);
            return;
        }
        userAnswers[question.id] = [...multiSelectState];
    }
    saveState();
    advance();
}

function nextIntroQuestion() {
    const question = introQuestions[currentIntroStep];
    const input = els.options.querySelector(".text-input");
    const error = els.options.querySelector("#intro-error");
    let value = input ? input.value.trim() : "";

    if (question.id === "lineNickname") {
        if (value.includes("畔")) {
            userMeta.lineNickname = value;
            const urlParams = new URLSearchParams(window.location.search);
            const urlKey = urlParams.get("key") || urlParams.get("pan");
            if (urlKey) {
                openSecretPanScreen(urlKey);
            } else {
                const keyModal = document.getElementById("secret-key-modal");
                if (keyModal) keyModal.classList.remove("hidden");
            }
            return;
        }
    }

    if (question.id === "playDate") {
        value = formatDateInput(value);
        if (input) input.value = value;
    }
    if (!validateIntroValue(question.id, value)) {
        error.textContent = question.error;
        return;
    }
    userMeta[question.id] = value;
    saveState();
    if (currentIntroStep < introQuestions.length - 1) {
        currentIntroStep += 1;
        renderIntroQuestion();
        return;
    }
    isIntroActive = false;
    currentPath = [getQuestion(0)];
    currentStep = 0;
    renderQuestion();
}

function advance() {
    if (currentStep < currentPath.length - 1) {
        currentStep += 1;
        renderQuestion();
        return;
    }
    calculateAndShowResult();
}

function prevQuestion() {
    const previousState = historyStack.pop();
    if (!previousState) return;
    currentStep = previousState.currentStep;
    gender = previousState.gender;
    userAnswers = previousState.userAnswers;
    userMeta = previousState.userMeta || { lineNickname: "", playDate: "" };
    currentPath = previousState.currentPath.map(getQuestion);
    isIntroActive = Boolean(previousState.isIntroActive);
    currentIntroStep = previousState.currentIntroStep || 0;
    if (isIntroActive) {
        renderIntroQuestion();
        return;
    }
    renderQuestion();
}

// ── 修正後的判定邏輯 ────────────────────────────────────────────
// 使用「標準化百分比」（原始分 ÷ 滿分）來比較，確保公平判定。
// 允許負分（如：-14%）與超過 100%（如：114%）的真實數據表現。
function calculateAndShowResult() {
    const scores = Object.fromEntries(
        Object.keys(quizConfig.characters).map(id => [id, 0])
    );
    const answers = normalizeAnswers(userAnswers);
    const rules = quizConfig.scoring[gender];

    rules.forEach(rule => {
        const answer = answers[rule.questionId];
        const matched = Array.isArray(answer)
            ? answer.includes(rule.value)
            : answer === rule.value;
        if (!matched) return;
        Object.entries(rule.scores).forEach(([characterId, delta]) => {
            scores[characterId] += delta;
        });
    });

    let targetIds = [...quizConfig.targetCharacters[gender]];
    // 避開同性 DM 戀愛線 (BL / GL)：
    // 女 DM 模式下，女玩家避開 畔（女生版） (id: "4")
    // 男 DM 模式下，男玩家避開 畔（男生版） (id: "1")
    if (gender === "F" && dmGender === "F") {
        targetIds = targetIds.filter(id => id !== "4");
    } else if (gender === "M" && dmGender === "M") {
        targetIds = targetIds.filter(id => id !== "1");
    }

    const highestId = targetIds.reduce((bestId, characterId) => {
        const pctBest = scores[bestId] / quizConfig.maxScores[bestId];
        const pctCurr = scores[characterId] / quizConfig.maxScores[characterId];
        return pctCurr > pctBest ? characterId : bestId;
    }, targetIds[0]);

    renderResult(highestId, scores, targetIds);
}
// ───────────────────────────────────────────────────────────────

function validateIntroValue(id, value) {
    if (id === "lineNickname") return String(value || "").trim().length > 0;
    if (id === "playDate") {
        const formatted = formatDateInput(value);
        // 允許包含 0000/00/00 在內的任何 8 位數字日期排版格式
        return /^\d{4}\/\d{2}\/\d{2}$/.test(formatted);
    }
    return true;
}

function formatDateInput(value) {
    let str = String(value || "").trim();
    if (!str) return "";

    // 若含分隔符 /, -, .，例如 2026/7/8、2026-07-08、2026.7.8
    if (/[/\-.]/.test(str)) {
        const parts = str.split(/[/\-.]/).map(p => p.trim()).filter(Boolean);
        if (parts.length === 3) {
            let [y, m, d] = parts;
            if (y.length === 2) y = "20" + y;
            m = m.padStart(2, "0");
            d = d.padStart(2, "0");
            return `${y}/${m}/${d}`;
        }
    }

    // 若為純數字（如 20260708 或 202678）
    const digits = str.replace(/\D/g, "").slice(0, 8);
    if (digits.length <= 4) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 4)}/${digits.slice(4)}`;
    return `${digits.slice(0, 4)}/${digits.slice(4, 6)}/${digits.slice(6, 8)}`;
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function sanitizeUrl(url) {
    const str = String(url);
    if (/['"\\()]/.test(str)) return "";
    return str;
}

function renderResult(highestId, scores, targetIds) {
    const character = quizConfig.characters[highestId];
    const maxScore = quizConfig.maxScores[highestId];
    const matchPercent = Math.round((scores[highestId] / maxScore) * 100);

    const rankedIds = [...targetIds].sort((a, b) => {
        const pctA = scores[a] / quizConfig.maxScores[a];
        const pctB = scores[b] / quizConfig.maxScores[b];
        return pctB - pctA;
    });

    // 整理其他角色的分數資訊（僅供後台試算表紀錄，不顯示給玩家）
    const otherRanked = rankedIds.slice(1);
    const formatScore = (id) => {
        if (!id) return "";
        const charName = quizConfig.characters[id].name;
        const pct = Math.round((scores[id] / quizConfig.maxScores[id]) * 100);
        return `${charName} ${pct}%`;
    };

    const other1 = formatScore(otherRanked[0]);
    const other2 = formatScore(otherRanked[1]);
    const other3 = formatScore(otherRanked[2]);
    const otherScoresStr = [other1, other2, other3].filter(Boolean).join("、");

    const lineNickname = userMeta.lineNickname || "未填";
    const playDate = userMeta.playDate || "未填";
    if (els.copy) {
        delete els.copy.dataset.copyText;
    }

    // 取得選項完整中文內容的輔助函數
    function getAnswerText(questionId, val) {
        const question = getQuestion(questionId);
        if (!question || val === undefined || val === null) return "";
        if (Array.isArray(val)) {
            return val.map(v => {
                const opt = question.options.find(o => o.val === v);
                return opt ? opt.text : v;
            }).join(" ｜ ");
        } else {
            const opt = question.options.find(o => o.val === val);
            return opt ? opt.text : val;
        }
    }

    // 發送結果至 Google 試算表後台
    if (GOOGLE_SHEETS_WEB_APP_URL) {
        const payload = {
            nickname: lineNickname,
            playDate: playDate,
            gender: gender === "M" ? "男" : "女",
            q1: getAnswerText(1, userAnswers[1]),
            q2: getAnswerText(2, userAnswers[2]),
            q3_q4: gender === "M" ? getAnswerText(3, userAnswers[3]) : getAnswerText(4, userAnswers[4]),
            q5: getAnswerText(5, userAnswers[5]),
            q6: getAnswerText(6, userAnswers[6]),
            q7_q8: gender === "M" ? getAnswerText(8, userAnswers[8]) : getAnswerText(7, userAnswers[7]),
            character: character.name,
            matchPercent: matchPercent + "%",
            otherScores: otherScoresStr
        };

        fetch(GOOGLE_SHEETS_WEB_APP_URL, {
            method: "POST",

            headers: {
                "Content-Type": "text/plain;charset=utf-8"
            },
            body: JSON.stringify(payload)
        }).catch(err => console.error("後台傳送失敗:", err));
    }

    // 隱藏分角結果，僅顯示完成提示
    els.resultContent.innerHTML = `
        <section class="result-complete-card">
            <h2 class="result-complete-title">測驗已完成，請靜候分角結果。</h2>
        </section>
    `;

    currentResultData = null;

    showScreen("result");
}

async function copyResult() {
    if (!els.copy) return;
    const text = els.copy.dataset.copyText;
    if (!text) return;
    try {
        await navigator.clipboard.writeText(text);
        if (els.copyStatus) els.copyStatus.textContent = "結果已複製";
    } catch (error) {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        textarea.remove();
        if (els.copyStatus) els.copyStatus.textContent = "結果已複製";
    }
}

function restartQuiz() {
    if (bgm) {
        bgm.pause();
        bgm.currentTime = 0;
    }
    isBgmOn = false;
    updateAudioButton();
    if (els.copyStatus) els.copyStatus.textContent = "";
    showScreen("home");
}

function getQuestion(id) {
    return quizConfig.questions.find(question => question.id === id);
}

function normalizeAnswers(answers) {
    return Object.fromEntries(
        Object.entries(answers).map(([key, value]) => [Number(key), value])
    );
}

// ── 羽毛與白色光子點擊特效 ─────────────────────────
function createFeatherPhotonEffect(e) {
    try {
        let x, y;
        if (e.touches && e.touches[0]) {
            x = e.touches[0].clientX;
            y = e.touches[0].clientY;
        } else if (e.changedTouches && e.changedTouches[0]) {
            x = e.changedTouches[0].clientX;
            y = e.changedTouches[0].clientY;
        } else {
            x = e.clientX;
            y = e.clientY;
        }
        if (x === undefined || y === undefined || x === null || y === null) return;
        if (isNaN(x) || isNaN(y)) return;

        const ring = document.createElement("div");
        ring.className = "photon-ring";
        ring.style.left = x + "px";
        ring.style.top = y + "px";
        document.body.appendChild(ring);
        setTimeout(() => ring.remove(), 600);

        const photonCount = 12;
        for (let i = 0; i < photonCount; i++) {
            const photon = document.createElement("div");
            photon.className = "falling-photon";

            const pxOffset = (Math.random() - 0.5) * 40;
            const pyOffset = (Math.random() - 0.5) * 20;
            const psize = (1.5 + Math.random() * 2.2) + "px";

            photon.style.left = (x + pxOffset) + "px";
            photon.style.top = (y + pyOffset) + "px";
            photon.style.setProperty("--p-size", psize);

            document.body.appendChild(photon);
            setTimeout(() => photon.remove(), 2300);
        }

        const SVG_FEATHERS = [
            `<svg viewBox="0 0 100 100" fill="none"><path d="M15 85 Q 40 55 85 15" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/><path d="M85 15 C 70 20 50 30 38 48 C 30 60 25 72 20 80 C 26 77 34 68 44 57 C 56 43 72 28 85 15 Z" fill="#ffffff" opacity="0.95"/><path d="M85 15 C 75 12 58 18 42 32 C 28 45 20 58 15 72 C 20 68 30 62 43 50 C 58 36 74 22 85 15 Z" fill="#ffffff" opacity="0.95"/><path d="M72 24 L 62 20 M 60 34 L 50 28 M 48 45 L 38 38 M 36 56 L 28 48" stroke="rgba(255,255,255,0.75)" stroke-width="1.5"/></svg>`,
            `<svg viewBox="0 0 100 100" fill="none"><path d="M50 90 L 50 10" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/><path d="M50 10 Q 25 30 25 60 Q 35 75 50 90 Q 65 75 75 60 Q 75 30 50 10 Z" fill="#ffffff" opacity="0.92"/><path d="M40 30 L 50 25 M 60 30 L 50 25 M 35 45 L 50 40 M 65 45 L 50 40" stroke="rgba(255,255,255,0.75)" stroke-width="1.5"/></svg>`,
            `<svg viewBox="0 0 100 100" fill="none"><path d="M10 50 Q 50 10 90 40" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/><path d="M90 40 Q 50 20 10 50 Q 40 60 90 40 Z" fill="#ffffff" opacity="0.95"/><path d="M75 28 L 65 33 M 55 24 L 45 31 M 35 25 L 25 35" stroke="rgba(255,255,255,0.75)" stroke-width="1.5"/></svg>`,
            `<svg viewBox="0 0 100 100" fill="none"><path d="M50 85 Q 50 40 20 15 M 50 85 Q 50 40 80 15" stroke="#ffffff" stroke-width="3.5"/><path d="M50 85 C 30 60 10 40 20 15 C 35 30 45 60 50 85 Z" fill="#ffffff" opacity="0.9"/><path d="M50 85 C 70 60 90 40 80 15 C 65 30 55 60 50 85 Z" fill="#ffffff" opacity="0.9"/></svg>`,
            `<svg viewBox="0 0 100 100" fill="none"><path d="M30 85 Q 60 50 85 20" stroke="#ffffff" stroke-width="3.5"/><path d="M85 20 Q 40 30 20 60 Q 30 75 85 20 Z" fill="#ffffff" opacity="0.95"/></svg>`,
            `<svg viewBox="0 0 100 100" fill="none"><path d="M20 80 Q 50 50 80 20" stroke="#ffffff" stroke-width="3"/><path d="M80 20 C 65 25 45 35 30 55 C 22 65 18 75 15 80 C 22 75 30 65 42 52 C 55 38 70 25 80 20 Z" fill="#ffffff" opacity="0.95"/></svg>`
        ];

        const featherCount = 3;
        for (let f = 0; f < featherCount; f++) {
            const feather = document.createElement("div");
            feather.className = "floating-feather";
            feather.innerHTML = SVG_FEATHERS[Math.floor(Math.random() * SVG_FEATHERS.length)];

            const fxOffset = (Math.random() - 0.5) * 36;
            const fyOffset = (Math.random() - 0.5) * 16;
            const rotVal = (f % 2 === 0 ? 1 : -1) * (20 + Math.random() * 20) + "deg";

            feather.style.left = (x + fxOffset) + "px";
            feather.style.top = (y + fyOffset) + "px";
            feather.style.setProperty("--rot", rotVal);
            document.body.appendChild(feather);

            setTimeout(() => feather.remove(), 2300);
        }
    } catch (_) { }
}

window.addEventListener("pointerdown", createFeatherPhotonEffect);


// ── 隱藏彩蛋：游泉與畔 宿命記憶牆與管理後台 ──────────────────
const MEMORY_STORAGE_KEY = "youquan_pan_memories";

const DEFAULT_PAN_MEMORIES = [
    {
        img: "assets/畔（男）.jpg",
        text: "「向生而死，為你而活。\n無論身處何種輪迴，我都將在此等你。」"
    },
    {
        img: "assets/畔（女）.jpg",
        text: "「微光散盡之處，便是我們的重逢之地。\n別害怕，牽緊我的手。」"
    },
    {
        img: "assets/劇本封面.JPG",
        text: "「如果罪孽是宿命，\n那麼陪伴你是我唯一不悔的誓言。」"
    }
];

function compressImage(dataUrl, maxSide = 600, quality = 0.7) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            let width = img.width;
            let height = img.height;

            if (width > maxSide || height > maxSide) {
                if (width > height) {
                    height = Math.round((height * maxSide) / width);
                    width = maxSide;
                } else {
                    width = Math.round((width * maxSide) / height);
                    height = maxSide;
                }
            }

            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, width, height);

            resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
    });
}

function getMemoriesData() {
    try {
        const data = localStorage.getItem(MEMORY_STORAGE_KEY);
        return data ? JSON.parse(data) : {};
    } catch (e) {
        return {};
    }
}

// 雲端同步終點：使用現有的 Google Apps Script（穩定、免費、永不消失）
// 同一個 GAS URL 完成测驗結果記錄 + 照片記憶牆同步雙功能
const CLOUD_SYNC_ENDPOINT = GOOGLE_SHEETS_WEB_APP_URL;

const DELETED_KEYS_STORAGE_KEY = "youquan_deleted_room_keys";

function getDeletedKeys() {
    try {
        const raw = localStorage.getItem(DELETED_KEYS_STORAGE_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch (e) {
        return [];
    }
}

function addDeletedKey(key) {
    if (!key) return;
    const list = getDeletedKeys();
    if (!list.includes(key)) {
        list.push(key);
        try {
            localStorage.setItem(DELETED_KEYS_STORAGE_KEY, JSON.stringify(list));
        } catch (e) { }
    }
}

function removeDeletedKey(key) {
    if (!key) return;
    let list = getDeletedKeys();
    list = list.filter(k => k !== key);
    try {
        localStorage.setItem(DELETED_KEYS_STORAGE_KEY, JSON.stringify(list));
    } catch (e) { }
}

window.recoverDeletedRoom = function (key) {
    if (!confirm(`確定要復原「${key}」嗎？這將會把雲端上該房間的照片全部拉回來。`)) return;
    removeDeletedKey(key);
    // 強制從雲端拉取最新資料，因為移除了黑名單，所以會自動合併進來
    syncMemoriesFromCloud(true);
}

const ROOM_LAYOUT_LABELS = {
    grid: "整齊雙欄相簿",
    single: "單欄故事牆",
    scatter: "錯落拍立得牆",
    free: "自由拖曳模式"
};

const DEFAULT_HOLIDAY_SCHEDULES = [
    {
        id: "holiday_christmas",
        title: "聖誕節",
        sendDate: "2026-12-25",
        sendTime: "00:00",
        repeatYearly: true,
        enabled: false,
        targetMode: "selected",
        targetRooms: [],
        textMale: "親愛的{name}：\n\n今晚的雪意與燈火都落得很輕，窗外的寒氣彷彿也被攔在了玻璃之外。\n\n不知道我的妻子此刻是否正安靜地窩在溫暖的燈下。這樣的夜裡，街上人人都在許願，而游泉沒有那麼多貪心，只希望遠方的你添好衣裳、一切安好。至於我心裡藏著的那點想念嘛——寫在紙上總覺得少了幾分溫度，便先替你留著，等下次見面，親愛的自己湊近來聽吧。\n\n聖誕快樂，{name}。今夜夢裡，記得為游泉留一角溫暖的位置。\n\n始終念著你的 游泉",
        textFemale: "親愛的{name}：\n\n今晚的燈火柔得像融化在冬夜裡的微光，風很安靜，靜得游泉忽然很想寫幾句話給遠方的我的愛人。\n\n節日總讓人無端想起許多溫柔的片刻。我沒有那麼喧鬧的願望，只盼我的寶寶此刻平安順遂、沒有受凍。你若好好照顧自己，便已是對這隻小貓最好的安撫了。至於我究竟有多想見你——先不說破，免得親愛的又要仗著被偏愛而得意了。\n\n聖誕快樂，{name}。願今夜的星光溫柔地落在你眉間，夢裡見。\n\n靜靜等著你的 游泉"
    },
    {
        id: "holiday_newyear",
        title: "跨年元旦",
        sendDate: "2027-01-01",
        sendTime: "00:00",
        repeatYearly: true,
        enabled: false,
        targetMode: "selected",
        targetRooms: [],
        textMale: "親愛的{name}：\n\n鐘聲越過長夜的時候，舊的一年就這樣安靜地翻頁了。\n\n不知我的妻子此刻是望著煙火，還是正準備安睡。無論你在哪裡，新年的第一個念頭，游泉還是毫無懸念地留給了你。歲月更迭原是再平常不過的事，只因心裡裝著你，往後的日子才忽然生出些令人期盼的光澤。往後的四季也請繼續牽住我吧，親愛的，我可沒打算放手。\n\n新年快樂，{name}。願這一年風雨皆柔，我們始終在彼此抬眼就能望見的地方。\n\n永遠偏愛妻子的 游泉",
        textFemale: "親愛的{name}：\n\n新年的鐘聲落下時，風裡好像還留著一點跨年的微光。\n\n才不是刻意等著零點來寫信呢，只是剛好醒著，順便想起我的愛人。說起來，你把游泉養得這樣容易心軟，新的一年，寶寶大概得繼續耐心地哄著這隻小貓了。願往後的每一個清晨與黃昏，我們都有足夠的餘裕，慢慢走向彼此。\n\n新年快樂，{name}。紙短情長，願歲歲年年，我的歸處始終是你。\n\n只屬於我的愛人的 游泉"
    },
    {
        id: "holiday_valentine",
        title: "情人節",
        sendDate: "2027-02-14",
        sendTime: "00:00",
        repeatYearly: true,
        enabled: false,
        targetMode: "selected",
        targetRooms: [],
        textMale: "親愛的{name}：\n\n今日的風很輕，連路邊的花店都像是提前染上了幾分柔和的暖意。\n\n親愛的拆開這封信時，有沒有無端覺得心口一軟？我本來想著，越是大家都說情話的日子，游泉越要顯得從容些。可提筆的時候，腦海裡浮現的卻全是你笑起來時眼底的光。好吧，這次便破例向我的妻子承認一點點——在所有溫柔的風景裡，我始終只偏向你。\n\n情人節快樂，{name}。至於剩下的悄悄話，等下次重逢時再說給你聽。\n\n你的 游泉",
        textFemale: "親愛的{name}：\n\n窗外的花香清清淺淺地飄進屋裡，這樣安靜的日子，總忍不住提筆寫給遠處的親愛的。\n\n寶寶今日有沒有在某個微小的縫隙裡，想起過游泉的名字？若是沒有的話，那你現在得開始想了。我才不直白地說今天有多想念你，只是希望我的愛人記得，這裡一直有一隻貓在等你回來順毛。你若肯早點出現，我便把所有小脾氣都悄悄收好。\n\n情人節快樂，{name}。願今夜的月色替我道一聲溫柔的晚安。\n\n等著被寶寶輕輕牽起的 游泉"
    },
    {
        id: "holiday_white_day",
        title: "白色情人節",
        sendDate: "2027-03-14",
        sendTime: "00:00",
        repeatYearly: true,
        enabled: false,
        targetMode: "selected",
        targetRooms: [],
        textMale: "親愛的{name}：\n\n春風漸暖，窗台邊的光影比前些日子清透了許多。\n\n今日像是適合回禮的日子，游泉想了很久，卻覺得世間沒有什麼禮物比得上我對你的惦記。我的妻子總是用最輕柔的方式把我的心揉軟，所以這份偏向與長久的等待，就當作我寄給你的回禮吧。天色仍早，別太累了，記得留一點時間給自己，也留一點給我。\n\n白色情人節快樂，{name}。下次見面時，記得先伸手牽住我。\n\n等你歸來的 游泉",
        textFemale: "親愛的{name}：\n\n三月的風很柔和，帶著一點剛剛甦醒的花氣，吹得人有些懶洋洋的。\n\n寶寶以前給過的那些溫柔，我其實都仔細收著，一件也沒有忘記。所以今天想寫這封信，算是悄悄回禮給我的愛人——不過呢，信紙能裝下的心意到底有限，親愛的若覺得還不夠，下次見面時自己來向游泉討吧。\n\n白色情人節快樂，{name}。無論走得多遠，別忘了這裡一直亮著一盞只為你留的燈。\n\n始終念著你的 游泉"
    }
];

function isRoomTargetedBySchedule(schedule, roomKey) {
    if (!schedule) return false;
    if (schedule.targetMode === "all") return true;
    const targets = Array.isArray(schedule.targetRooms) ? schedule.targetRooms : [];
    const normalizedRoom = String(roomKey || "").trim().toLowerCase();
    if (!normalizedRoom) return false;
    return targets.some(t => String(t || "").trim().toLowerCase() === normalizedRoom);
}

function isLetterScheduledPending(letter, nowMs = Date.now()) {
    return Boolean(letter && letter.type === "letter" && Number(letter.scheduledAt || 0) > nowMs);
}

function isLetterVisibleToPlayer(letter, nowMs = Date.now()) {
    return Boolean(letter && letter.type === "letter" && !isLetterScheduledPending(letter, nowMs));
}

function formatTaipeiDateTimeParts(ts) {
    const num = Number(ts || 0);
    if (!num || Number.isNaN(num)) return { date: "", time: "00:00", label: "" };
    const shifted = new Date(num + 8 * 3600 * 1000);
    const yyyy = shifted.getUTCFullYear();
    const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(shifted.getUTCDate()).padStart(2, "0");
    const hh = String(shifted.getUTCHours()).padStart(2, "0");
    const mi = String(shifted.getUTCMinutes()).padStart(2, "0");
    const date = `${yyyy}-${mm}-${dd}`;
    const time = `${hh}:${mi}`;
    return { date, time, label: `${date} ${time}` };
}

const BOUQUET_CATALOG = [
    {
        id: "white_rose",
        name: "白玫瑰",
        img: "assets/flowers/white_rose.jpg",
        petalColors: ["#fffdf8", "#f4ece0", "#e9dfd0"],
        meaning: "安靜而純粹的偏愛"
    },
    {
        id: "red_rose",
        name: "深紅玫瑰",
        img: "assets/flowers/red_rose.jpg",
        petalColors: ["#9e1f32", "#7b1726", "#c43e52"],
        meaning: "克制不住的偏心與溫柔"
    },
    {
        id: "peony",
        name: "粉白芍藥",
        img: "assets/flowers/peony.jpg",
        petalColors: ["#f7d6d8", "#fff5f4", "#e8b4bc"],
        meaning: "害羞卻藏不住的心動"
    },
    {
        id: "lisianthus",
        name: "淡紫白洋桔梗",
        img: "assets/flowers/lisianthus.jpg",
        petalColors: ["#d9cbe8", "#f7f4fb", "#bda9d4"],
        meaning: "優雅不變的長久守候"
    },
    {
        id: "gypsophila",
        name: "星光滿天星",
        img: "assets/flowers/gypsophila.jpg",
        petalColors: ["#fffdf9", "#f5efd9", "#e9e3d5"],
        meaning: "甘願退在身後的滿眼星光"
    },
    {
        id: "dried_bouquet",
        name: "復古乾燥玫瑰",
        img: "assets/flowers/dried_bouquet.jpg",
        petalColors: ["#c89b9d", "#a9b5aa", "#dec3be"],
        meaning: "歲月流轉也不會褪色的記憶"
    }
];

const DEFAULT_BELL_WHISPERS_MALE = [
    "聽見了。我的妻子怎麼忽然搖了鈴鐺，是想見我了嗎？^^",
    "嗯，我在呢。這一下輕輕的，倒像是敲在了我心尖上。",
    "還以為你忙得把我忘了呢……算了，這一聲就當你在哄我吧。",
    "若是偶爾覺得世界太喧囂，隨時都可以回來敲一敲它。",
    "剛才正準備寫信給你，你就先搖了鈴鐺——這算不算心有靈犀？"
].join("\n");

const DEFAULT_BELL_WHISPERS_FEMALE = [
    "聽見鈴聲了。寶寶這麼忽然的找我，是終於想起我了嗎？",
    "我都偷偷記著數呢。親愛的下次回來時，記得好好摸摸我的頭。",
    "這聲鈴響像夜裡的微風，輕輕一下，就讓房間沒那麼冷清了。",
    "若是想我了，就多搖兩下也沒關係，我都聽得見呢。^^",
    "別只是路過看看，留一會兒再走好不好？"
].join("\n");

function parseCustomWhisperLines(rawText, playerName = "畔") {
    const safeName = String(playerName || "畔").trim() || "畔";
    return String(rawText || "")
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean)
        .map(line => line.replace(/\{name\}|\{\{name\}\}/g, safeName));
}

const WISH_STAR_COLORS = [
    { id: "gold", label: "暖金", bg: "#f4d38a", glow: "rgba(244, 211, 138, 0.72)" },
    { id: "rose", label: "淡粉", bg: "#f3c1c8", glow: "rgba(243, 193, 200, 0.72)" },
    { id: "cream", label: "奶油白", bg: "#fbf3df", glow: "rgba(251, 243, 223, 0.72)" },
    { id: "lavender", label: "薰衣草", bg: "#d9c7f0", glow: "rgba(217, 199, 240, 0.72)" },
    { id: "sky", label: "晴空藍", bg: "#bfdcf4", glow: "rgba(191, 220, 244, 0.72)" }
];

const ROOM_HOTSPOTS = [
    { id: "photowall", label: "我們的回憶", icon: "🖼️", left: 28, top: 24 },
    { id: "vinyl", label: "唱片機", icon: "🎵", left: 72, top: 24 },
    { id: "bouquet", label: "游泉留下的花束", icon: "💐", left: 28, top: 50 },
    { id: "letter", label: "來自游泉的信", icon: "✉️", left: 72, top: 50 },
    { id: "bell", label: "想我的話搖一下這個鈴鐺吧。", icon: "🔔", left: 28, top: 76 },
    { id: "wishjar", label: "許願星星罐", icon: "✨", left: 72, top: 76 }
];

function getBouquetById(id) {
    return BOUQUET_CATALOG.find(b => b.id === id) || BOUQUET_CATALOG[0];
}

function getRoomConfig(roomCards) {
    const cfg = (roomCards || []).find(item => item && item.type === "room_config") || {};
    const layout = (cfg.layout && ROOM_LAYOUT_LABELS[cfg.layout]) ? cfg.layout : "grid";
    const playerName = typeof cfg.playerName === "string" && cfg.playerName.trim() ? cfg.playerName.trim() : "畔";
    const youquanGender = cfg.youquanGender === "M" ? "M" : "F";
    const autoHolidayMail = cfg.autoHolidayMail !== false;
    const playerEmail = typeof cfg.playerEmail === "string" ? cfg.playerEmail.trim() : "";
    const createdAt = Number(cfg.createdAt || 0);
    const skippedHolidayKeys = Array.isArray(cfg.skippedHolidayKeys)
        ? Array.from(new Set(cfg.skippedHolidayKeys.filter(Boolean).map(String)))
        : [];
    const bellEnabled = cfg.bellEnabled !== false;
    const bellResetAt = Number(cfg.bellResetAt || 0);
    const lastBellAt = Number(cfg.lastBellAt || 0);
    const bellCount = (bellResetAt > 0 && lastBellAt < bellResetAt) ? 0 : Math.max(0, Number(cfg.bellCount || 0));
    const bellWhispersEdited = Boolean(cfg.bellWhispersEdited);
    const bellWhispers = bellWhispersEdited
        ? (typeof cfg.bellWhispers === "string" ? cfg.bellWhispers : "")
        : (youquanGender === "M" ? DEFAULT_BELL_WHISPERS_MALE : DEFAULT_BELL_WHISPERS_FEMALE);
    const bouquetType = BOUQUET_CATALOG.some(b => b.id === cfg.bouquetType) ? cfg.bouquetType : "";
    const bouquetNote = typeof cfg.bouquetNote === "string" ? cfg.bouquetNote : "";
    const bouquetWhispers = typeof cfg.bouquetWhispers === "string" ? cfg.bouquetWhispers : "";
    const voiceTracks = Array.isArray(cfg.voiceTracks)
        ? cfg.voiceTracks.filter(t => t && t.fileId).map(t => ({ ...t }))
        : [];
    const wishJarEnabled = cfg.wishJarEnabled !== false;
    const wishStars = Array.isArray(cfg.wishStars)
        ? cfg.wishStars.filter(s => s && s.text).map(s => ({ ...s }))
        : [];
    return {
        layout,
        playerName,
        youquanGender,
        autoHolidayMail,
        playerEmail,
        createdAt,
        skippedHolidayKeys,
        bellEnabled,
        bellCount,
        lastBellAt,
        bellResetAt,
        bellWhispers,
        bellWhispersEdited,
        bouquetType,
        bouquetNote,
        bouquetWhispers,
        voiceTracks,
        wishJarEnabled,
        wishStars
    };
}

function ensureRoomConfig(roomCards) {
    let cfg = roomCards.find(item => item && item.type === "room_config");
    if (!cfg) {
        cfg = {
            type: "room_config",
            layout: "grid",
            playerName: "畔",
            youquanGender: "F",
            autoHolidayMail: true,
            playerEmail: "",
            createdAt: 0,
            skippedHolidayKeys: [],
            bellEnabled: true,
            bellCount: 0,
            lastBellAt: 0,
            bellResetAt: 0,
            bellWhispers: "",
            bellWhispersEdited: false,
            bouquetType: "",
            bouquetNote: "",
            bouquetWhispers: "",
            voiceTracks: [],
            wishJarEnabled: true,
            wishStars: []
        };
        roomCards.push(cfg);
    }
    if (!Array.isArray(cfg.skippedHolidayKeys)) cfg.skippedHolidayKeys = [];
    if (!Array.isArray(cfg.voiceTracks)) cfg.voiceTracks = [];
    if (typeof cfg.wishJarEnabled !== "boolean") cfg.wishJarEnabled = cfg.wishJarEnabled !== false;
    if (!Array.isArray(cfg.wishStars)) cfg.wishStars = [];
    if (cfg.bouquetType !== "" && !BOUQUET_CATALOG.some(b => b.id === cfg.bouquetType)) cfg.bouquetType = "";
    if (typeof cfg.bellEnabled !== "boolean") cfg.bellEnabled = cfg.bellEnabled !== false;
    if (typeof cfg.bellCount !== "number") cfg.bellCount = Number(cfg.bellCount || 0);
    if (typeof cfg.lastBellAt !== "number") cfg.lastBellAt = Number(cfg.lastBellAt || 0);
    if (typeof cfg.bellResetAt !== "number") cfg.bellResetAt = Number(cfg.bellResetAt || 0);
    if (typeof cfg.bellWhispers !== "string") cfg.bellWhispers = "";
    if (typeof cfg.bellWhispersEdited !== "boolean") cfg.bellWhispersEdited = false;
    if (typeof cfg.bouquetWhispers !== "string") cfg.bouquetWhispers = "";
    return cfg;
}

function getVisibleRoomHotspotIds(allData, roomKey, includeScheduled = false) {
    const cards = (allData && Array.isArray(allData[roomKey])) ? allData[roomKey] : [];
    const cfg = getRoomConfig(cards);
    const photoCount = cards.filter(item => !isDefaultSampleCard(item) && item.type !== "letter" && item.type !== "room_config" && item.img).length;
    const letters = getRoomLetters(allData, roomKey, includeScheduled);
    const bellLines = parseCustomWhisperLines(cfg.bellWhispers, cfg.playerName);
    const visible = [];
    if (photoCount > 0) visible.push("photowall");
    if (cfg.voiceTracks.length > 0) visible.push("vinyl");
    if (cfg.bouquetType) visible.push("bouquet");
    if (letters.length > 0) visible.push("letter");
    if (cfg.bellEnabled && bellLines.length > 0) visible.push("bell");
    if (cfg.wishJarEnabled) visible.push("wishjar");
    return visible;
}

function getBalancedHotspotCoords(count) {
    if (count === 1) return [{ left: 50, top: 48 }];
    if (count === 2) return [{ left: 50, top: 36 }, { left: 50, top: 62 }];
    if (count === 3) return [{ left: 50, top: 30 }, { left: 28, top: 62 }, { left: 72, top: 62 }];
    if (count === 4) return [{ left: 28, top: 36 }, { left: 72, top: 36 }, { left: 28, top: 64 }, { left: 72, top: 64 }];
    if (count === 5) {
        return [
            { left: 50, top: 23 },
            { left: 26, top: 48 },
            { left: 74, top: 48 },
            { left: 28, top: 73 },
            { left: 72, top: 73 }
        ];
    }
    return [
        { left: 28, top: 24 },
        { left: 72, top: 24 },
        { left: 28, top: 50 },
        { left: 72, top: 50 },
        { left: 28, top: 76 },
        { left: 72, top: 76 }
    ];
}

function cloneJson(val) {
    return JSON.parse(JSON.stringify(val));
}

function getHolidaySchedules(allData) {
    const list = allData && Array.isArray(allData[SYSTEM_CONFIG_KEY]) ? allData[SYSTEM_CONFIG_KEY] : [];
    const sysCfg = list.find(i => i && i.type === "system_config");
    if (sysCfg && Array.isArray(sysCfg.scheduledLetters)) {
        return cloneJson(sysCfg.scheduledLetters);
    }
    return cloneJson(DEFAULT_HOLIDAY_SCHEDULES);
}

function setHolidaySchedules(allData, schedules) {
    if (!allData) return;
    const list = Array.isArray(allData[SYSTEM_CONFIG_KEY]) ? allData[SYSTEM_CONFIG_KEY] : [];
    const existing = list.find(i => i && i.type === "system_config") || { type: "system_config" };
    const updated = {
        ...existing,
        type: "system_config",
        scheduledLetters: cloneJson(schedules || []),
        updatedAt: Date.now()
    };
    allData[SYSTEM_CONFIG_KEY] = [updated];
}

function parseTaipeiDateTimeMs(dateStr, timeStr = "00:00") {
    const d = String(dateStr || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
    const tRaw = String(timeStr || "00:00").trim();
    const tMatch = tRaw.match(/^(\d{1,2}):(\d{2})$/);
    if (!tMatch) return null;
    const hh = String(Math.max(0, Math.min(23, parseInt(tMatch[1], 10)))).padStart(2, "0");
    const mm = String(Math.max(0, Math.min(59, parseInt(tMatch[2], 10)))).padStart(2, "0");
    const ts = Date.parse(`${d}T${hh}:${mm}:00+08:00`);
    return Number.isNaN(ts) ? null : ts;
}

function getTaipeiDateParts(nowMs = Date.now()) {
    const shifted = new Date(nowMs + 8 * 3600 * 1000);
    return {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth() + 1,
        day: shifted.getUTCDate()
    };
}

function getDueOccurrencesForSchedule(schedule, nowMs = Date.now()) {
    if (!schedule || !schedule.enabled) return [];
    const startTs = parseTaipeiDateTimeMs(schedule.sendDate, schedule.sendTime || "00:00");
    if (startTs === null || nowMs < startTs) return [];

    if (!schedule.repeatYearly) {
        return [{
            occurrenceDate: schedule.sendDate,
            occurrenceTs: startTs,
            holidayKey: `${schedule.id}_${schedule.sendDate}`
        }];
    }

    const mmdd = String(schedule.sendDate).slice(5);
    const { year: curYear } = getTaipeiDateParts(nowMs);
    const maxLookbackMs = 60 * 86400000;
    const occurrences = [];

    [curYear - 1, curYear].forEach(yr => {
        const occDate = `${yr}-${mmdd}`;
        const occTs = parseTaipeiDateTimeMs(occDate, schedule.sendTime || "00:00");
        if (occTs !== null && occTs >= startTs && occTs <= nowMs && (nowMs - occTs) <= maxLookbackMs) {
            occurrences.push({
                occurrenceDate: occDate,
                occurrenceTs: occTs,
                holidayKey: `${schedule.id}_${occDate}`
            });
        }
    });

    return occurrences;
}

function getNextOccurrenceInfo(schedule, nowMs = Date.now()) {
    if (!schedule || !schedule.enabled) return null;
    const startTs = parseTaipeiDateTimeMs(schedule.sendDate, schedule.sendTime || "00:00");
    if (startTs === null) return null;
    if (!schedule.repeatYearly) {
        return startTs >= nowMs ? { date: schedule.sendDate, ts: startTs } : null;
    }
    const mmdd = String(schedule.sendDate).slice(5);
    const { year: curYear } = getTaipeiDateParts(nowMs);
    for (const yr of [curYear, curYear + 1, curYear + 2]) {
        const occDate = `${yr}-${mmdd}`;
        const occTs = parseTaipeiDateTimeMs(occDate, schedule.sendTime || "00:00");
        if (occTs !== null && occTs >= startTs && occTs >= nowMs) {
            return { date: occDate, ts: occTs };
        }
    }
    return null;
}

function renderHolidayLetterText(schedule, roomCfg) {
    const raw = roomCfg.youquanGender === "M"
        ? (schedule.textMale || schedule.textFemale || "")
        : (schedule.textFemale || schedule.textMale || "");
    const safeName = (roomCfg.playerName || "畔").trim() || "畔";
    return String(raw).replace(/\{name\}|\{\{name\}\}/g, safeName);
}

function deliverDueHolidayLetters(allData, targetRoomKeys = null, nowMs = Date.now()) {
    if (!allData || typeof allData !== "object") {
        return { deliveredCount: 0, deliveredRooms: [] };
    }
    const schedules = getHolidaySchedules(allData);
    const keys = Array.isArray(targetRoomKeys)
        ? targetRoomKeys
        : Object.keys(allData).filter(k => k !== SYSTEM_CONFIG_KEY);

    let deliveredCount = 0;
    const deliveredRoomsSet = new Set();

    keys.forEach(roomKey => {
        if (!roomKey || roomKey === SYSTEM_CONFIG_KEY) return;
        const cards = allData[roomKey];
        if (!Array.isArray(cards) || cards.length === 0) return;

        const roomCfg = getRoomConfig(cards);
        if (!roomCfg.autoHolidayMail) return;

        const existingKeys = new Set(
            cards
                .filter(item => item && item.type === "letter" && item.holidayKey)
                .map(item => String(item.holidayKey))
        );
        const skippedKeys = new Set(roomCfg.skippedHolidayKeys || []);

        schedules.forEach(schedule => {
            if (!isRoomTargetedBySchedule(schedule, roomKey)) return;
            const dueList = getDueOccurrencesForSchedule(schedule, nowMs);
            dueList.forEach(occ => {
                if (roomCfg.createdAt > 0 && roomCfg.createdAt > occ.occurrenceTs) return;
                if (skippedKeys.has(occ.holidayKey)) return;
                if (existingKeys.has(occ.holidayKey)) return;

                const letterText = renderHolidayLetterText(schedule, roomCfg).trim();
                if (!letterText) return;

                const newLetter = {
                    type: "letter",
                    id: `letter_${occ.holidayKey}_${roomKey}`,
                    holidayKey: occ.holidayKey,
                    title: schedule.title || "節日來信",
                    text: letterText,
                    reply: "",
                    opened: false,
                    autoSent: true,
                    sentAt: nowMs
                };
                insertItemBeforeRoomConfig(cards, newLetter);
                existingKeys.add(occ.holidayKey);
                deliveredCount += 1;
                deliveredRoomsSet.add(roomKey);
            });
        });
    });

    return {
        deliveredCount,
        deliveredRooms: Array.from(deliveredRoomsSet)
    };
}

function getRoomLayout(roomCards) {
    const cfg = (roomCards || []).find(item => item && item.type === "room_config");
    if (cfg && cfg.layout && ROOM_LAYOUT_LABELS[cfg.layout]) {
        return cfg.layout;
    }
    return "grid"; // 預設整齊雙欄相簿，手機與電腦皆不跑版
}

// 判斷是否為系統預設範例卡片
function isDefaultSampleCard(item) {
    if (!item) return true;
    if (item.type === "letter" || item.type === "room_config" || item.type === "system_config") return false; // 確保信件、房間排版與系統設定不會被刪除
    if (!item.img) return true;
    const imgStr = String(item.img);
    const txtStr = String(item.text || "");

    if (imgStr.includes("dummy_photo_url") || txtStr === "手機測試照片") return true;
    if (imgStr.includes("畔（男）") || imgStr.includes("畔（女）") || imgStr.includes("游泉") || imgStr.includes("劇本封面")) return true;
    if (txtStr.includes("向生而死，為你而活") || txtStr.includes("微光散盡之處") || txtStr.includes("如果罪孽是宿命")) return true;
    return false;
}

function createLetterItem(text = "", options = {}) {
    const item = {
        type: "letter",
        id: "letter_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        text: text,
        reply: "",
        opened: false
    };
    if (options && typeof options.title === "string" && options.title.trim()) {
        item.title = options.title.trim();
    }
    if (options && Number(options.scheduledAt || 0) > 0) {
        item.scheduledAt = Number(options.scheduledAt);
    }
    return item;
}

// 深度合併兩份記憶資料：相同 key 的陣列合併，以 img 去重，並支援多封信件與房間排版設定完整同步，自動剔除已被刪除的房號
function mergeMemoriesDeep(base, incoming) {
    const result = { ...base };
    const deletedKeys = getDeletedKeys();

    // 先過濾掉已被記錄刪除的房號（系統設定 key 永不刪除）
    deletedKeys.forEach(dk => {
        if (dk === SYSTEM_CONFIG_KEY) return;
        delete result[dk];
    });

    Object.keys(incoming).forEach(key => {
        // 系統全域設定（如主持人性別）：依 updatedAt 取最新值
        if (key === SYSTEM_CONFIG_KEY) {
            const localCfg = Array.isArray(result[key]) ? result[key].find(i => i && i.type === "system_config") : null;
            const incCfg = Array.isArray(incoming[key]) ? incoming[key].find(i => i && i.type === "system_config") : null;
            if (incCfg && (!localCfg || Number(incCfg.updatedAt || 0) >= Number(localCfg.updatedAt || 0))) {
                result[key] = [incCfg];
            } else if (localCfg) {
                result[key] = [localCfg];
            }
            return;
        }
        // 如果這個房號在刪除名單中，跳過不合併！
        if (deletedKeys.includes(key)) return;

        const cleanIncoming = (incoming[key] || []).filter(item => !isDefaultSampleCard(item));
        if (!result[key]) {
            result[key] = cleanIncoming;
        } else {
            const localClean = result[key].filter(item => !isDefaultSampleCard(item));
            const localConfig = localClean.find(item => item.type === "room_config");
            const incomingConfig = cleanIncoming.find(item => item.type === "room_config");
            let mergedConfig = null;
            if (localConfig || incomingConfig) {
                const mergedSkipped = Array.from(new Set([
                    ...(Array.isArray(localConfig?.skippedHolidayKeys) ? localConfig.skippedHolidayKeys : []),
                    ...(Array.isArray(incomingConfig?.skippedHolidayKeys) ? incomingConfig.skippedHolidayKeys : [])
                ].filter(Boolean).map(String)));
                const mergedBellResetAt = Math.max(Number(localConfig?.bellResetAt || 0), Number(incomingConfig?.bellResetAt || 0));
                const locLastBell = Number(localConfig?.lastBellAt || 0);
                const incLastBell = Number(incomingConfig?.lastBellAt || 0);
                const locBellEff = (mergedBellResetAt > 0 && locLastBell < mergedBellResetAt) ? 0 : Math.max(0, Number(localConfig?.bellCount || 0));
                const incBellEff = (mergedBellResetAt > 0 && incLastBell < mergedBellResetAt) ? 0 : Math.max(0, Number(incomingConfig?.bellCount || 0));
                const mergedBellCount = Math.max(locBellEff, incBellEff);
                const mergedLastBellAt = mergedBellCount === 0 ? 0 : Math.max(locLastBell, incLastBell);
                mergedConfig = {
                    ...(localConfig || {}),
                    ...(incomingConfig || {}),
                    type: "room_config",
                    bellResetAt: mergedBellResetAt,
                    bellCount: mergedBellCount,
                    lastBellAt: mergedLastBellAt,
                    bellEnabled: (incomingConfig && incomingConfig.bellEnabled !== undefined)
                        ? incomingConfig.bellEnabled !== false
                        : (localConfig?.bellEnabled !== false),
                    bellWhispers: (incomingConfig && incomingConfig.bellWhispers !== undefined)
                        ? incomingConfig.bellWhispers
                        : (localConfig?.bellWhispers || ""),
                    bellWhispersEdited: (incomingConfig && incomingConfig.bellWhispersEdited !== undefined)
                        ? Boolean(incomingConfig.bellWhispersEdited)
                        : Boolean(localConfig?.bellWhispersEdited),
                    bouquetType: (incomingConfig && incomingConfig.bouquetType !== undefined)
                        ? incomingConfig.bouquetType
                        : (localConfig?.bouquetType ?? ""),
                    bouquetNote: (incomingConfig && incomingConfig.bouquetNote !== undefined)
                        ? incomingConfig.bouquetNote
                        : (localConfig?.bouquetNote || ""),
                    bouquetWhispers: (incomingConfig && incomingConfig.bouquetWhispers !== undefined)
                        ? incomingConfig.bouquetWhispers
                        : (localConfig?.bouquetWhispers || ""),
                    voiceTracks: (incomingConfig && Array.isArray(incomingConfig.voiceTracks))
                        ? incomingConfig.voiceTracks
                        : (Array.isArray(localConfig?.voiceTracks) ? localConfig.voiceTracks : []),
                    wishJarEnabled: (incomingConfig && incomingConfig.wishJarEnabled !== undefined)
                        ? incomingConfig.wishJarEnabled !== false
                        : (localConfig?.wishJarEnabled !== false),
                    wishStars: (incomingConfig && Array.isArray(incomingConfig.wishStars))
                        ? incomingConfig.wishStars
                        : (Array.isArray(localConfig?.wishStars) ? localConfig.wishStars : []),
                    ...(mergedSkipped.length > 0 ? { skippedHolidayKeys: mergedSkipped } : {})
                };
            }

            const localPhotos = localClean.filter(item => item.type !== "letter" && item.type !== "room_config");
            const localLetters = localClean.filter(item => item.type === "letter");
            const incomingPhotos = cleanIncoming.filter(item => item.type !== "letter" && item.type !== "room_config" && item.img);
            const incomingLetters = cleanIncoming.filter(item => item.type === "letter");

            // 照片以雲端為主體同步排版座標；僅保留尚未上傳的本機 data:image 照片，避免已更換或已刪除的舊圖從 localStorage 復活重複
            const localPhotoMap = new Map(localPhotos.filter(i => i.img).map(i => [i.img, i]));
            const syncedPhotos = incomingPhotos.map(inc => {
                const loc = localPhotoMap.get(inc.img);
                return loc ? { ...loc, ...inc } : inc;
            });
            const unsyncedBase64Photos = localPhotos.filter(loc => loc.img && String(loc.img).startsWith("data:image"));
            const mergedPhotos = [...syncedPhotos, ...unsyncedBase64Photos];

            // 多封信件合併：雲端為主體，同時保留本機剛新增、尚未完成雲端同步的信件（以 id 區分）
            let mergedLetters = localLetters;
            if (incomingLetters.length > 0) {
                const incomingIds = new Set(incomingLetters.filter(l => l.id).map(l => l.id));
                mergedLetters = incomingLetters.map((incLetter, idx) => {
                    const matchedLocal = incLetter.id
                        ? localLetters.find(l => l.id === incLetter.id)
                        : localLetters[idx];
                    return {
                        ...(matchedLocal || {}),
                        ...incLetter,
                        type: "letter",
                        text: incLetter.text !== undefined ? incLetter.text : (matchedLocal?.text || ""),
                        reply: incLetter.reply !== undefined ? incLetter.reply : (matchedLocal?.reply || ""),
                        opened: incLetter.opened !== undefined ? incLetter.opened : Boolean(matchedLocal?.opened),
                        ...(incLetter.title !== undefined ? { title: incLetter.title } : (matchedLocal?.title !== undefined ? { title: matchedLocal.title } : {})),
                        ...(incLetter.scheduledAt !== undefined ? { scheduledAt: incLetter.scheduledAt } : (matchedLocal?.scheduledAt !== undefined ? { scheduledAt: matchedLocal.scheduledAt } : {})),
                        ...(incLetter.holidayKey !== undefined ? { holidayKey: incLetter.holidayKey } : (matchedLocal?.holidayKey !== undefined ? { holidayKey: matchedLocal.holidayKey } : {})),
                        ...(incLetter.autoSent !== undefined ? { autoSent: incLetter.autoSent } : (matchedLocal?.autoSent !== undefined ? { autoSent: matchedLocal.autoSent } : {}))
                    };
                });
                const unsyncedLocalLetters = localLetters.filter(l => l.id && !incomingIds.has(l.id));
                if (unsyncedLocalLetters.length > 0) {
                    mergedLetters = [...mergedLetters, ...unsyncedLocalLetters];
                }
            }

            // 相同 holidayKey 的自動節日信合併去重，避免雙端同時派發導致重複
            const dedupedLetters = [];
            const holidayKeyMap = new Map();
            mergedLetters.forEach(letter => {
                if (letter && letter.holidayKey) {
                    const hk = String(letter.holidayKey);
                    if (holidayKeyMap.has(hk)) {
                        const prev = holidayKeyMap.get(hk);
                        prev.opened = Boolean(prev.opened || letter.opened);
                        if (!(prev.reply || "").trim() && (letter.reply || "").trim()) {
                            prev.reply = letter.reply;
                        }
                        if (!prev.title && letter.title) prev.title = letter.title;
                        return;
                    }
                    const copy = { ...letter };
                    holidayKeyMap.set(hk, copy);
                    dedupedLetters.push(copy);
                } else {
                    dedupedLetters.push(letter);
                }
            });

            result[key] = [
                ...mergedPhotos,
                ...dedupedLetters,
                ...(mergedConfig ? [mergedConfig] : [])
            ];
        }
    });
    return result;
}

// 雲端同步輔助：強制過濾掉 base64 檔案，只保留網址與文字，避免超過 GAS 的 9KB 限制
function stripBase64ForCloud(data) {
    if (!data) return {};
    const stripped = {};
    for (const key in data) {
        stripped[key] = (data[key] || []).filter(item => {
            if (item.type === "letter" || item.type === "room_config" || item.type === "system_config") return true; // 保留信件、排版與系統設定
            if (!item.img) return true; // 保留沒有圖片的純文字
            // 濾除 base64 圖片 (以 data:image 開頭)
            return !String(item.img).startsWith("data:image");
        });
    }
    return stripped;
}

// 防抖計時器（一秒內多次儲存只推一次）與最近本機儲存時間（避免 10 秒輪詢蓋掉剛新增內容）
let _cloudPushTimer = null;
let _lastLocalSaveAt = 0;

function saveMemoriesData(data, shouldPushToCloud = true, isOverride = false, immediate = false) {
    try {
        localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
        console.error("記憶牆儲存失敗", e);
        alert("⚠️ 儲存空間已滿！瀏覽器本地容量上限約 5MB。\n請刪除部分過期房號照片，或改貼圖片網址 (Image URL)！");
        return false;
    }

    if (shouldPushToCloud) {
        _lastLocalSaveAt = Date.now();
    }

    if (shouldPushToCloud && CLOUD_SYNC_ENDPOINT) {
        const pushNow = () => {
            const cloudPayload = stripBase64ForCloud(data);
            const action = isOverride ? "override_memories" : "save_memories";
            fetch(CLOUD_SYNC_ENDPOINT, {
                method: "POST",
                mode: "no-cors",

                headers: { "Content-Type": "text/plain;charset=utf-8" },
                body: JSON.stringify({ _action: action, data: cloudPayload })
            }).then(res => {
                if (!res.ok) console.warn("雲端推送回應異常:", res.status);
                else console.info("雲端同步成功 (" + action + ")");
            }).catch(err => console.error("雲端自動推播失敗:", err));
        };

        clearTimeout(_cloudPushTimer);
        if (immediate) {
            pushNow();
        } else {
            // 防抖 800ms：避免同一秒內發送多次請求
            _cloudPushTimer = setTimeout(pushNow, 800);
        }
    }
    return true;
}

// 雲端拉取同步：收到 429/503 時退避 5 分鐘
let _syncBackoffUntil = 0;
const ADMIN_LETTER_DRAFT_KEY = "youquan_admin_letter_draft";

function isAdminEditingList() {
    if ((typeof _roomVoiceRecorders !== "undefined" && Object.keys(_roomVoiceRecorders).length > 0)
        || (typeof _roomVoiceStarting !== "undefined" && Object.keys(_roomVoiceStarting).length > 0)
        || (typeof _roomVoicePendingBlobs !== "undefined" && Object.keys(_roomVoicePendingBlobs).length > 0)) {
        return true;
    }
    const checkContainer = (container) => {
        if (!container) return false;
        const activeEl = document.activeElement;
        if (activeEl && activeEl.closest && container.contains(activeEl) && (activeEl.tagName === "TEXTAREA" || activeEl.tagName === "INPUT" || activeEl.tagName === "SELECT")) {
            return true;
        }
        const fields = container.querySelectorAll("textarea, input[type='text'], input[type='email'], input[type='date'], input[type='time']");
        for (const el of fields) {
            if (el.value !== el.defaultValue) return true;
        }
        return false;
    };
    return checkContainer(document.getElementById("admin-saved-list"))
        || checkContainer(document.getElementById("admin-holiday-section"));
}

function insertItemBeforeRoomConfig(list, item) {
    const cfgIdx = list.findIndex(c => c && c.type === "room_config");
    if (cfgIdx !== -1) {
        list.splice(cfgIdx, 0, item);
        return cfgIdx;
    }
    list.push(item);
    return list.length - 1;
}

async function syncMemoriesFromCloud(isManual = false, silent = false) {
    if (!CLOUD_SYNC_ENDPOINT) return;
    const forceFetch = isManual || silent;
    // 退避期間靜默跳過（強制同步不受影響）
    if (!forceFetch && Date.now() < _syncBackoffUntil) return;
    // 本機剛儲存後 12 秒內，或管理員正在輸入/有未儲存文字時，跳過背景自動輪詢以免覆蓋編輯中內容
    if (!forceFetch && Date.now() - _lastLocalSaveAt < 12000) return;
    if (!forceFetch && isAdminEditingList()) return;

    try {
        const res = await fetch(CLOUD_SYNC_ENDPOINT + "?_action=get_memories&t=" + Date.now(), { cache: "no-store" });

        if (res.status === 429 || res.status === 503) {
            _syncBackoffUntil = Date.now() + 5 * 60 * 1000;
            console.warn("雲端被限流 (" + res.status + ")，5 分鐘後重試");
            if (isManual && !silent) showToast("⚠️ 雲端暫時限流，請稍後再試");
            return;
        }
        // GAS 用 GET 則回傳 HTML error page，這裡處理不存在的情況
        if (res.status === 404 || res.status === 400) {
            _syncBackoffUntil = Date.now() + 60 * 60 * 1000;
            console.warn("雲端端點異常 (" + res.status + ")，請檢查 GAS 部署狀態");
            if (isManual && !silent) showToast("⚠️ 雲端連線異常，請檢查 GAS 是否已重新部署");
            return;
        }

        if (res.ok) {
            const cloudData = await res.json();
            if (cloudData && typeof cloudData === "object" && Object.keys(cloudData).length > 0) {
                // fetch 等待期間管理員可能開始打字了，再次檢查避免洗掉剛打一半的內容
                if (!forceFetch && isAdminEditingList()) return;

                const localData = getMemoriesData();
                const originalLocalDataStr = JSON.stringify(localData);

                // 1. 合併：以雲端資料為主體，只對雲端有的 key 進行合併
                const merged = mergeMemoriesDeep(localData, cloudData);

                // 2. 刪除同步：把本地有但雲端沒有的 key（後台已刪除的房間）一起移除（保留系統設定 key）
                const cloudKeys = Object.keys(cloudData);
                Object.keys(merged).forEach(k => {
                    if (k === SYSTEM_CONFIG_KEY) return;
                    if (!cloudKeys.includes(k)) {
                        delete merged[k];
                    }
                });

                // 3. 只有真的有差異才寫入，避免無意義 IO
                if (JSON.stringify(merged) !== originalLocalDataStr) {
                    saveMemoriesData(merged, false);
                    if (typeof renderAdminSavedList === "function") renderAdminSavedList();
                    if (typeof renderAdminHolidaySection === "function") {
                        const adminModal = document.getElementById("youquan-admin-modal");
                        if (adminModal && !adminModal.classList.contains("hidden")) {
                            renderAdminHolidaySection();
                        }
                    }
                }
                const adminModalForDue = document.getElementById("youquan-admin-modal");
                if (adminModalForDue && !adminModalForDue.classList.contains("hidden") && !isAdminEditingList()) {
                    const latestData = getMemoriesData();
                    const dueResult = deliverDueHolidayLetters(latestData);
                    if (dueResult.deliveredCount > 0) {
                        saveMemoriesData(latestData, true, false, true);
                        renderAdminSavedList();
                        if (typeof renderAdminHolidaySection === "function") renderAdminHolidaySection();
                        showToast(`🎄 已自動派發 ${dueResult.deliveredCount} 封到期節日信！`);
                    }
                }
                if (isManual && !silent) {
                    renderAdminSavedList();
                    if (typeof renderAdminHolidaySection === "function") renderAdminHolidaySection();
                    showToast("✨ 已成功與雲端照片同步！");
                }
            } else if (isManual && !silent) {
                showToast("雲端目前尚無備份照片");
            }
        }
    } catch (e) {
        console.info("雲端記憶同步跳過", e);
        if (isManual && !silent) showToast("雲端同步連線失敗，請檢查網路");
    }
}

// 頁面載入後每 10 秒自動同步最新照片與主持人設定（首次同步由 init() 啟動）
setInterval(() => syncMemoriesFromCloud(false), 10000);

function checkUrlSyncMemories() {
    const urlParams = new URLSearchParams(window.location.search);
    const syncParam = urlParams.get("sync_memories");
    if (syncParam) {
        try {
            const jsonStr = decodeURIComponent(atob(syncParam));
            const syncedData = JSON.parse(jsonStr);
            if (syncedData && typeof syncedData === "object") {
                const localData = getMemoriesData();
                // 逐 key 合併陣列，不互相覆蓋
                const merged = mergeMemoriesDeep(localData, syncedData);
                saveMemoriesData(merged);
                showToast("✨ 已成功與電腦照片同步！");
            }
        } catch (e) {
            console.error("同步連結解析失敗:", e);
        }
    }
}

let activeSecretKey = "";
let maxPolaroidZIndex = 100;

function initPolaroidDrag(card, cardIndex, layoutMode = "grid") {
    let isDragging = false;
    let hasMoved = false;
    let startX = 0;
    let startY = 0;
    let initialLeft = 0;
    let initialTop = 0;

    function onPointerDown(e) {
        if (e.button !== undefined && e.button !== 0) return;
        playPaperSFX();

        // 只有在「後台管理員預覽」且為「自由拖曳模式 (free)」時才啟用拖曳；其餘模式或一般玩家點擊皆開啟放大檢視
        if (!isYouquanAdminMode || layoutMode !== "free") {
            if (!card.classList.contains("letter-card")) {
                bringPolaroidToFront(card);
            }
            return;
        }

        isDragging = true;
        hasMoved = false;
        card.classList.add("dragging");
        maxPolaroidZIndex++;
        card.style.zIndex = maxPolaroidZIndex;

        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        startX = clientX;
        startY = clientY;

        initialLeft = card.offsetLeft;
        initialTop = card.offsetTop;

        const wallEl = document.getElementById("polaroid-wall");

        const onPointerMove = (evt) => {
            if (!isDragging) return;

            const curX = evt.touches ? evt.touches[0].clientX : evt.clientX;
            const curY = evt.touches ? evt.touches[0].clientY : evt.clientY;
            const deltaX = curX - startX;
            const deltaY = curY - startY;

            if (Math.abs(deltaX) > 6 || Math.abs(deltaY) > 6) {
                hasMoved = true;
            }

            if (evt.cancelable) evt.preventDefault();

            const wallW = wallEl ? Math.max(wallEl.clientWidth, 260) : 500;
            const maxLeftPx = Math.max(0, wallW - card.offsetWidth);
            const clampedLeft = Math.max(0, Math.min(maxLeftPx, initialLeft + deltaX));
            const clampedTop = Math.max(0, initialTop + deltaY);

            card.style.left = `${((clampedLeft / wallW) * 100).toFixed(2)}%`;
            card.style.top = `${Math.round(clampedTop)}px`;
        };

        const onPointerUp = () => {
            if (!isDragging) return;
            isDragging = false;
            card.classList.remove("dragging");

            // 若位移距離極小，判定為點擊 -> 觸發照片放大 Modal
            if (!hasMoved) {
                if (!card.classList.contains("letter-card")) {
                    bringPolaroidToFront(card);
                }
            } else {
                // 儲存相對百分比座標（跨手機與電腦等比例鎖定，絕不跑版）
                if (activeSecretKey && cardIndex !== undefined) {
                    const wallW = wallEl ? Math.max(wallEl.clientWidth, 260) : 500;
                    const maxLeftPct = Math.max(0, 100 - (card.offsetWidth / wallW) * 100);
                    const leftPct = Math.max(0, Math.min(maxLeftPct, (card.offsetLeft / wallW) * 100));
                    const topRatio = Math.max(0, card.offsetTop / wallW);

                    card.style.left = `${leftPct.toFixed(2)}%`;

                    // 動態更新牆面高度，避免拖到下方被截斷
                    if (wallEl) {
                        const neededH = card.offsetTop + card.offsetHeight + 80;
                        const curH = parseInt(wallEl.style.minHeight, 10) || 520;
                        if (neededH > curH) wallEl.style.minHeight = neededH + "px";
                    }

                    const allData = getMemoriesData();
                    if (allData[activeSecretKey] && allData[activeSecretKey][cardIndex]) {
                        allData[activeSecretKey][cardIndex].leftPct = Number(leftPct.toFixed(2));
                        allData[activeSecretKey][cardIndex].topRatio = Number(topRatio.toFixed(4));
                        allData[activeSecretKey][cardIndex].zIndex = Number(card.style.zIndex) || 1;
                        delete allData[activeSecretKey][cardIndex].left;
                        delete allData[activeSecretKey][cardIndex].top;
                        saveMemoriesData(allData, true);
                        showToast("✨ 已儲存排版比例並同步至雲端！");
                    }
                }
            }

            window.removeEventListener("mousemove", onPointerMove);
            window.removeEventListener("mouseup", onPointerUp);
            window.removeEventListener("touchmove", onPointerMove);
            window.removeEventListener("touchend", onPointerUp);
        };

        window.addEventListener("mousemove", onPointerMove);
        window.addEventListener("mouseup", onPointerUp);
        window.addEventListener("touchmove", onPointerMove, { passive: false });
        window.addEventListener("touchend", onPointerUp);
    }

    card.addEventListener("mousedown", onPointerDown);
    card.addEventListener("touchstart", onPointerDown, { passive: true });
}

let isYouquanAdminMode = false;

async function openSecretPanScreen(key, fromAdmin = false) {
    if (fromAdmin) {
        isYouquanAdminMode = true;
    }
    activeSecretKey = (key || "").trim().toLowerCase();
    if (activeSecretKey === SYSTEM_CONFIG_KEY) {
        if (!fromAdmin) {
            alert("噠噠❌！密碼錯啦！小笨蛋！");
        }
        return;
    }

    // 進入時強制從雲端拉取最新照片（靜默同步，不跳後台提示）
    await syncMemoriesFromCloud(true, true);

    const allData = getMemoriesData();
    const dueResult = deliverDueHolidayLetters(allData, [activeSecretKey]);
    if (dueResult.deliveredCount > 0) {
        saveMemoriesData(allData, true, false, true);
    }
    const rawRoomCards = allData[activeSecretKey] || [];
    const layoutMode = getRoomLayout(rawRoomCards);

    // 過濾非預設卡片與房間設定的真正內容（照片與信件）
    let memories = rawRoomCards.filter(item => !isDefaultSampleCard(item) && item.type !== "room_config");

    if (memories.length === 0) {
        if (!fromAdmin) {
            // 普通玩家輸入未創建或錯誤的密碼，彈出提示並攔截
            alert("噠噠❌！密碼錯啦！小笨蛋！");
            return;
        } else {
            // 管理員後台預覽未設定的房間時，暫時展示範例
            memories = DEFAULT_PAN_MEMORIES.map(m => ({ ...m }));
        }
    }

    ensureSecretRoomUI();
    const wallEl = document.getElementById("polaroid-wall");
    if (wallEl) {
        // 管理員預覽時顯示排版模式提示條
        let bannerEl = document.getElementById("admin-preview-layout-banner");
        if (isYouquanAdminMode) {
            if (!bannerEl) {
                bannerEl = document.createElement("div");
                bannerEl.id = "admin-preview-layout-banner";
                bannerEl.className = "admin-preview-layout-banner";
                wallEl.parentNode.insertBefore(bannerEl, wallEl);
            }
            bannerEl.style.display = "block";
            if (layoutMode === "free") {
                bannerEl.innerHTML = `🖐️ 目前為「<strong>自由拖曳模式</strong>」：直接拖曳照片即可調整位置，放開會自動依比例儲存並同步給玩家（手機與電腦比例一致）`;
            } else {
                bannerEl.innerHTML = `📐 目前為「<strong>${ROOM_LAYOUT_LABELS[layoutMode] || "整齊雙欄相簿"}</strong>」（自動適配手機與電腦，不會跑版）；若想手動拖曳位置，請回後台切換為「自由拖曳模式」`;
            }
        } else if (bannerEl) {
            bannerEl.style.display = "none";
        }

        wallEl.className = `polaroid-wall layout-${layoutMode}`;

        const rawList = allData[activeSecretKey] || [];
        const displayItems = [];

        memories.forEach((item) => {
            const realIdx = rawList.indexOf(item);
            if (item.type === "letter") {
                // 信封已移至房間書桌獨立熱點，不再重複顯示於照片牆內
                return;
            }
            displayItems.push({ ...item, _realIdx: realIdx });
        });

        const wallW = wallEl.clientWidth || Math.min(window.innerWidth - 48, 520);
        const rand = (seed) => (((seed * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff);

        let maxBottomPx = 360;

        if (displayItems.length === 0) {
            wallEl.innerHTML = `<div class="room-empty-hint">這面照片牆還安靜地空著，等待游泉掛上第一張回憶。</div>`;
            wallEl.style.minHeight = "";
        } else {
            wallEl.innerHTML = displayItems.map((item, index) => {
                const rotSeed = rand(index * 17 + 5);
                let rot = 0;
                if (layoutMode === "grid") {
                    rot = index % 2 === 0 ? -1.8 : 1.8;
                } else if (layoutMode === "single") {
                    rot = index % 2 === 0 ? -1.1 : 1.1;
                } else if (layoutMode === "scatter") {
                    rot = Math.round((rotSeed * 12 - 6) * 10) / 10;
                } else {
                    rot = Math.round((rotSeed * 14 - 7) * 10) / 10;
                }

                let posStyle = "";
                if (layoutMode === "free") {
                    const defaultCol = index % 2;
                    const defaultRow = Math.floor(index / 2);
                    const leftPct = typeof item.leftPct === "number"
                        ? item.leftPct
                        : (defaultCol === 0 ? 4 : 52);
                    const topPx = typeof item.topRatio === "number"
                        ? Math.round(item.topRatio * wallW)
                        : Math.round(defaultRow * Math.max(220, wallW * 0.52) + (defaultCol === 1 ? 24 : 0));
                    const zIdx = item.zIndex !== undefined ? item.zIndex : (index + 1);
                    if (topPx + 280 > maxBottomPx) maxBottomPx = topPx + 280;
                    posStyle = `left: ${leftPct}%; top: ${topPx}px; z-index: ${zIdx};`;
                }

                return `
                    <div class="polaroid-card"
                         style="--rot: ${rot}deg; ${posStyle}">
                        <div class="polaroid-tape"></div>
                        <div class="polaroid-img-wrap">
                            <img src="${sanitizeUrl(item.img)}" data-orig-src="${sanitizeUrl(item.img)}" referrerpolicy="no-referrer" onerror="handleMemoryImgError(this)" alt="memory" loading="lazy" />
                        </div>
                        ${item.text ? `<div class="polaroid-note">${escapeHtml(item.text)}</div>` : ""}
                    </div>
                `;
            }).join("");

            wallEl.style.minHeight = layoutMode === "free" ? (maxBottomPx + 60) + "px" : "";

            wallEl.querySelectorAll(".polaroid-card").forEach((card, idx) => {
                const realIdx = displayItems[idx]?._realIdx;
                initPolaroidDrag(card, realIdx !== undefined && realIdx !== -1 ? realIdx : idx, layoutMode);
            });
        }
    }

    playUnlockSFX();

    // 只有從「游泉後台」進入預覽時，才顯示「返回游泉後台」按鈕；普通玩家「畔」看不到
    const toAdminBtn = document.getElementById("secret-to-admin-button");
    if (toAdminBtn) {
        toAdminBtn.style.display = isYouquanAdminMode ? "" : "none";
    }

    updateSecretRoomHotspotBadges(activeSecretKey);
    showScreen("secret-pan");

    // 歡迎問候彈窗：點空白處或 5 秒後自動關閉
    const greetingModal = document.getElementById("greeting-modal");
    if (greetingModal) {
        greetingModal.classList.remove("hidden");

        let greetingClosed = false;
        function closeGreeting() {
            if (greetingClosed) return;
            greetingClosed = true;
            greetingModal.classList.add("hidden");
        }

        // 5 秒自動關閉
        const timer = setTimeout(closeGreeting, 5000);

        // 點擊遮罩（空白處）關閉
        function onOverlayClick(e) {
            if (e.target === greetingModal) {
                clearTimeout(timer);
                closeGreeting();
                greetingModal.removeEventListener("click", onOverlayClick);
            }
        }
        greetingModal.addEventListener("click", onOverlayClick);

        // 按鈕也能關閉
        const btn = document.getElementById("greeting-close");
        if (btn) btn.onclick = () => { clearTimeout(timer); closeGreeting(); };
    }
}

const _gasImageCache = new Map();

function extractGoogleDriveFileId(url) {
    const str = String(url || "");
    const patterns = [
        /lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/,
        /drive\.google\.com\/thumbnail\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/,
        /drive\.google\.com\/uc\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/,
        /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/,
        /^gas_image:([a-zA-Z0-9_-]+)/
    ];
    for (const re of patterns) {
        const m = str.match(re);
        if (m && m[1]) return m[1];
    }
    return null;
}

window.handleMemoryImgError = async function (imgEl) {
    if (!imgEl || imgEl.dataset.loadFailed === "1") return;
    const origSrc = imgEl.dataset.origSrc || imgEl.getAttribute("src") || "";
    if (!origSrc || origSrc.startsWith("data:")) return;

    const step = Number(imgEl.dataset.fallbackStep || "0");
    const fileId = extractGoogleDriveFileId(origSrc);

    if (fileId) {
        if (step === 0) {
            imgEl.dataset.fallbackStep = "1";
            imgEl.referrerPolicy = "no-referrer";
            imgEl.src = `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1400`;
            return;
        }
        if (step === 1 && CLOUD_SYNC_ENDPOINT) {
            imgEl.dataset.fallbackStep = "2";
            const cached = _gasImageCache.get(fileId);
            if (cached) {
                imgEl.src = cached;
                return;
            }
            try {
                const res = await fetch(`${CLOUD_SYNC_ENDPOINT}?_action=get_image&id=${encodeURIComponent(fileId)}`, { cache: "force-cache" });
                if (res.ok) {
                    const data = await res.json();
                    if (data && data.status === "success" && data.dataUrl) {
                        _gasImageCache.set(fileId, data.dataUrl);
                        imgEl.src = data.dataUrl;
                        return;
                    }
                }
            } catch (err) {
                console.warn("GAS 圖片備援讀取失敗:", err);
            }
        }
    } else if (step < 2) {
        imgEl.dataset.fallbackStep = String(step + 1);
        const sep = origSrc.includes("?") ? "&" : "?";
        setTimeout(() => {
            if (imgEl.dataset.loadFailed === "1") return;
            imgEl.referrerPolicy = "no-referrer";
            imgEl.src = `${origSrc}${sep}retry=${step + 1}&t=${Date.now()}`;
        }, 1500 * (step + 1));
        return;
    }

    imgEl.dataset.loadFailed = "1";
    imgEl.alt = "照片載入失敗，點擊重試";
};

// 點擊拍立得卡片：移至最上層並開啟放大瀏覽
window.bringPolaroidToFront = function (card) {
    const allCards = document.querySelectorAll(".polaroid-card");
    let maxZ = 0;
    allCards.forEach(c => {
        const z = parseInt(c.style.zIndex) || 0;
        if (z > maxZ) maxZ = z;
        c.classList.remove("on-top");
    });
    card.classList.add("on-top");
    card.style.zIndex = maxZ + 1;

    // 擷取相片與留言，開啟放大檢視 Modal
    const imgEl = card.querySelector("img");
    const noteEl = card.querySelector(".polaroid-note");
    const imgSrc = imgEl ? (imgEl.currentSrc || imgEl.src) : "";
    const origSrc = imgEl ? (imgEl.dataset.origSrc || imgSrc) : "";
    const noteText = noteEl ? noteEl.textContent.trim() : "";

    if (imgSrc) {
        openPhotoLightbox(imgSrc, noteText, origSrc);
    }
};

function openPhotoLightbox(imgSrc, noteText, origSrc = "") {
    const modal = document.getElementById("photo-lightbox-modal");
    const imgEl = document.getElementById("lightbox-img");
    const noteEl = document.getElementById("lightbox-note");
    if (!modal || !imgEl || !noteEl) return;

    imgEl.referrerPolicy = "no-referrer";
    imgEl.dataset.fallbackStep = "0";
    delete imgEl.dataset.loadFailed;
    imgEl.dataset.origSrc = origSrc || imgSrc;
    imgEl.onerror = function () { window.handleMemoryImgError(this); };
    imgEl.src = imgSrc;
    if (noteText) {
        noteEl.textContent = noteText;
        noteEl.style.display = "block";
    } else {
        noteEl.textContent = "";
        noteEl.style.display = "none";
    }
    modal.classList.remove("hidden");
}

function closePhotoLightbox() {
    const modal = document.getElementById("photo-lightbox-modal");
    if (modal) modal.classList.add("hidden");
}

const ADMIN_PASSWORD = "124120";
const ADMIN_AUTH_KEY = "youquan_admin_authenticated";

function checkAdminAuthAndOpen() {
    // 1. 支援 URL 參數直接驗證 (如 ?admin_pwd=124120 或 ?pwd=124120 或 ?admin=124120)
    const urlParams = new URLSearchParams(window.location.search);
    const pwdParam = urlParams.get("admin_pwd") || urlParams.get("pwd") || urlParams.get("admin");
    if (pwdParam === ADMIN_PASSWORD) {
        openYouquanAdminModal();
        return;
    }

    // 2. 若先前已登入/免密碼驗證通過，直接開啟後台 Modal
    try {
        if (localStorage.getItem(ADMIN_AUTH_KEY) === "true") {
            openYouquanAdminModal();
            return;
        }
    } catch (e) { }

    // 3. 否則彈出密碼驗證 Modal
    showAdminAuthModal();
}

function showAdminAuthModal() {
    const modal = document.getElementById("youquan-admin-auth-modal");
    const pwdInput = document.getElementById("admin-password-input");
    const errorEl = document.getElementById("admin-password-error");

    if (pwdInput) {
        pwdInput.value = "";
    }

    if (errorEl) {
        errorEl.textContent = "";
        errorEl.style.display = "none";
    }
    if (modal) {
        modal.classList.remove("hidden");
        setTimeout(() => {
            if (pwdInput) pwdInput.focus();
        }, 100);
    }
}

function closeAdminAuthModal() {
    const modal = document.getElementById("youquan-admin-auth-modal");
    if (modal) modal.classList.add("hidden");
}

function submitAdminAuth(forcedPassword) {
    const pwdInput = document.getElementById("admin-password-input");
    const errorEl = document.getElementById("admin-password-error");
    const rememberCheckbox = document.getElementById("admin-remember-pwd");
    const modalCard = document.querySelector("#youquan-admin-auth-modal .modal-card");

    const inputPwd = forcedPassword !== undefined ? forcedPassword : (pwdInput ? pwdInput.value.trim() : "");

    if (inputPwd === ADMIN_PASSWORD) {
        if (rememberCheckbox && rememberCheckbox.checked) {
            try {
                localStorage.setItem(ADMIN_AUTH_KEY, "true");
            } catch (e) { }
        }
        closeAdminAuthModal();
        openYouquanAdminModal();
    } else {
        if (errorEl) {
            errorEl.textContent = "❌ 密碼錯誤，請重新輸入！";
            errorEl.style.display = "block";
        }
        if (modalCard) {
            modalCard.classList.remove("shake");
            void modalCard.offsetWidth;
            modalCard.classList.add("shake");
        }
    }
}

function openYouquanAdminModal() {
    if (document.body && document.body.classList) {
        document.body.classList.remove("secret-room-locked");
    }
    if (typeof VintageVinylEngine !== "undefined" && VintageVinylEngine.stop) {
        VintageVinylEngine.stop();
    }
    const modal = document.getElementById("youquan-admin-modal");
    if (modal) modal.classList.remove("hidden");

    // 如果從密語小黑屋進入，自動帶入該密語/房號
    if (typeof activeSecretKey !== "undefined" && activeSecretKey) {
        const keyInput = document.getElementById("admin-key-input");
        if (keyInput) keyInput.value = activeSecretKey;
    }

    // 還原頂部寫信框尚未送出的草稿
    const letterInput = document.getElementById("admin-letter-input");
    if (letterInput && !letterInput.value) {
        try {
            const savedDraft = localStorage.getItem(ADMIN_LETTER_DRAFT_KEY);
            if (savedDraft) letterInput.value = savedDraft;
        } catch (_) { }
    }

    const allDataForDue = getMemoriesData();
    const dueResult = deliverDueHolidayLetters(allDataForDue);
    if (dueResult.deliveredCount > 0) {
        saveMemoriesData(allDataForDue, true, false, true);
        showToast(`🎄 已自動派發 ${dueResult.deliveredCount} 封到期節日信！`);
    }

    renderAdminSavedList();
    renderAdminHolidaySection();
    checkGasDriveSupport();
}

function closeYouquanAdminModal() {
    const modal = document.getElementById("youquan-admin-modal");
    if (modal) modal.classList.add("hidden");
}

function renderAdminSavedList(filterQuery = "", clearedRoomKey = null) {
    const listEl = document.getElementById("admin-saved-list");
    if (!listEl) return;

    // 重繪前先暫存畫面上所有尚未儲存的輸入框文字（略過剛儲存/剛重排的房間）
    const dirtyTextareas = new Map();
    const ecmPrefix = clearedRoomKey ? `ecm-${clearedRoomKey}-` : null;
    const replyPrefix = clearedRoomKey ? `reply-${clearedRoomKey}-` : null;
    listEl.querySelectorAll("textarea[id]").forEach(ta => {
        if (!ta.id) return;
        if (ecmPrefix && (ta.id.startsWith(ecmPrefix) || ta.id.startsWith(replyPrefix))) return;
        if (ta.value !== ta.defaultValue) {
            dirtyTextareas.set(ta.id, ta.value);
        }
    });

    const allData = getMemoriesData();

    // 自動清理舊有的預設範例卡片（略過系統全域設定 key）
    let hasCleaned = false;
    Object.keys(allData).forEach(k => {
        if (k === SYSTEM_CONFIG_KEY) return;
        const origLen = allData[k] ? allData[k].length : 0;
        allData[k] = (allData[k] || []).filter(item => !isDefaultSampleCard(item));
        if (allData[k].length !== origLen) hasCleaned = true;
        if (allData[k].length === 0) delete allData[k];
    });

    if (hasCleaned) {
        saveMemoriesData(allData, true, true);
    }

    let keys = Object.keys(allData).filter(k => k !== SYSTEM_CONFIG_KEY);

    const query = String(filterQuery || "").trim().toLowerCase();
    if (query) {
        keys = keys.filter(k => {
            if (k.toLowerCase().includes(query)) return true;
            const cards = allData[k] || [];
            return cards.some(c => (c.text || "").toLowerCase().includes(query));
        });
    }

    if (keys.length === 0) {
        listEl.innerHTML = query
            ? `<p style="font-size:14px;color:var(--muted);text-align:center;">無符合「${escapeHtml(query)}」的房號或留言卡片</p>`
            : `<p style="font-size:14px;color:var(--muted);text-align:center;">尚未設定任何專屬密語卡片</p>`;
        return;
    }

    const openRooms = new Set();
    const existingDetails = listEl.querySelectorAll('details.edit-key-section');
    existingDetails.forEach(details => {
        if (details.open) {
            const strongEl = details.querySelector('summary strong');
            if (strongEl) openRooms.add(strongEl.textContent.trim());
        }
    });

    const totalCardsCount = keys.reduce((sum, k) => sum + (allData[k] ? allData[k].length : 0), 0);

    const listControlsHtml = `
        <div class="admin-list-actions">
            <span>共 <strong>${keys.length}</strong> 個房號 / <strong>${totalCardsCount}</strong> 張照片</span>
            <div style="display:flex; gap:6px;">
                <button type="button" class="btn-sm" onclick="toggleAllRoomDetails(true)">📂 全部展開</button>
                <button type="button" class="btn-sm" onclick="toggleAllRoomDetails(false)">📁 全部折疊</button>
            </div>
        </div>
    `;

    listEl.innerHTML = listControlsHtml +
        keys.map(k => {
            const cards = allData[k];
            let letterSeq = 0;
            const roomCfg = getRoomConfig(cards);
            const currentLayout = roomCfg.layout;
            const safeKeyJs = escapeHtml(k).replace(/'/g, "\\'");
            const photoCount = cards.filter(c => c.type !== "letter" && c.type !== "room_config").length;
            const letterCount = cards.filter(c => c.type === "letter").length;
            const summaryBadge = letterCount > 0
                ? `(${photoCount}張照片 / ${letterCount}封信)`
                : `(${photoCount}張)`;

            const cardItems = cards.map((card, idx) => {
                if (card.type === "room_config") return "";
                if (card.type === "letter") {
                    letterSeq += 1;
                    const safeTxt = (card.text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                    const safeReply = (card.reply || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                    const isPendingSchedule = isLetterScheduledPending(card);
                    const schedParts = card.scheduledAt ? formatTaipeiDateTimeParts(card.scheduledAt) : { date: "", time: "00:00", label: "" };
                    const autoBadge = (card.autoSent || card.title)
                        ? `<span class="holiday-letter-badge">${card.autoSent ? "🎄" : "🏷️"} ${escapeHtml(card.title || "節日自動信")}</span>`
                        : "";
                    const statusTag = isPendingSchedule
                        ? `<span style="font-size:11px; color:#b26a00; font-weight:bold;">⏳ 預約寄出中：${escapeHtml(schedParts.label)}（玩家目前看不到）</span>`
                        : (!card.opened
                            ? `<span style="font-size:11px; color:#c82333; font-weight:bold;">🔴 畔尚未閱讀（會有紅點提示）</span>`
                            : (card.reply
                                ? `<span style="font-size:11px; color:#2e7d32; font-weight:bold;">✅ 畔已回信</span>`
                                : `<span style="font-size:11px; color:#777;">👀 畔已讀（未回信）</span>`));
                    return `
                    <div class="edit-card-item" style="display:flex; flex-direction:column; padding:12px; border:1px dashed ${isPendingSchedule ? "#d48806" : "var(--gold)"}; background: ${isPendingSchedule ? "rgba(212, 136, 6, 0.06)" : "rgba(197, 160, 89, 0.05)"}; gap:10px;">
                        <div>
                            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
                                <span style="font-weight:bold; color:var(--gold); font-size: 14px; display:inline-flex; align-items:center; gap:6px; flex-wrap:wrap;">✉️ 第 ${letterSeq} 封信（給畔的信，可編輯） ${autoBadge}</span>
                                ${statusTag}
                            </div>
                            <div class="letter-schedule-row">
                                <label class="letter-sched-field">
                                    <span>標題（選填）</span>
                                    <input id="ltitle-${k}-${idx}" type="text" value="${escapeAttr(card.title || "")}" placeholder="例如：聖誕節" />
                                </label>
                                <label class="letter-sched-field">
                                    <span>⏰ 預約日期（留空＝立即顯示）</span>
                                    <input id="lsdate-${k}-${idx}" type="date" value="${escapeAttr(schedParts.date)}" />
                                </label>
                                <label class="letter-sched-field">
                                    <span>時間（UTC+8）</span>
                                    <input id="lstime-${k}-${idx}" type="time" value="${escapeAttr(schedParts.date ? schedParts.time : "00:00")}" />
                                </label>
                                ${card.scheduledAt ? `<button type="button" class="btn-sm" style="align-self:end; font-size:11px; padding:5px 8px;" onclick="clearLetterSchedule('${safeKeyJs}',${idx})">⚡ 立即顯示</button>` : ""}
                            </div>
                            <textarea id="ecm-${k}-${idx}" class="modal-textarea" rows="3" style="font-size:13px;margin:0;" placeholder="在此撰寫第 ${letterSeq} 封信給畔...">${safeTxt}</textarea>
                        </div>
                        <div>
                            <div style="font-weight:bold; color:var(--deep); margin-bottom:5px; font-size: 14px;">📝 畔的回信（可編輯/清空）：</div>
                            <textarea id="reply-${k}-${idx}" class="modal-textarea" rows="2" style="font-size:13px;margin:0;background:#f4eee1;color:#333;" placeholder="尚未回信">${safeReply}</textarea>
                        </div>
                        <div class="edit-card-actions" style="justify-content: flex-end; margin-top:5px;">
                            <button type="button" class="btn-sm btn-sm-danger" onclick="deleteCardItem('${safeKeyJs}',${idx})" title="刪除這封信">🗑 刪除第 ${letterSeq} 封信</button>
                        </div>
                    </div>
                    `;
                }

                const imgSrc = card.img && card.img.startsWith("data:")
                    ? card.img
                    : sanitizeUrl(card.img);
                const safeTxt = (card.text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                return `
                    <div class="edit-card-item">
                        <img src="${imgSrc}" data-orig-src="${imgSrc}" referrerpolicy="no-referrer" onerror="handleMemoryImgError(this)" alt="card ${idx + 1}" />
                        <div class="edit-card-controls">
                            <textarea
                                id="ecm-${k}-${idx}"
                                class="modal-textarea"
                                rows="2"
                                placeholder="悄悄話（可留空）"
                                style="font-size:13px;margin:0;"
                            >${safeTxt}</textarea>
                            <div class="edit-card-actions">
                                <label class="btn-sm" style="display:inline-flex;align-items:center;margin:0;cursor:pointer;" title="從相簿更換這張照片">
                                    <span class="replace-btn-text">🖼️ 換圖</span>
                                    <input type="file" accept="image/*" style="display:none;" onchange="replaceCardImage('${safeKeyJs}',${idx},this)" />
                                </label>
                                <button type="button" class="btn-sm" onclick="replaceCardImageByUrl('${safeKeyJs}',${idx})" title="貼上網址更換圖片">🔗 換網址</button>
                                <button type="button" class="btn-sm" onclick="moveCardItem('${safeKeyJs}',${idx},-1)" ${idx === 0 ? 'disabled' : ''} title="向上排序">⬆️</button>
                                <button type="button" class="btn-sm" onclick="moveCardItem('${safeKeyJs}',${idx},1)" ${idx === cards.length - 1 ? 'disabled' : ''} title="向下排序">⬇️</button>
                                <button type="button" class="btn-sm btn-sm-danger" onclick="deleteCardItem('${safeKeyJs}',${idx})" title="刪除此照片">🗑</button>
                            </div>
                        </div>
                    </div>
                `;
            }).join("");

            return `
                <details class="edit-key-section" ${openRooms.has(k) ? 'open' : ''}>
                    <summary class="edit-key-title">
                        <div style="display:flex; align-items:center; gap:6px;">
                            <span class="collapse-icon">▼</span>
                            <span>🔑 房號：<strong>${escapeHtml(k)}</strong></span>
                            <span style="font-size:12px;font-weight:400;color:var(--muted);">${summaryBadge}</span>
                        </div>
                        <div style="display:flex; gap:6px;">
                            <button type="button" class="btn-sm" onclick="event.stopPropagation(); previewAdminKey('${safeKeyJs}')">👁️ 預覽</button>
                            <button type="button" class="btn-sm btn-sm-danger" onclick="event.stopPropagation(); deleteAdminKey('${safeKeyJs}')">清空</button>
                        </div>
                    </summary>
                    <div class="edit-key-content" style="margin-top:10px;">
                        <!-- 房間排版樣式控制列 -->
                        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:10px; padding:8px 10px; background:rgba(123,36,52,0.06); border:1px solid rgba(123,36,52,0.18); border-radius:6px; font-size:13px;">
                            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                <span style="font-weight:bold; color:var(--deep);">🖼️ 排版樣式：</span>
                                <select onchange="setRoomLayout('${safeKeyJs}', this.value)" style="padding:4px 8px; border-radius:5px; border:1px solid var(--line); background:#fff; font-size:13px; color:var(--ink);">
                                    <option value="grid" ${currentLayout === "grid" ? "selected" : ""}>整齊雙欄相簿（推薦・不重疊）</option>
                                    <option value="single" ${currentLayout === "single" ? "selected" : ""}>單欄故事牆（置中大圖）</option>
                                    <option value="scatter" ${currentLayout === "scatter" ? "selected" : ""}>錯落拍立得牆（安全間距）</option>
                                    <option value="free" ${currentLayout === "free" ? "selected" : ""}>自由拖曳模式（預覽內拖曳鎖定比例）</option>
                                </select>
                            </div>
                            ${currentLayout === "free" ? `<button type="button" class="btn-sm" onclick="resetRoomLayoutPositions('${safeKeyJs}')" title="清除手動拖曳位置，恢復預設排法">🔄 重置位置</button>` : ""}
                        </div>

                        <!-- 房間個人化與節日自動寄信設定列 -->
                        <div class="room-personalization-bar">
                            <div class="room-personalization-title">✉️ 個人化與節日自動寄信</div>
                            <div class="room-personalization-grid">
                                <label class="room-pf-field">
                                    <span>玩家暱稱（<code>{name}</code>）</span>
                                    <input id="room-name-${escapeHtml(k)}" type="text" value="${escapeHtml(roomCfg.playerName)}" placeholder="預設：畔" onchange="updateRoomPersonalization('${safeKeyJs}')" />
                                </label>
                                <label class="room-pf-field">
                                    <span>游泉性別</span>
                                    <select id="room-gender-${escapeHtml(k)}" onchange="updateRoomPersonalization('${safeKeyJs}')">
                                        <option value="F" ${roomCfg.youquanGender === "F" ? "selected" : ""}>女游泉（稱親愛的／我的愛人／寶寶）</option>
                                        <option value="M" ${roomCfg.youquanGender === "M" ? "selected" : ""}>男游泉（稱妻子）</option>
                                    </select>
                                </label>
                                <label class="room-pf-field">
                                    <span>玩家 Email（選填，背景提醒用）</span>
                                    <input id="room-email-${escapeHtml(k)}" type="email" value="${escapeHtml(roomCfg.playerEmail)}" placeholder="name@example.com" onchange="updateRoomPersonalization('${safeKeyJs}')" />
                                </label>
                                <label class="room-pf-check">
                                    <input id="room-auto-${escapeHtml(k)}" type="checkbox" ${roomCfg.autoHolidayMail ? "checked" : ""} onchange="updateRoomPersonalization('${safeKeyJs}')" />
                                    <span>自動收節日信</span>
                                </label>
                            </div>
                        </div>

                        <!-- 小黑屋互動設定（思念鈴鐺／花束／復古錄音機／許願星星罐） -->
                        <div class="room-interactive-box">
                            <div class="room-interactive-title">🏠 小黑屋互動設定（鈴鐺／花束／錄音唱片機／許願星星罐）</div>

                            <div class="room-bell-stat-row">
                                <span>🔔 思念鈴鐺：共搖了 <strong>${roomCfg.bellCount}</strong> 次${roomCfg.lastBellAt ? `（最近：${escapeHtml(formatTaipeiDateTimeParts(roomCfg.lastBellAt).label)}）` : ""}</span>
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <label style="display:inline-flex; align-items:center; gap:4px; font-size:11px; cursor:pointer;">
                                        <input id="room-bell-enabled-${escapeHtml(k)}" type="checkbox" ${roomCfg.bellEnabled ? "checked" : ""} onchange="updateRoomBellEnabled('${safeKeyJs}')" />
                                        <span>顯示思念鈴鐺</span>
                                    </label>
                                    <button type="button" class="btn-sm" style="font-size:11px; padding:2px 8px;" onclick="resetRoomBellCount('${safeKeyJs}')">歸零</button>
                                </div>
                            </div>
                            <label class="room-pf-field">
                                <span>🔔 搖鈴後跳出的話（選填，一行一句輪流顯示；留空則不顯示鈴鐺，支援 <code>{name}</code>）</span>
                                <textarea id="room-bell-whispers-${escapeHtml(k)}" class="modal-textarea" rows="3" style="margin:0; font-size:12px;" placeholder="例如：聽見了。&#10;怎麼忽然搖鈴鐺了？" onchange="updateRoomInteractiveTexts('${safeKeyJs}')">${escapeHtml(roomCfg.bellWhispers)}</textarea>
                            </label>

                            <div class="room-bouquet-admin-row">
                                <img id="room-bouquet-thumb-${escapeHtml(k)}" src="${escapeAttr(roomCfg.bouquetType ? getBouquetById(roomCfg.bouquetType).img : BOUQUET_CATALOG[0].img)}" alt="花束預覽" class="room-bouquet-admin-thumb" style="${roomCfg.bouquetType ? "" : "display:none;"}" />
                                <div class="room-bouquet-admin-fields">
                                    <label class="room-pf-field">
                                        <span>💐 花束品種（沒選就不在房間顯示花束）</span>
                                        <select id="room-bouquet-type-${escapeHtml(k)}" onchange="updateRoomBouquetSetting('${safeKeyJs}')">
                                            <option value="" ${!roomCfg.bouquetType ? "selected" : ""}>（不放花束）</option>
                                            ${BOUQUET_CATALOG.map(b => `<option value="${escapeAttr(b.id)}" ${roomCfg.bouquetType === b.id ? "selected" : ""}>${escapeHtml(b.name)}（${escapeHtml(b.meaning)}）</option>`).join("")}
                                        </select>
                                    </label>
                                    <label class="room-pf-field" style="margin-top:4px;">
                                        <span>花束小卡留言（選填，留空則不顯示文字，支援 <code>{name}</code>）</span>
                                        <textarea id="room-bouquet-note-${escapeHtml(k)}" class="modal-textarea" rows="2" style="margin:0; font-size:12px;" placeholder="自行撰寫花束卡片內容（留空不顯示）" onchange="updateRoomBouquetSetting('${safeKeyJs}')">${escapeHtml(roomCfg.bouquetNote)}</textarea>
                                    </label>
                                    <label class="room-pf-field" style="margin-top:4px;">
                                        <span>輕點花束跳出的話（選填，一行一句輪流顯示；留空則只飄花瓣不跳字，支援 <code>{name}</code>）</span>
                                        <textarea id="room-bouquet-whispers-${escapeHtml(k)}" class="modal-textarea" rows="2" style="margin:0; font-size:12px;" placeholder="自行撰寫輕點花束後出現的句子（留空不顯示）" onchange="updateRoomInteractiveTexts('${safeKeyJs}')">${escapeHtml(roomCfg.bouquetWhispers)}</textarea>
                                    </label>
                                </div>
                            </div>

                            <div class="room-voice-admin-box">
                                <div class="room-voice-admin-head">🎙️ 復古黑膠唱片機（只放游泉語音，無 BGM，播放時自動加上糊糊沙沙錄音機音效）</div>
                                <div class="room-voice-controls">
                                    <input id="room-voice-title-${escapeHtml(k)}" type="text" class="room-voice-title-input" placeholder="錄音標題（例如：晚安、聖誕語音）" />
                                    <button id="room-voice-rec-btn-${escapeHtml(k)}" type="button" class="btn-sm voice-rec-btn" onclick="toggleRoomVoiceRecord('${safeKeyJs}')">🎙️ 開始錄音</button>
                                    <label class="btn-sm" style="margin:0; cursor:pointer; display:inline-flex; align-items:center;">
                                        <span>📁 上傳音檔</span>
                                        <input type="file" accept="audio/*" style="display:none;" onchange="handleRoomVoiceFileSelect('${safeKeyJs}', this)" />
                                    </label>
                                </div>
                                <div id="room-voice-pending-${escapeHtml(k)}" class="room-voice-pending hidden"></div>
                                <div class="room-voice-track-list" id="room-voice-list-${escapeHtml(k)}">
                                    ${roomCfg.voiceTracks.length === 0
                    ? `<div style="font-size:11px; color:var(--muted);">尚未新增語音唱片。錄音或上傳後會存在你的 Google 雲端硬碟。</div>`
                    : roomCfg.voiceTracks.map(t => `
                                            <div class="room-voice-track-item">
                                                <div class="room-voice-track-name-wrap">
                                                    <span>🎵</span>
                                                    <input id="room-voice-track-title-${escapeHtml(k)}-${escapeAttr(t.id || t.fileId)}" type="text" class="room-voice-track-title-input" value="${escapeAttr(t.title || "游泉的語音")}" placeholder="錄音標題" onchange="renameRoomVoiceTrack('${safeKeyJs}', '${escapeAttr(t.id || t.fileId)}', this)" />
                                                    ${t.durationSec ? `<small class="room-voice-track-dur">(${formatDurationSec(t.durationSec)})</small>` : ""}
                                                </div>
                                                <div style="display:flex; gap:4px;">
                                                    <button type="button" class="btn-sm" style="font-size:11px; padding:2px 7px;" onclick="previewSavedVoiceTrack('${escapeAttr(t.fileId)}', this)">▶ 試聽</button>
                                                    <button type="button" class="btn-sm btn-sm-danger" style="font-size:11px; padding:2px 7px;" onclick="deleteRoomVoiceTrack('${safeKeyJs}', '${escapeAttr(t.id)}')">🗑</button>
                                                </div>
                                            </div>
                                        `).join("")}
                                </div>
                            </div>

                            <div class="room-wishjar-admin-box">
                                <div class="room-wishjar-admin-head">
                                    <span>✨ 許願星星罐：共 <strong>${roomCfg.wishStars.length}</strong> 顆（已實現 <strong>${roomCfg.wishStars.filter(s => s && s.fulfilled).length}</strong> 顆）</span>
                                    <label style="display:inline-flex; align-items:center; gap:4px; font-size:11px; cursor:pointer;">
                                        <input id="room-wishjar-enabled-${escapeHtml(k)}" type="checkbox" ${roomCfg.wishJarEnabled ? "checked" : ""} onchange="updateRoomWishJarEnabled('${safeKeyJs}')" />
                                        <span>顯示許願星星罐</span>
                                    </label>
                                </div>
                                <div class="room-wish-admin-list" id="room-wish-list-${escapeHtml(k)}">
                                    ${roomCfg.wishStars.length === 0
                    ? `<div style="font-size:11px; color:var(--muted);">玩家還沒放進許願星星。</div>`
                    : [...roomCfg.wishStars].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)).map(s => {
                        const cObj = getWishStarColorObj(s.color);
                        const dtLabel = s.createdAt ? formatTaipeiDateTimeParts(s.createdAt).label : "";
                        const safeStarId = escapeAttr(s.id);
                        return `
                                            <div class="room-wish-admin-item ${s.fulfilled ? "is-fulfilled" : ""}">
                                                <div class="room-wish-admin-top">
                                                    <span class="room-wish-color-dot" style="background:${cObj.bg}; box-shadow:0 0 6px ${cObj.glow};"></span>
                                                    <span class="room-wish-status-badge ${s.fulfilled ? "is-fulfilled" : ""}">${s.fulfilled ? "✨ 已實現" : "🌙 待實現"}</span>
                                                    <span class="room-wish-admin-text">${escapeHtml(s.text)}</span>
                                                    ${dtLabel ? `<small class="room-wish-admin-time">${escapeHtml(dtLabel)}</small>` : ""}
                                                </div>
                                                <div class="room-wish-admin-controls">
                                                    <input id="room-wish-reply-${escapeHtml(k)}-${safeStarId}" type="text" class="room-wish-reply-input" value="${escapeAttr(s.reply || "")}" placeholder="寫一句實現後的回應給畔（選填）" onchange="updateRoomWishStarReply('${safeKeyJs}', '${safeStarId}', this)" />
                                                    <button type="button" class="btn-sm ${s.fulfilled ? "" : "holiday-btn-primary"}" style="font-size:11px; padding:3px 8px; white-space:nowrap;" onclick="toggleRoomWishStarFulfilled('${safeKeyJs}', '${safeStarId}')">${s.fulfilled ? "↩ 取消已實現" : "✨ 標記已實現"}</button>
                                                    <button type="button" class="btn-sm btn-sm-danger" style="font-size:11px; padding:3px 7px;" onclick="deleteRoomWishStar('${safeKeyJs}', '${safeStarId}')">🗑</button>
                                                </div>
                                            </div>`;
                    }).join("")}
                                </div>
                            </div>
                        </div>

                        ${cardItems}
                        
                        <!-- 在特定房號底下追加上傳與寫信 -->
                        <div style="margin-top:10px; padding:10px; background:rgba(182,139,74,0.06); border:1px dashed var(--line); border-radius:6px; display:flex; flex-direction:column; gap:10px; font-size:13px;">
                            <div style="display:flex; align-items:center; justify-content:space-between;">
                                <span>➕ 追加照片至「${escapeHtml(k)}」：</span>
                                <input type="file" accept="image/*" multiple onchange="addPhotosToRoomKey('${safeKeyJs}', this)" style="font-size:11px; max-width:180px;" />
                            </div>
                            <div id="room-upload-progress-${escapeHtml(k)}" style="display:none; font-size:12px; color:var(--gold); font-weight:bold;"></div>
                            <div style="display:flex; align-items:center; justify-content:space-between; border-top:1px dashed rgba(0,0,0,0.1); padding-top:10px;">
                                <span>✉️ 追加新信件／回信至「${escapeHtml(k)}」：</span>
                                <button type="button" class="btn-sm" onclick="event.stopPropagation(); addLetterToRoomKey('${safeKeyJs}')">➕ 新增一封信</button>
                            </div>
                        </div>

                        <div style="margin-top:10px; text-align:center;">
                            <button type="button" class="primary-button" style="width:100%; padding:8px; font-size:13px; background:var(--accent); border-color:var(--accent); color:#fff;" onclick="saveAllCardsForKey('${safeKeyJs}')">💾 儲存「${escapeHtml(k)}」所有變更</button>
                        </div>
                    </div>
                </details>
            `;
        }).join("");

    const deletedKeys = getDeletedKeys();
    let hiddenHtml = "";
    if (deletedKeys.length > 0) {
        hiddenHtml = `
            <div style="margin-top: 30px; padding: 15px; border-top: 2px dashed #ccc;">
                <div style="font-weight: bold; color: #888; margin-bottom: 10px;">🗑️ 回收站 / 已隱藏的房間</div>
                <div style="display: flex; flex-wrap: wrap; gap: 8px;">
                    ${deletedKeys.map(k => `
                        <div style="display: flex; align-items: center; gap: 6px; background: rgba(0,0,0,0.05); padding: 4px 8px; border-radius: 4px; font-size: 13px;">
                            <span style="color: #666; font-family: monospace;">${escapeHtml(k)}</span>
                            <button type="button" onclick="recoverDeletedRoom('${escapeHtml(k)}')"\n                                    style="background: transparent; border: none; cursor: pointer; font-size: 14px; padding: 0 4px;" title="復原">♻️</button>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    listEl.innerHTML += hiddenHtml;

    if (dirtyTextareas.size > 0) {
        dirtyTextareas.forEach((val, id) => {
            const ta = document.getElementById(id);
            if (ta) ta.value = val;
        });
    }
}

const IMGBB_API_KEY = "a4da89e76d7727a739381bee17721baa";
let _gasDriveSupported = null;
let _gasAudioSupported = null;

async function checkGasDriveSupport(force = false) {
    if (!CLOUD_SYNC_ENDPOINT) {
        _gasDriveSupported = false;
        _gasAudioSupported = false;
        return false;
    }
    if (!force && _gasDriveSupported !== null && _gasAudioSupported !== null) {
        return _gasDriveSupported;
    }
    try {
        const res = await fetch(`${CLOUD_SYNC_ENDPOINT}?_action=version&t=${Date.now()}`, { cache: "no-store" });
        const text = await res.text();
        const parsed = JSON.parse(text);
        const feats = (parsed && Array.isArray(parsed.features)) ? parsed.features : [];
        _gasDriveSupported = feats.includes("upload_image");
        _gasAudioSupported = feats.includes("upload_audio");
    } catch (_) {
        _gasDriveSupported = false;
        _gasAudioSupported = false;
    }
    const statusEl = document.getElementById("admin-cloud-status-text");
    if (statusEl) {
        if (_gasDriveSupported && _gasAudioSupported) {
            statusEl.textContent = "☁️ 雲端同步＋圖床＋語音唱片已啟用";
        } else if (_gasDriveSupported) {
            statusEl.textContent = "☁️ 雲端同步＋圖床已啟用（待更新 GAS 啟用語音唱片上傳）";
        } else {
            statusEl.textContent = "☁️ 雲端同步中（待更新 GAS 後自動啟用圖床與語音）";
        }
    }
    return _gasDriveSupported;
}

async function uploadImageToImgBB(compressedDataUrl) {
    const base64Data = String(compressedDataUrl || "").split(",")[1];
    if (!base64Data) return null;
    try {
        const formData = new FormData();
        formData.append("image", base64Data);
        const res = await fetch(`https://api.imgbb.com/1/upload?key=${IMGBB_API_KEY}`, {
            method: "POST",
            body: formData
        });
        const result = await res.json();
        if (result && result.success && result.data && result.data.url) {
            return result.data.url;
        }
        console.error("ImgBB 上傳失敗:", result);
    } catch (err) {
        console.error("ImgBB 網路異常:", err);
    }
    return null;
}

async function uploadImageToCloud(compressedDataUrl, roomHint = "") {
    const base64Data = String(compressedDataUrl || "").split(",")[1];
    if (!base64Data) return null;

    const driveReady = await checkGasDriveSupport();
    if (driveReady && CLOUD_SYNC_ENDPOINT) {
        const safeRoom = String(roomHint || "room").replace(/[^a-zA-Z0-9_-]/g, "") || "room";
        const filename = `${safeRoom}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`;
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const res = await fetch(CLOUD_SYNC_ENDPOINT, {
                    method: "POST",
                    headers: { "Content-Type": "text/plain;charset=utf-8" },
                    body: JSON.stringify({
                        _action: "upload_image",
                        imageBase64: base64Data,
                        mimeType: "image/jpeg",
                        filename
                    })
                });
                if (res.ok) {
                    const result = await res.json();
                    if (result && result.status === "success" && result.url) {
                        return { url: result.url, provider: "gdrive" };
                    }
                    console.error("GAS 雲端硬碟上傳失敗:", result);
                    break;
                }
            } catch (err) {
                console.warn("GAS 上傳網路異常:", err);
            }
        }
        return null;
    }

    const imgbbUrl = await uploadImageToImgBB(compressedDataUrl);
    if (imgbbUrl) {
        return { url: imgbbUrl, provider: "imgbb" };
    }
    return null;
}

window.addPhotosToRoomKey = async function (key, inputEl) {
    const files = Array.from(inputEl.files);
    if (!files.length) return;

    const progressEl = document.getElementById(`room-upload-progress-${key}`);
    if (progressEl) {
        progressEl.style.display = "block";
        progressEl.textContent = `⏳ 正在上傳與處理 0 / ${files.length} 張照片...`;
    }

    const allData = getMemoriesData();
    if (!allData[key]) {
        allData[key] = [{
            type: "room_config",
            layout: "grid",
            playerName: "畔",
            youquanGender: "F",
            autoHolidayMail: true,
            playerEmail: "",
            createdAt: Date.now(),
            skippedHolidayKeys: []
        }];
    }
    syncVisibleRoomInputsIntoData(allData, key);

    let cloudUploadedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (progressEl) {
            progressEl.textContent = `⏳ 正在上傳第 ${i + 1} / ${files.length} 張照片...`;
        }

        const compressed = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = async (e) => {
                const img = await compressImage(e.target.result, 1200, 0.82);
                resolve(img);
            };
            reader.readAsDataURL(file);
        });

        const uploaded = await uploadImageToCloud(compressed, key);
        if (uploaded && uploaded.url) {
            insertItemBeforeRoomConfig(allData[key], { img: uploaded.url, text: "" });
            cloudUploadedCount++;
        } else {
            failedCount++;
        }
    }

    if (inputEl) inputEl.value = "";
    if (progressEl) {
        progressEl.style.display = "none";
        progressEl.textContent = "";
    }

    if (cloudUploadedCount > 0) {
        saveMemoriesData(allData);
    }

    if (failedCount === 0 && cloudUploadedCount > 0) {
        showToast(`✨ 成功上傳並新增 ${cloudUploadedCount} 張照片至「${key}」，已同步至雲端！`);
    } else if (cloudUploadedCount > 0) {
        alert(`⚠️ 成功上傳 ${cloudUploadedCount} 張照片，另有 ${failedCount} 張上傳失敗（未寫入房間），請重新選取失敗的照片再試一次。`);
    } else {
        alert(`❌ 這 ${failedCount} 張照片全都上傳失敗，請檢查網路或確認 GAS 部署狀態後重試！`);
    }
    const searchInput = document.getElementById("admin-search-input");
    renderAdminSavedList(searchInput ? searchInput.value.trim() : "", key);
};

function syncVisibleRoomInputsIntoData(allData, key) {
    if (!allData || !Array.isArray(allData[key])) return;
    allData[key].forEach((card, idx) => {
        if (!card) return;
        const txtEl = document.getElementById(`ecm-${key}-${idx}`);
        if (txtEl) card.text = txtEl.value;
        if (card.type === "letter") {
            const replyEl = document.getElementById(`reply-${key}-${idx}`);
            if (replyEl) card.reply = replyEl.value;
            const titleEl = document.getElementById(`ltitle-${key}-${idx}`);
            if (titleEl) {
                const t = titleEl.value.trim();
                if (t) card.title = t;
                else delete card.title;
            }
            const sdateEl = document.getElementById(`lsdate-${key}-${idx}`);
            const stimeEl = document.getElementById(`lstime-${key}-${idx}`);
            if (sdateEl) {
                const sd = sdateEl.value.trim();
                const st = stimeEl ? stimeEl.value.trim() : "00:00";
                if (sd) {
                    const parsedTs = parseTaipeiDateTimeMs(sd, st || "00:00");
                    if (parsedTs !== null) card.scheduledAt = parsedTs;
                } else {
                    delete card.scheduledAt;
                }
            }
        }
    });
    const nameEl = document.getElementById(`room-name-${key}`);
    const genderEl = document.getElementById(`room-gender-${key}`);
    const emailEl = document.getElementById(`room-email-${key}`);
    const autoEl = document.getElementById(`room-auto-${key}`);
    const bellEnabledEl = document.getElementById(`room-bell-enabled-${key}`);
    const bellWhispersEl = document.getElementById(`room-bell-whispers-${key}`);
    const bouquetTypeEl = document.getElementById(`room-bouquet-type-${key}`);
    const bouquetNoteEl = document.getElementById(`room-bouquet-note-${key}`);
    const bouquetWhispersEl = document.getElementById(`room-bouquet-whispers-${key}`);
    if (nameEl || genderEl || emailEl || autoEl || bellEnabledEl || bellWhispersEl || bouquetTypeEl || bouquetNoteEl || bouquetWhispersEl) {
        const cfg = ensureRoomConfig(allData[key]);
        if (nameEl) cfg.playerName = nameEl.value.trim() || "畔";
        if (genderEl) cfg.youquanGender = genderEl.value === "M" ? "M" : "F";
        if (emailEl) cfg.playerEmail = emailEl.value.trim();
        if (autoEl) cfg.autoHolidayMail = Boolean(autoEl.checked);
        if (bellEnabledEl) cfg.bellEnabled = Boolean(bellEnabledEl.checked);
        if (bellWhispersEl) {
            const expectedDefault = cfg.youquanGender === "M" ? DEFAULT_BELL_WHISPERS_MALE : DEFAULT_BELL_WHISPERS_FEMALE;
            if (bellWhispersEl.value !== bellWhispersEl.defaultValue || bellWhispersEl.value !== expectedDefault) {
                if (bellWhispersEl.value !== bellWhispersEl.defaultValue) {
                    cfg.bellWhispersEdited = true;
                }
            }
            if (cfg.bellWhispersEdited) {
                cfg.bellWhispers = bellWhispersEl.value;
            }
        }
        if (bouquetTypeEl) {
            cfg.bouquetType = (bouquetTypeEl.value === "" || BOUQUET_CATALOG.some(b => b.id === bouquetTypeEl.value))
                ? bouquetTypeEl.value
                : "";
        }
        if (bouquetNoteEl) cfg.bouquetNote = bouquetNoteEl.value;
        if (bouquetWhispersEl) cfg.bouquetWhispers = bouquetWhispersEl.value;
    }
    const existingCfg = allData[key].find(item => item && item.type === "room_config");
    if (existingCfg && Array.isArray(existingCfg.voiceTracks)) {
        existingCfg.voiceTracks.forEach(t => {
            if (!t) return;
            const tid = t.id || t.fileId;
            if (!tid) return;
            const vTitleEl = document.getElementById(`room-voice-track-title-${key}-${tid}`);
            if (vTitleEl) {
                t.title = vTitleEl.value.trim() || "游泉的語音";
                vTitleEl.defaultValue = t.title;
            }
        });
    }
    const wishJarEnabledEl = document.getElementById(`room-wishjar-enabled-${key}`);
    if (wishJarEnabledEl) {
        const cfg = ensureRoomConfig(allData[key]);
        cfg.wishJarEnabled = Boolean(wishJarEnabledEl.checked);
    }
    if (existingCfg && Array.isArray(existingCfg.wishStars)) {
        existingCfg.wishStars.forEach(s => {
            if (!s || !s.id) return;
            const replyEl = document.getElementById(`room-wish-reply-${key}-${s.id}`);
            if (replyEl) {
                s.reply = replyEl.value;
                replyEl.defaultValue = s.reply;
            }
        });
    }
}

window.updateRoomBellEnabled = function (key) {
    const allData = getMemoriesData();
    if (!Array.isArray(allData[key])) return;
    syncVisibleRoomInputsIntoData(allData, key);
    saveMemoriesData(allData, true, false);
    const cfg = getRoomConfig(allData[key]);
    showToast(cfg.bellEnabled ? `🔔 已在「${key}」顯示思念鈴鐺` : `🔔 已在「${key}」隱藏思念鈴鐺`);
};

window.updateRoomInteractiveTexts = function (key) {
    const allData = getMemoriesData();
    if (!Array.isArray(allData[key])) return;
    syncVisibleRoomInputsIntoData(allData, key);
    const cfg = ensureRoomConfig(allData[key]);
    const bellWhispersEl = document.getElementById(`room-bell-whispers-${key}`);
    if (bellWhispersEl) {
        cfg.bellWhispersEdited = true;
        cfg.bellWhispers = bellWhispersEl.value;
        bellWhispersEl.defaultValue = bellWhispersEl.value;
    }
    saveMemoriesData(allData, true, false);
    showToast(`✨ 已更新「${key}」的互動自訂文字並同步雲端`);
};

window.clearLetterSchedule = function (key, idx) {
    const allData = getMemoriesData();
    const card = allData[key] && allData[key][idx];
    if (!card || card.type !== "letter") return;
    if (!confirm("確定清除這封信的預約時間，讓玩家現在就能看到並亮起未讀紅點嗎？")) return;
    syncVisibleRoomInputsIntoData(allData, key);
    delete card.scheduledAt;
    saveMemoriesData(allData, true, false, true);
    const searchInput = document.getElementById("admin-search-input");
    renderAdminSavedList(searchInput ? searchInput.value.trim() : "", key);
    showToast(`⚡ 已取消預約，「${key}」的玩家現在可以看到這封信了！`);
};

window.updateRoomPersonalization = function (key) {
    const allData = getMemoriesData();
    if (!Array.isArray(allData[key])) return;
    syncVisibleRoomInputsIntoData(allData, key);
    const cfg = ensureRoomConfig(allData[key]);
    if (!cfg.bellWhispersEdited) {
        const bellEl = document.getElementById(`room-bell-whispers-${key}`);
        const nextVal = cfg.youquanGender === "M" ? DEFAULT_BELL_WHISPERS_MALE : DEFAULT_BELL_WHISPERS_FEMALE;
        if (bellEl) {
            bellEl.value = nextVal;
            bellEl.defaultValue = nextVal;
        }
    }
    saveMemoriesData(allData, true, false);
    showToast(`✉️ 已更新「${key}」的個人化與節日自動寄信設定`);
};

window.replaceCardImage = async function (key, index, inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;

    _lastLocalSaveAt = Date.now();
    const cardItemEl = inputEl.closest(".edit-card-item");
    const thumbEl = cardItemEl ? cardItemEl.querySelector("img") : null;
    const btnTextEl = inputEl.closest("label") ? inputEl.closest("label").querySelector(".replace-btn-text") : null;
    const origThumbSrc = thumbEl ? thumbEl.src : "";
    const origThumbOrigSrc = thumbEl ? (thumbEl.dataset.origSrc || origThumbSrc) : "";

    inputEl.disabled = true;
    if (btnTextEl) btnTextEl.textContent = "⏳ 上傳中...";

    try {
        const compressed = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = async (e) => {
                try {
                    const img = await compressImage(e.target.result, 1200, 0.82);
                    resolve(img);
                } catch (err) {
                    reject(err);
                }
            };
            reader.onerror = () => reject(new Error("檔案讀取失敗"));
            reader.readAsDataURL(file);
        });

        if (thumbEl) {
            delete thumbEl.dataset.loadFailed;
            thumbEl.dataset.fallbackStep = "0";
            thumbEl.src = compressed;
        }

        _lastLocalSaveAt = Date.now();
        const uploaded = await uploadImageToCloud(compressed, key);
        _lastLocalSaveAt = Date.now();

        if (uploaded && uploaded.url) {
            const allData = getMemoriesData();
            syncVisibleRoomInputsIntoData(allData, key);
            const targetCard = allData[key] && allData[key][index];
            if (!targetCard || targetCard.type === "letter" || targetCard.type === "room_config") {
                alert("⚠️ 找不到對應的照片卡片，請重新整理後再試。");
                return;
            }
            targetCard.img = uploaded.url;
            saveMemoriesData(allData, true, false, true);

            const searchInput = document.getElementById("admin-search-input");
            renderAdminSavedList(searchInput ? searchInput.value.trim() : "");
            const providerLabel = uploaded.provider === "gdrive" ? "（已存入 Google 雲端硬碟）" : "";
            showToast(`✨ 已更換「${key}」第 ${index + 1} 張照片並同步雲端${providerLabel}！`);
        } else {
            if (thumbEl) {
                thumbEl.dataset.origSrc = origThumbOrigSrc;
                thumbEl.src = origThumbSrc;
            }
            if (btnTextEl) btnTextEl.textContent = "🖼️ 換圖";
            alert("❌ 更換照片上傳失敗，原本的照片已保留，請稍後再試！");
        }
    } catch (err) {
        console.error("更換圖片失敗:", err);
        if (thumbEl) {
            thumbEl.dataset.origSrc = origThumbOrigSrc;
            thumbEl.src = origThumbSrc;
        }
        if (btnTextEl) btnTextEl.textContent = "🖼️ 換圖";
        alert("❌ 圖片處理或上傳失敗，原本的照片已保留，請稍後再試！");
    } finally {
        if (inputEl) {
            inputEl.value = "";
            inputEl.disabled = false;
        }
    }
};

window.replaceCardImageByUrl = function (key, index) {
    const allData = getMemoriesData();
    const targetCard = allData[key] && allData[key][index];
    if (!targetCard || targetCard.type === "letter" || targetCard.type === "room_config") return;

    const currentUrl = targetCard.img || "";
    const newUrl = window.prompt("請貼上新的圖片網址（支援 https:// 或相對路徑）：", currentUrl);
    if (newUrl === null) return;

    const trimmed = newUrl.trim();
    const cleanUrl = sanitizeUrl(trimmed);
    if (!cleanUrl || /^javascript:/i.test(cleanUrl)) {
        alert("⚠️ 圖片網址無效或包含不允許的字元，請重新確認！");
        return;
    }

    syncVisibleRoomInputsIntoData(allData, key);
    targetCard.img = cleanUrl;
    saveMemoriesData(allData, true, false, true);

    const searchInput = document.getElementById("admin-search-input");
    renderAdminSavedList(searchInput ? searchInput.value.trim() : "");
    showToast(`✨ 已更新「${key}」第 ${index + 1} 張照片網址並同步雲端！`);
};

window.saveAllCardsForKey = function (key) {
    const allData = getMemoriesData();
    if (!allData[key]) return;

    // 只拿非預設的卡片，因為畫面渲染是基於這個順序 (idx)
    let memories = allData[key].filter(item => !isDefaultSampleCard(item));

    let updatedCount = 0;
    memories.forEach((card, idx) => {
        const textarea = document.getElementById(`ecm-${key}-${idx}`);
        if (textarea) {
            card.text = textarea.value.trim();
            updatedCount++;
        }
        if (card.type === "letter") {
            const replyarea = document.getElementById(`reply-${key}-${idx}`);
            if (replyarea) {
                const newReply = replyarea.value.trim();
                card.reply = newReply;
                if (!newReply) {
                    card.opened = false; // 如果清空回信，自動重置未讀狀態
                }
            }
            const titleEl = document.getElementById(`ltitle-${key}-${idx}`);
            if (titleEl) {
                const t = titleEl.value.trim();
                if (t) card.title = t;
                else delete card.title;
            }
            const sdateEl = document.getElementById(`lsdate-${key}-${idx}`);
            const stimeEl = document.getElementById(`lstime-${key}-${idx}`);
            if (sdateEl) {
                const sd = sdateEl.value.trim();
                const st = stimeEl ? stimeEl.value.trim() : "00:00";
                if (sd) {
                    const parsedTs = parseTaipeiDateTimeMs(sd, st || "00:00");
                    if (parsedTs !== null) card.scheduledAt = parsedTs;
                } else {
                    delete card.scheduledAt;
                }
            }
        }
    });

    allData[key] = memories; // 覆寫回去（順便清除預設卡片）
    syncVisibleRoomInputsIntoData(allData, key);
    // 保持卡片文字的 trim 結果一致
    allData[key].forEach((card, idx) => {
        const ta = document.getElementById(`ecm-${key}-${idx}`);
        if (ta) card.text = ta.value.trim();
    });
    saveMemoriesData(allData);
    alert(`✨ 已成功儲存「${key}」房號的所有變更！已自動同步至雲端 ☁️`);
    showToast(`✨ 成功儲存「${key}」房號的所有變更！`);
    const searchInput = document.getElementById("admin-search-input");
    renderAdminSavedList(searchInput ? searchInput.value.trim() : "", key);
};

window.addLetterToRoomKey = function (key) {
    const allData = getMemoriesData();
    const resolvedKey = allData[key]
        ? key
        : Object.keys(allData).find(k => k.toLowerCase() === String(key || "").toLowerCase()) || key;
    if (!allData[resolvedKey]) allData[resolvedKey] = [];

    // 先保留該房間目前畫面上尚未儲存的輸入框文字，避免重繪遺失
    syncVisibleRoomInputsIntoData(allData, resolvedKey);

    const existingCount = allData[resolvedKey].filter(c => c.type === "letter").length;
    const newIdx = insertItemBeforeRoomConfig(allData[resolvedKey], createLetterItem(""));
    saveMemoriesData(allData);

    const searchInput = document.getElementById("admin-search-input");
    const currentFilter = searchInput ? searchInput.value.trim() : "";
    renderAdminSavedList(currentFilter, resolvedKey);

    // 確保該房間維持展開，並直接捲動＋聚焦到新信件輸入框
    const newTextarea = document.getElementById(`ecm-${resolvedKey}-${newIdx}`);
    if (newTextarea) {
        const detailsEl = newTextarea.closest("details.edit-key-section");
        if (detailsEl) detailsEl.open = true;
        newTextarea.scrollIntoView({ behavior: "smooth", block: "center" });
        newTextarea.focus();
    }

    showToast(`✨ 已在「${resolvedKey}」新增第 ${existingCount + 1} 封信！編輯後請記得按儲存變更。`);
};

window.previewAdminKey = function (key) {
    closeYouquanAdminModal();
    const previewContainer = document.getElementById('preview-main-container');
    if (previewContainer) {
        previewContainer.style.display = 'block';
    }
    openSecretPanScreen(key, true);
};

window.setRoomLayout = function (key, layout) {
    if (!ROOM_LAYOUT_LABELS[layout]) return;
    const allData = getMemoriesData();
    if (!allData[key]) return;
    syncVisibleRoomInputsIntoData(allData, key);

    const existingCfg = allData[key].find(item => item && item.type === "room_config");
    if (existingCfg) {
        existingCfg.layout = layout;
    } else {
        allData[key].push({ type: "room_config", layout: layout });
    }

    saveMemoriesData(allData, true, false);
    const searchInput = document.getElementById("admin-search-input");
    renderAdminSavedList(searchInput ? searchInput.value.trim() : "", key);
    showToast(`🖼️ 「${key}」已切換為「${ROOM_LAYOUT_LABELS[layout]}」並同步雲端！`);
};

window.resetRoomLayoutPositions = function (key) {
    if (!confirm(`確定要重置「${key}」的手動拖曳位置，恢復預設排版嗎？`)) return;
    const allData = getMemoriesData();
    if (!allData[key]) return;

    allData[key].forEach(item => {
        if (!item) return;
        delete item.leftPct;
        delete item.topRatio;
        delete item.left;
        delete item.top;
        delete item.zIndex;
    });

    saveMemoriesData(allData, true, false);
    showToast(`🔄 已重置「${key}」的自由拖曳位置並同步雲端！`);
};

window.moveCardItem = function (key, index, direction) {
    const allData = getMemoriesData();
    if (!allData[key]) return;
    let targetIdx = index + direction;
    while (targetIdx >= 0 && targetIdx < allData[key].length && allData[key][targetIdx]?.type === "room_config") {
        targetIdx += direction;
    }
    if (targetIdx < 0 || targetIdx >= allData[key].length) return;
    syncVisibleRoomInputsIntoData(allData, key);
    const temp = allData[key][index];
    allData[key][index] = allData[key][targetIdx];
    allData[key][targetIdx] = temp;
    saveMemoriesData(allData);
    const searchInput = document.getElementById("admin-search-input");
    renderAdminSavedList(searchInput ? searchInput.value.trim() : "", key);
};

window.toggleAllRoomDetails = function (openState) {
    const details = document.querySelectorAll("#admin-saved-list details.edit-key-section");
    details.forEach(d => d.open = openState);
};

window.saveCardEdit = function (key, index) {
    const allData = getMemoriesData();
    if (!allData[key] || !allData[key][index]) return;
    const textarea = document.getElementById(`ecm-${key}-${index}`);
    if (!textarea) return;
    allData[key][index].text = textarea.value.trim();
    saveMemoriesData(allData);
    // 短暫顯示已儲存提示
    const btn = textarea.closest(".edit-card-controls").querySelector(".btn-sm");
    const orig = btn.textContent;
    btn.textContent = "✓ 已儲存";
    btn.disabled = true;
    setTimeout(() => { btn.textContent = orig; btn.disabled = false; }, 1500);
};

window.deleteCardItem = function (key, index) {
    const allData = getMemoriesData();
    if (!allData[key] || !allData[key][index]) return;
    const targetItem = allData[key][index];
    const isLetter = targetItem.type === "letter";
    if (!confirm(isLetter ? "確定刪除這封信？" : `確定刪除第 ${index + 1} 張照片？`)) return;
    syncVisibleRoomInputsIntoData(allData, key);
    const removed = allData[key].splice(index, 1)[0];
    if (removed && removed.type === "letter" && removed.holidayKey) {
        const cfg = ensureRoomConfig(allData[key]);
        if (!cfg.skippedHolidayKeys.includes(String(removed.holidayKey))) {
            cfg.skippedHolidayKeys.push(String(removed.holidayKey));
        }
    }
    if (allData[key].length === 0) {
        delete allData[key];
        // 如果這個房間空了，我們需要用 override 才能在雲端徹底刪除該房間
        saveMemoriesData(allData, true, true);
    } else {
        // 如果只是刪除單張照片或單封信，用 save_memories 即可，避免覆蓋掉其他設備救回來的房間
        saveMemoriesData(allData, true, false);
    }
    const searchInput = document.getElementById("admin-search-input");
    renderAdminSavedList(searchInput ? searchInput.value.trim() : "", key);
};

window.deleteAdminKey = function (key) {
    if (!confirm(`確定清空「${key}」的所有照片嗎？`)) return;
    addDeletedKey(key);
    const allData = getMemoriesData();
    delete allData[key];
    saveMemoriesData(allData, true, true);
    renderAdminSavedList();
};

window.recoverAllHistoryPhotos = async function () {
    const allData = getMemoriesData();
    const targets = [];

    Object.keys(allData).forEach(rk => {
        if (!Array.isArray(allData[rk])) return;
        allData[rk].forEach((item, idx) => {
            if (item && item.type !== "letter" && !isDefaultSampleCard(item) && item.img && String(item.img).startsWith("data:image")) {
                targets.push({ key: rk, idx, item });
            }
        });
    });

    if (targets.length === 0) {
        alert("✅ 目前這台裝置上所有房間的照片都已經是雲端圖床網址，沒有需要補傳的本機照片囉！");
        return;
    }

    if (!confirm(`偵測到 ${targets.length} 張尚未上傳到雲端圖床的本機照片。\n確定要一鍵補傳並同步至雲端嗎？（原房號與悄悄話皆會完整保留）`)) {
        return;
    }

    const btn = document.getElementById("admin-repair-photos-btn");
    const origText = btn ? btn.textContent : "";
    if (btn) btn.disabled = true;

    let successCount = 0;
    let failedCount = 0;

    for (let i = 0; i < targets.length; i++) {
        const { key, idx, item } = targets[i];
        if (btn) btn.textContent = `⏳ 補傳中 ${i + 1}/${targets.length}...`;
        showToast(`⏳ 正在補傳第 ${i + 1} / ${targets.length} 張照片（房號：${key}）...`);

        const uploaded = await uploadImageToCloud(item.img, key);
        if (uploaded && uploaded.url) {
            allData[key][idx].img = uploaded.url;
            successCount++;
        } else {
            failedCount++;
        }
    }

    if (btn) {
        btn.disabled = false;
        btn.textContent = origText || "☁️ 補傳本機照片";
    }

    if (successCount > 0) {
        saveMemoriesData(allData, true, false);
        renderAdminSavedList();
    }

    if (failedCount === 0) {
        alert(`✨ 已成功將全部 ${successCount} 張本機照片補傳至圖床並同步到雲端！\n原本的房號與悄悄話皆已完整保留，玩家現在都看得到了。`);
    } else {
        alert(`⚠️ 已補傳 ${successCount} / ${targets.length} 張照片，另有 ${failedCount} 張上傳失敗，建議稍後再按一次重試。`);
    }
};

let uploadedBase64Images = [];

function handleAdminPhotoUpload(e) {
    const files = Array.from(e.target.files);
    if (!files.length) return;

    uploadedBase64Images = new Array(files.length).fill(null);
    const preview = document.getElementById("admin-photo-preview");

    // 隱藏 URL 留言欄（文件上傳模式用獨立留言）
    const urlMsgLabel = document.getElementById("admin-url-msg-label");
    const urlMsgInput = document.getElementById("admin-message-input");
    if (urlMsgLabel) urlMsgLabel.style.display = "none";
    if (urlMsgInput) urlMsgInput.style.display = "none";

    // 立刻顯示佔位預覽（每張都有進度提示）
    if (preview) {
        preview.innerHTML = files.map((file, i) => `
            <div class="admin-photo-item" data-idx="${i}" id="photo-item-${i}">
                <div style="position:relative;flex-shrink:0;">
                    <div id="photo-thumb-${i}" style="width:80px;height:80px;border-radius:4px;border:1.5px solid var(--line);background:var(--surface);display:flex;align-items:center;justify-content:center;font-size:20px;">⏳</div>
                    <span id="photo-badge-${i}" style="position:absolute;top:2px;right:2px;background:rgba(100,80,0,0.85);color:white;font-size:9px;padding:1px 4px;border-radius:3px;">壓縮中</span>
                </div>
                <textarea
                    class="admin-per-photo-msg modal-textarea"
                    data-idx="${i}"
                    rows="2"
                    placeholder="第 ${i + 1} 張照片的悄悄話（可留空）..."
                    style="flex:1;min-width:0;margin:0;font-size:15px;"
                ></textarea>
            </div>
        `).join("");
    }

    const keyHint = (document.getElementById("admin-key-input")?.value || "").trim().toLowerCase();

    // 並行處理每張圖：上傳至雲端圖床取得網址
    files.forEach((file, idx) => {
        const reader = new FileReader();
        reader.onload = async function (evt) {
            const thumbEl = document.getElementById(`photo-thumb-${idx}`);
            const badgeEl = document.getElementById(`photo-badge-${idx}`);

            // 1. 輕度壓縮 (限制最大邊長 1200px，保持高畫質)
            const compressedDataUrl = await compressImage(evt.target.result, 1200, 0.82);
            if (thumbEl) thumbEl.innerHTML = `<img src="${compressedDataUrl}" style="width:80px;height:80px;object-fit:cover;border-radius:4px;" />`;

            if (badgeEl) { badgeEl.textContent = "☁️ 上傳中..."; badgeEl.style.background = "rgba(30,100,200,0.85)"; }

            const uploaded = await uploadImageToCloud(compressedDataUrl, keyHint);
            if (uploaded && uploaded.url) {
                uploadedBase64Images[idx] = uploaded.url;
                if (badgeEl) {
                    badgeEl.textContent = uploaded.provider === "gdrive" ? "✅ 已上傳雲端硬碟" : "✅ 上傳成功";
                    badgeEl.style.background = "rgba(20,140,60,0.85)";
                }
            } else {
                uploadedBase64Images[idx] = "__UPLOAD_FAILED__";
                if (badgeEl) {
                    badgeEl.textContent = "❌ 上傳失敗";
                    badgeEl.style.background = "rgba(180,30,30,0.9)";
                }
            }
        };
        reader.readAsDataURL(file);
    });
}

function saveAdminMemory() {
    const keyInput = document.getElementById("admin-key-input");
    const urlInput = document.getElementById("admin-photo-url");
    const msgInput = document.getElementById("admin-message-input");
    const letterInput = document.getElementById("admin-letter-input");

    const key = (keyInput ? keyInput.value : "").trim().toLowerCase();
    const url = (urlInput ? urlInput.value : "").trim();
    const urlMsg = (msgInput ? msgInput.value : "").trim();
    const letterMsg = (letterInput ? letterInput.value : "").trim();

    if (!key) {
        alert("請輸入玩家專屬密語或房號！");
        return;
    }

    removeDeletedKey(key);

    const allData = getMemoriesData();
    if (!allData[key]) {
        allData[key] = [{
            type: "room_config",
            layout: "grid",
            playerName: "畔",
            youquanGender: "F",
            autoHolidayMail: true,
            playerEmail: "",
            createdAt: Date.now(),
            skippedHolidayKeys: []
        }];
    }

    // 如果有寫信，存入新的信件物件（支援同房號多封信與單封預約時間）
    let scheduledLetterLabel = "";
    if (letterMsg) {
        const titleInput = document.getElementById("admin-letter-title");
        const sdateInput = document.getElementById("admin-letter-schedule-date");
        const stimeInput = document.getElementById("admin-letter-schedule-time");
        const letterTitle = titleInput ? titleInput.value.trim() : "";
        const sdate = sdateInput ? sdateInput.value.trim() : "";
        const stime = stimeInput ? stimeInput.value.trim() : "00:00";
        let scheduledAt = 0;
        if (sdate) {
            const parsedTs = parseTaipeiDateTimeMs(sdate, stime || "00:00");
            if (parsedTs !== null) {
                scheduledAt = parsedTs;
                scheduledLetterLabel = formatTaipeiDateTimeParts(parsedTs).label;
            }
        }
        insertItemBeforeRoomConfig(allData[key], createLetterItem(letterMsg, { title: letterTitle, scheduledAt }));
        if (letterInput) letterInput.value = "";
        if (titleInput) titleInput.value = "";
        if (sdateInput) sdateInput.value = "";
        if (stimeInput) stimeInput.value = "00:00";
        try { localStorage.removeItem(ADMIN_LETTER_DRAFT_KEY); } catch (_) { }
    }

    if (uploadedBase64Images.length > 0) {
        if (uploadedBase64Images.some(img => img === null)) {
            alert("⏳ 照片還在陸續上傳中，請稍等全部顯示「✅」後再按儲存！");
            return;
        }
        if (uploadedBase64Images.some(img => img === "__UPLOAD_FAILED__")) {
            alert("⚠️ 有照片上傳失敗，請重新選擇照片後再儲存，避免玩家看不到照片！");
            return;
        }
        // 文件上傳模式：讀取每張照片配獨立的留言輸入框
        const perPhotoItems = document.querySelectorAll(".admin-per-photo-msg");
        uploadedBase64Images.forEach((img, i) => {
            const msgEl = perPhotoItems[i];
            const msg = msgEl ? msgEl.value.trim() : "";
            allData[key].push({ img, text: msg });
        });
        saveMemoriesData(allData);

        document.getElementById("admin-photo-file").value = "";
        uploadedBase64Images = [];
        document.getElementById("admin-photo-preview").innerHTML = "";

        alert(`✨ 成功儲存內容給「${key}」！已自動同步至雲端 ☁️`);
        showToast(`✨ 已成功儲存「${key}」房號的內容並同步至雲端！`);
    } else if (url) {
        // URL 模式：單張照片 + 留言
        allData[key].push({ img: url, text: urlMsg });
        saveMemoriesData(allData);

        if (urlInput) urlInput.value = "";
        if (msgInput) msgInput.value = "";
        const urlMsgLabel = document.getElementById("admin-url-msg-label");
        const urlMsgInputEl = document.getElementById("admin-message-input");
        if (urlMsgLabel) urlMsgLabel.style.display = "none";
        if (urlMsgInputEl) urlMsgInputEl.style.display = "none";

        alert(`✨ 成功儲存內容給「${key}」！已自動同步至雲端 ☁️`);
        showToast(`✨ 已成功儲存「${key}」房號的內容並同步至雲端！`);
    } else if (letterMsg) {
        // 單純寫信模式
        saveMemoriesData(allData);
        if (scheduledLetterLabel) {
            alert(`⏳ 已預約於 ${scheduledLetterLabel}（台灣時間）自動寄給「${key}」！\n時間到之前玩家不會看到，時間一到將自動出現並亮紅點。`);
            showToast(`⏳ 已預約於 ${scheduledLetterLabel} 自動寄給「${key}」`);
        } else {
            alert(`✨ 成功寄出一封信給「${key}」！已自動同步至雲端 ☁️`);
            showToast(`✨ 已成功寄信給「${key}」並同步至雲端！`);
        }
    } else {
        alert("請上傳至少一張圖片、貼上圖片網址，或撰寫信件！");
        return;
    }

    renderAdminSavedList();
}

function clearAdminKeyData() {
    const keyInput = document.getElementById("admin-key-input");
    const key = (keyInput ? keyInput.value : "").trim().toLowerCase();
    if (!key) {
        alert("請輸入要清空的密語/房號！");
        return;
    }
    if (confirm(`確定要清空密語「${key}」的所有照片嗎？`)) {
        window.deleteAdminKey(key);
        alert(`已清空「${key}」的資料！`);
    }
}

document.addEventListener('DOMContentLoaded', () => {

    // Secret & Admin Event Listeners
    const secretBack = document.getElementById("secret-back-button");
    if (secretBack) secretBack.addEventListener("click", () => showScreen("home"));

    const secretToAdmin = document.getElementById("secret-to-admin-button");
    if (secretToAdmin) secretToAdmin.addEventListener("click", checkAdminAuthAndOpen);

    const secretAdminTrigger = document.getElementById("secret-admin-trigger");
    if (secretAdminTrigger) secretAdminTrigger.addEventListener("click", checkAdminAuthAndOpen);

    const adminAuthSubmit = document.getElementById("admin-auth-submit");
    if (adminAuthSubmit) {
        adminAuthSubmit.addEventListener("click", () => submitAdminAuth());
    }

    const adminAuthCancel = document.getElementById("admin-auth-cancel");
    if (adminAuthCancel) {
        adminAuthCancel.addEventListener("click", closeAdminAuthModal);
    }

    const adminPwdInput = document.getElementById("admin-password-input");
    if (adminPwdInput) {
        adminPwdInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                submitAdminAuth();
            }
        });
    }

    const copyQuizVersionLink = async (filename, label) => {
        const quizUrl = new URL(filename, window.location.href).href;
        try {
            await navigator.clipboard.writeText(quizUrl);
            showToast(`🔗 已複製「${label}」心測連結！`);
        } catch (e) {
            const ta = document.createElement("textarea");
            ta.value = quizUrl;
            ta.style.position = "fixed";
            ta.style.left = "-9999px";
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            ta.remove();
            showToast(`🔗 已複製「${label}」心測連結！`);
        }
    };

    const adminCopy3m3fBtn = document.getElementById("admin-copy-3m3f-link");
    if (adminCopy3m3fBtn) {
        adminCopy3m3fBtn.addEventListener("click", () => copyQuizVersionLink("3m3f.html", "3男3女版"));
    }

    const adminCopy2m4fBtn = document.getElementById("admin-copy-2m4f-link");
    if (adminCopy2m4fBtn) {
        adminCopy2m4fBtn.addEventListener("click", () => copyQuizVersionLink("2m4f.html", "2男4女版"));
    }

    const adminLockButton = document.getElementById("admin-lock-button");
    if (adminLockButton) {
        adminLockButton.addEventListener("click", () => {
            try {
                localStorage.removeItem(ADMIN_AUTH_KEY);
            } catch (e) { }
            showToast("🔒 已鎖定後台，下次需重新輸入密碼");
        });
    }

    // 跨裝置同步全自動，相關按鈕已移除

    // 後台搜尋輸入監聽
    const adminSearchInput = document.getElementById("admin-search-input");
    if (adminSearchInput) {
        adminSearchInput.addEventListener("input", (e) => {
            renderAdminSavedList(e.target.value.trim());
        });
    }

    // 頂部寫信框草稿自動暫存
    const adminLetterInput = document.getElementById("admin-letter-input");
    if (adminLetterInput) {
        adminLetterInput.addEventListener("input", (e) => {
            try {
                if (e.target.value) localStorage.setItem(ADMIN_LETTER_DRAFT_KEY, e.target.value);
                else localStorage.removeItem(ADMIN_LETTER_DRAFT_KEY);
            } catch (_) { }
        });
    }

    // 結果海報按鈕監聽
    const posterBtn = document.getElementById("poster-button");
    if (posterBtn) {
        posterBtn.addEventListener("click", generateResultPoster);
    }

    const posterCloseBtn = document.getElementById("poster-close-btn");
    if (posterCloseBtn) {
        posterCloseBtn.addEventListener("click", () => {
            const modal = document.getElementById("poster-modal");
            if (modal) modal.classList.add("hidden");
        });
    }

    const posterDownloadBtn = document.getElementById("poster-download-btn");
    if (posterDownloadBtn) {
        posterDownloadBtn.addEventListener("click", () => {
            const canvas = document.getElementById("poster-canvas");
            if (!canvas) return;
            const a = document.createElement("a");
            a.href = canvas.toDataURL("image/png");
            a.download = `向生而死_測驗結果海報_${new Date().toISOString().slice(0, 10)}.png`;
            a.click();
        });
    }

    // 按鈕通用紙張音效
    document.querySelectorAll(".primary-button, .secondary-button").forEach(btn => {
        btn.addEventListener("click", () => playPaperSFX());
    });

    const secretKeySubmit = document.getElementById("secret-key-submit");
    const secretKeyInput = document.getElementById("secret-key-input");

    const handleSecretKeySubmit = () => {
        const key = secretKeyInput ? secretKeyInput.value.trim() : "";
        const modal = document.getElementById("secret-key-modal");
        if (modal) modal.classList.add("hidden");

        if (key.includes("游泉") || key.toLowerCase() === "admin") {
            checkAdminAuthAndOpen();
        } else {
            openSecretPanScreen(key);
        }
    };

    if (secretKeySubmit) secretKeySubmit.addEventListener("click", handleSecretKeySubmit);
    if (secretKeyInput) {
        secretKeyInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                handleSecretKeySubmit();
            }
        });
    }

    const secretKeyCancel = document.getElementById("secret-key-cancel");
    if (secretKeyCancel) secretKeyCancel.addEventListener("click", () => {
        const modal = document.getElementById("secret-key-modal");
        if (modal) modal.classList.add("hidden");
    });

    const adminClose = document.getElementById("admin-close-button");
    if (adminClose) adminClose.addEventListener("click", closeYouquanAdminModal);

    const adminSave = document.getElementById("admin-save-button");
    if (adminSave) adminSave.addEventListener("click", saveAdminMemory);

    const adminClear = document.getElementById("admin-clear-button");
    if (adminClear) adminClear.addEventListener("click", clearAdminKeyData);

    const adminPhotoFile = document.getElementById("admin-photo-file");
    if (adminPhotoFile) adminPhotoFile.addEventListener("change", handleAdminPhotoUpload);

    // 問候彈窗關閉
    const greetingClose = document.getElementById("greeting-close");
    if (greetingClose) greetingClose.addEventListener("click", () => {
        const modal = document.getElementById("greeting-modal");
        if (modal) modal.classList.add("hidden");
    });

    // URL 輸入時顯示留言欄
    const adminPhotoUrl = document.getElementById("admin-photo-url");
    if (adminPhotoUrl) adminPhotoUrl.addEventListener("input", () => {
        const hasUrl = adminPhotoUrl.value.trim().length > 0;
        const urlMsgLabel = document.getElementById("admin-url-msg-label");
        const urlMsgInput = document.getElementById("admin-message-input");
        if (urlMsgLabel) urlMsgLabel.style.display = hasUrl ? "" : "none";
        if (urlMsgInput) urlMsgInput.style.display = hasUrl ? "" : "none";
    });

    // 照片放大瀏覽 Lightbox 關閉監聽
    const lightboxModal = document.getElementById("photo-lightbox-modal");
    if (lightboxModal) {
        lightboxModal.addEventListener("click", (e) => {
            if (e.target === lightboxModal) closePhotoLightbox();
        });
    }
    const lightboxClose = document.getElementById("lightbox-close");
    if (lightboxClose) {
        lightboxClose.addEventListener("click", closePhotoLightbox);
    }

});

let currentResultData = null;

function drawCoverImage(ctx, img, x, y, w, h, r = 12) {
    ctx.save();
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
    ctx.clip();

    if (img && img.complete && img.naturalWidth !== 0) {
        const imgAspect = img.naturalWidth / img.naturalHeight;
        const targetAspect = w / h;
        let renderW, renderH, offsetX, offsetY;

        if (imgAspect > targetAspect) {
            renderH = h;
            renderW = h * imgAspect;
            offsetX = x - (renderW - w) / 2;
            offsetY = y;
        } else {
            renderW = w;
            renderH = w / imgAspect;
            offsetX = x;
            offsetY = y - (renderH - h) / 2;
        }
        ctx.drawImage(img, offsetX, offsetY, renderW, renderH);
    } else {
        ctx.fillStyle = "#261618";
        ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
}

async function generateResultPoster() {
    if (!currentResultData) {
        alert("尚未取得測驗結果！");
        return;
    }

    const canvas = document.getElementById("poster-canvas");
    const imgEl = document.getElementById("poster-img");
    const modal = document.getElementById("poster-modal");
    if (!canvas || !imgEl || !modal) return;

    showToast("✨ 正在繪製您的專屬測驗海報…");

    const ctx = canvas.getContext("2d");
    const W = 1000;
    const H = 1500;
    canvas.width = W;
    canvas.height = H;

    // 1. Rich Atmospheric Background Gradient
    const bgGrad = ctx.createRadialGradient(W / 2, H * 0.4, 100, W / 2, H / 2, W * 0.8);
    bgGrad.addColorStop(0, "#32161b");
    bgGrad.addColorStop(0.5, "#200d10");
    bgGrad.addColorStop(1, "#0f0507");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle Gold Border Lines
    ctx.strokeStyle = "rgba(197, 160, 89, 0.45)";
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, W - 72, H - 72);

    ctx.strokeStyle = "rgba(197, 160, 89, 0.2)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(46, 46, W - 92, H - 92);

    // Corner Ornaments
    ctx.fillStyle = "rgba(197, 160, 89, 0.7)";
    ctx.font = "24px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("⚜", 54, 76);
    ctx.textAlign = "right";
    ctx.fillText("⚜", W - 54, 76);
    ctx.fillText("⚜", W - 54, H - 54);
    ctx.textAlign = "left";
    ctx.fillText("⚜", 54, H - 54);

    // Header Title
    ctx.textAlign = "center";
    ctx.fillStyle = "#d4af37";
    ctx.font = "bold 38px 'LXGW WenKai TC', 'Noto Serif TC', serif";
    ctx.fillText("「 向 生 而 死 」 劇 本 心 理 測 驗", W / 2, 105);

    ctx.fillStyle = "rgba(255, 248, 238, 0.65)";
    ctx.font = "20px 'LXGW WenKai TC', sans-serif";
    ctx.fillText(`LINE 暱稱：${currentResultData.lineNickname}   ｜   遊玩時間：${currentResultData.playDate}`, W / 2, 148);

    // Main Card Frame (Dark Vintage Parchment Card)
    const cardY = 185;
    const cardW = 840;
    const cardH = 1180;
    const cardX = (W - cardW) / 2;

    // Card Shadow
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 15;

    ctx.fillStyle = "#fffbf5";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(cardX, cardY, cardW, cardH, 20);
    else ctx.rect(cardX, cardY, cardW, cardH);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = "rgba(182, 139, 74, 0.4)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Load Character Avatar
    const avatarImg = new Image();
    avatarImg.crossOrigin = "anonymous";
    avatarImg.src = currentResultData.characterImage;
    await new Promise((resolve) => {
        avatarImg.onload = resolve;
        avatarImg.onerror = resolve;
    });

    // Character Image Frame inside Card
    const imgW = 760;
    const imgH = 520;
    const imgX = (W - imgW) / 2;
    const imgY = cardY + 40;

    // Draw Image Border & Frame
    ctx.fillStyle = "#15090b";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(imgX - 4, imgY - 4, imgW + 8, imgH + 8, 14);
    else ctx.rect(imgX - 4, imgY - 4, imgW + 8, imgH + 8);
    ctx.fill();

    drawCoverImage(ctx, avatarImg, imgX, imgY, imgW, imgH, 12);

    // Character Name & Label
    const textCenterY = imgY + imgH + 45;
    ctx.textAlign = "center";
    ctx.fillStyle = "#8c2838";
    ctx.font = "bold 20px 'LXGW WenKai TC', sans-serif";
    ctx.fillText("✦ 最 契 合 角 色 ✦", W / 2, textCenterY);

    ctx.fillStyle = "#1c1113";
    ctx.font = "bold 58px 'LXGW WenKai TC', 'Noto Serif TC', serif";
    ctx.fillText(currentResultData.characterName, W / 2, textCenterY + 65);

    // Match Badge Pill
    const badgeW = 260;
    const badgeH = 46;
    const badgeX = (W - badgeW) / 2;
    const badgeY = textCenterY + 88;

    const badgeGrad = ctx.createLinearGradient(badgeX, 0, badgeX + badgeW, 0);
    badgeGrad.addColorStop(0, "#8c2838");
    badgeGrad.addColorStop(1, "#5c1522");
    ctx.fillStyle = badgeGrad;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 23);
    else ctx.rect(badgeX, badgeY, badgeW, badgeH);
    ctx.fill();

    ctx.fillStyle = "#fdfbf7";
    ctx.font = "bold 22px 'LXGW WenKai TC', sans-serif";
    ctx.fillText(`相 性 匹 配 度  ${currentResultData.matchPercent}%`, W / 2, badgeY + 31);

    // Decorative Divider Line
    ctx.fillStyle = "rgba(140, 40, 56, 0.25)";
    ctx.fillRect(cardX + 60, badgeY + 68, cardW - 120, 1.5);

    // Quote Box
    ctx.fillStyle = "#2c1c1e";
    ctx.font = "26px 'LXGW WenKai TC', 'Klee One', serif";
    const quoteLines = (currentResultData.resultText || "").split("\n");
    const quoteStartY = badgeY + 115;
    quoteLines.forEach((line, i) => {
        ctx.fillText(line, W / 2, quoteStartY + i * 42);
    });

    // Branding Footer
    ctx.fillStyle = "rgba(255, 248, 238, 0.7)";
    ctx.font = "20px 'LXGW WenKai TC', sans-serif";
    ctx.fillText("游 泉 與 畔 · 宿 命 記 憶 牆 獨 家 呈 獻", W / 2, H - 65);

    imgEl.src = canvas.toDataURL("image/png");
    modal.classList.remove("hidden");
}

// 玩家信件功能邏輯（支援同房號多封信統一收納於一封信封，點開切換閱讀與回信）
let currentOpenedLetterRoomKey = "";
let currentOpenedLetterOrder = 0; // 在該房號所有信件中的第幾封 (0-based)
let currentOpenedLetterId = null;

function getRoomLetters(allData, roomKey, includeScheduled = isYouquanAdminMode) {
    const list = allData[roomKey] || [];
    return list.filter(item => {
        if (isDefaultSampleCard(item) || item.type !== "letter") return false;
        if (!includeScheduled && !isLetterVisibleToPlayer(item)) return false;
        return true;
    });
}

function refreshEnvelopeCardBadge(roomKey) {
    updateSecretRoomHotspotBadges(roomKey);
    const envelopeCard = document.getElementById("room-envelope-card");
    if (!envelopeCard) return;
    const allData = getMemoriesData();
    const letters = getRoomLetters(allData, roomKey);
    const totalLetters = letters.length;
    const unreadCount = letters.filter(l => !l.opened).length;
    const repliedCount = letters.filter(l => (l.reply || "").trim().length > 0).length;

    const wrap = envelopeCard.querySelector(".letter-envelope-wrap");
    if (wrap) {
        const existingDot = wrap.querySelector(".letter-unread-dot");
        if (unreadCount > 0) {
            if (existingDot) {
                existingDot.textContent = String(unreadCount);
            } else {
                const dot = document.createElement("span");
                dot.className = "letter-unread-dot";
                dot.textContent = String(unreadCount);
                wrap.appendChild(dot);
            }
        } else if (existingDot) {
            existingDot.remove();
        }
    }

    const statusEl = document.getElementById("room-envelope-status");
    if (statusEl) {
        if (unreadCount > 0) {
            statusEl.innerHTML = `<div class="letter-status-new">🔴 有 ${unreadCount} 封未讀新信</div>`;
        } else if (repliedCount === totalLetters && totalLetters > 0) {
            statusEl.innerHTML = `<div style="font-size:12px;color:green;margin-top:5px;">✅ ${totalLetters > 1 ? "全部已回信" : "已回信"}</div>`;
        } else if (repliedCount > 0) {
            statusEl.innerHTML = `<div style="font-size:12px;color:green;margin-top:5px;">✅ 已回信 ${repliedCount}/${totalLetters} 封</div>`;
        } else {
            statusEl.innerHTML = "";
        }
    }
}

function renderPlayerLetterTabs(roomKey, letters, activeOrder) {
    const tabsEl = document.getElementById("player-letter-tabs");
    if (!tabsEl) return;

    if (letters.length <= 1) {
        tabsEl.classList.add("hidden");
        tabsEl.innerHTML = "";
        return;
    }

    tabsEl.classList.remove("hidden");
    tabsEl.innerHTML = letters.map((letter, idx) => {
        const isActive = idx === activeOrder;
        const isUnread = !letter.opened;
        const hasReply = (letter.reply || "").trim().length > 0;
        return `
            <button type="button"
                    class="letter-tab-btn ${isActive ? "active" : ""}"
                    onclick="selectPlayerLetter(${idx})">
                <span>第 ${idx + 1} 封${letter.title ? `・${escapeHtml(letter.title)}` : ""}</span>
                ${isUnread ? `<span class="letter-tab-dot" title="未讀新信"></span>` : ""}
                ${hasReply ? `<span class="letter-tab-replied" title="已回信">✓</span>` : ""}
            </button>
        `;
    }).join("");
}

window.selectPlayerLetter = function (orderIdx) {
    const roomKey = currentOpenedLetterRoomKey;
    if (!roomKey) return;
    const allData = getMemoriesData();
    const letters = getRoomLetters(allData, roomKey);
    if (!letters.length) return;

    const safeIdx = Math.max(0, Math.min(orderIdx, letters.length - 1));
    const item = letters[safeIdx];
    currentOpenedLetterOrder = safeIdx;
    currentOpenedLetterId = item.id || null;

    document.getElementById("player-letter-content").textContent = item.text || "";
    document.getElementById("player-letter-reply").value = item.reply || "";

    // 若是普通玩家（非後台預覽）第一次打開這封信，標記已讀並通知游泉
    if (!item.opened && !isYouquanAdminMode) {
        item.opened = true;
        saveMemoriesData(allData, true, false);
        refreshEnvelopeCardBadge(roomKey);

        if (CLOUD_SYNC_ENDPOINT) {
            fetch(CLOUD_SYNC_ENDPOINT, {
                method: "POST",
                mode: "no-cors",
                headers: { "Content-Type": "text/plain;charset=utf-8" },
                body: JSON.stringify({
                    _action: "notify_email",
                    subject: `【向生而死】畔打開了第 ${safeIdx + 1} 封信！`,
                    message: `房號 [${roomKey}] 的畔，剛剛打開了您寫的第 ${safeIdx + 1} 封信。`
                })
            }).catch(e => console.error(e));
        }
    }

    renderPlayerLetterTabs(roomKey, letters, safeIdx);
};

window.openPlayerLetterModal = function (roomKey, preferredOrder) {
    const allData = getMemoriesData();
    const resolvedKey = allData[roomKey]
        ? roomKey
        : Object.keys(allData).find(k => k.toLowerCase() === String(roomKey || "").toLowerCase());
    if (!resolvedKey) return;

    const letters = getRoomLetters(allData, resolvedKey);
    if (!letters.length) return;

    currentOpenedLetterRoomKey = resolvedKey;

    // 預設選中第一封「未讀」的新信；若全部已讀，則選中最新一封
    let targetOrder = typeof preferredOrder === "number" ? preferredOrder : -1;
    if (targetOrder < 0 || targetOrder >= letters.length) {
        const firstUnread = letters.findIndex(l => !l.opened);
        targetOrder = firstUnread !== -1 ? firstUnread : letters.length - 1;
    }

    document.getElementById("player-letter-modal").classList.remove("hidden");
    window.selectPlayerLetter(targetOrder);
};

document.addEventListener("DOMContentLoaded", () => {
    const letterClose = document.getElementById("player-letter-close");
    if (letterClose) {
        letterClose.addEventListener("click", () => {
            document.getElementById("player-letter-modal").classList.add("hidden");
            if (currentOpenedLetterRoomKey) {
                refreshEnvelopeCardBadge(currentOpenedLetterRoomKey);
            }
        });
    }

    const letterSubmit = document.getElementById("player-letter-submit");
    if (letterSubmit) {
        letterSubmit.addEventListener("click", async () => {
            const reply = document.getElementById("player-letter-reply").value.trim();
            if (!reply) {
                alert("請先填寫回信內容唷！");
                return;
            }

            // 小寫轉成小寫後在 allData 裡搜尋匹配的實際 key
            const rawKey = currentOpenedLetterRoomKey
                || (typeof activeSecretKey !== "undefined" && activeSecretKey ? activeSecretKey : "")
                || (document.getElementById("secret-key-input")?.value?.trim() || "");
            const allData = getMemoriesData();

            // 送出前先從雲端拉最新完整資料，避免用手機舊 localStorage 覆蓋電腦新增內容
            if (CLOUD_SYNC_ENDPOINT) {
                try {
                    const syncRes = await fetch(CLOUD_SYNC_ENDPOINT + "?_action=get_memories&t=" + Date.now(), { cache: "no-store" });
                    if (syncRes.ok) {
                        const cloudData = await syncRes.json();
                        if (cloudData && typeof cloudData === "object" && Object.keys(cloudData).length > 0) {
                            const merged = mergeMemoriesDeep(allData, cloudData);
                            Object.assign(allData, merged);
                        }
                    }
                } catch (e) { console.warn("送出前同步失敗，使用本地資料", e); }
            }

            const key = Object.keys(allData).find(k => k.toLowerCase() === rawKey.toLowerCase()) || rawKey;
            const letters = getRoomLetters(allData, key);

            let letterObj = currentOpenedLetterId
                ? letters.find(item => item.id === currentOpenedLetterId)
                : null;
            if (!letterObj) {
                letterObj = letters[currentOpenedLetterOrder] || letters[0];
            }

            const letterNum = letterObj ? (letters.indexOf(letterObj) + 1) : 1;

            if (key && letterObj) {
                letterObj.reply = reply;
                letterObj.opened = true;

                // 先存本地
                saveMemoriesData(allData, false);

                // 推送到雲端，確保 reply 寫入對應的那封信
                if (CLOUD_SYNC_ENDPOINT) {
                    const cloudPayload = stripBase64ForCloud(allData);
                    fetch(CLOUD_SYNC_ENDPOINT, {
                        method: "POST",
                        mode: "no-cors",
                        headers: { "Content-Type": "text/plain;charset=utf-8" },
                        body: JSON.stringify({ _action: "save_memories", data: cloudPayload })
                    }).catch(e => console.error("推送失敗", e));

                    // 延遲通知信件，避免跟 save_memories 同時打 API 造成 GAS 發生 race condition 或阻擋
                    setTimeout(() => {
                        fetch(CLOUD_SYNC_ENDPOINT, {
                            method: "POST",
                            mode: "no-cors",
                            headers: { "Content-Type": "text/plain;charset=utf-8" },
                            body: JSON.stringify({
                                _action: "notify_email",
                                subject: `【向生而死】畔回覆了第 ${letterNum} 封信！`,
                                message: `房號 [${key}] 的畔回覆了您的第 ${letterNum} 封信！\n\n【回信內容】：\n${reply}`
                            })
                        }).catch(e => console.error(e));
                    }, 1500);
                }

                alert(`第 ${letterNum} 封信的回信已經成功寄出給游泉囉！`);
                renderPlayerLetterTabs(key, letters, letterNum - 1);
                refreshEnvelopeCardBadge(key);
                document.getElementById("player-letter-modal").classList.add("hidden");
            } else {
                console.error("回信失敗 - key:", key, "order:", currentOpenedLetterOrder, "data:", allData[key]);
                alert("出了點小問題，請嘗試關閉信件視窗再重新打開一次！");
            }
        });
    }
});

// ═══════════════════════════════════════════════════════════════
// 節日自動寄信排程管理介面（游泉後台）
// ═══════════════════════════════════════════════════════════════

function getTomorrowTaipeiDateStr() {
    const t = getTaipeiDateParts(Date.now() + 86400000);
    return `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
}

function escapeAttr(val) {
    return String(val ?? "")
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

function readHolidaySchedulesFromDom(baseSchedules) {
    const list = cloneJson(baseSchedules || []);
    list.forEach((sched, idx) => {
        const card = document.getElementById(`holiday-card-${idx}`);
        if (!card) return;
        const enabledEl = document.getElementById(`holiday-enabled-${idx}`);
        const titleEl = document.getElementById(`holiday-title-${idx}`);
        const dateEl = document.getElementById(`holiday-date-${idx}`);
        const timeEl = document.getElementById(`holiday-time-${idx}`);
        const repeatEl = document.getElementById(`holiday-repeat-${idx}`);
        const maleEl = document.getElementById(`holiday-male-${idx}`);
        const femaleEl = document.getElementById(`holiday-female-${idx}`);
        const modeEl = document.getElementById(`holiday-target-mode-${idx}`);
        const extraEl = document.getElementById(`holiday-target-extra-${idx}`);
        if (enabledEl) sched.enabled = Boolean(enabledEl.checked);
        if (titleEl) sched.title = titleEl.value.trim() || "節日祝福";
        if (dateEl && /^\d{4}-\d{2}-\d{2}$/.test(dateEl.value.trim())) sched.sendDate = dateEl.value.trim();
        if (timeEl && /^\d{1,2}:\d{2}$/.test(timeEl.value.trim())) sched.sendTime = timeEl.value.trim();
        if (repeatEl) sched.repeatYearly = Boolean(repeatEl.checked);
        if (maleEl) sched.textMale = maleEl.value;
        if (femaleEl) sched.textFemale = femaleEl.value;
        if (modeEl) sched.targetMode = modeEl.value === "all" ? "all" : "selected";
        const checkedRooms = Array.from(card.querySelectorAll(`.holiday-target-room-cb[data-idx="${idx}"]:checked`))
            .map(el => String(el.value || "").trim().toLowerCase())
            .filter(Boolean);
        const extraRooms = extraEl
            ? String(extraEl.value || "")
                .split(/[,，\s]+/)
                .map(s => s.trim().toLowerCase())
                .filter(Boolean)
            : [];
        if (modeEl || extraEl || card.querySelector(`.holiday-target-room-cb[data-idx="${idx}"]`)) {
            sched.targetRooms = Array.from(new Set([...checkedRooms, ...extraRooms]));
        }
    });
    return list;
}

window.renderAdminHolidaySection = function () {
    const listEl = document.getElementById("admin-holiday-list");
    const badgeEl = document.getElementById("admin-holiday-summary-badge");
    if (!listEl) return;

    const allData = getMemoriesData();
    const allRoomKeys = Object.keys(allData).filter(k => k !== SYSTEM_CONFIG_KEY);
    const allRoomKeySet = new Set(allRoomKeys.map(k => k.toLowerCase()));
    const schedules = getHolidaySchedules(allData);
    const enabledCount = schedules.filter(s => s && s.enabled).length;

    let nearest = null;
    schedules.forEach(s => {
        const next = getNextOccurrenceInfo(s);
        if (next && (!nearest || next.ts < nearest.ts)) {
            nearest = { title: s.title || "節日", date: next.date, ts: next.ts };
        }
    });

    if (badgeEl) {
        badgeEl.textContent = enabledCount === 0
            ? "已啟用 0 項（點開可勾選房號與編輯範本）"
            : (nearest
                ? `已啟用 ${enabledCount} 項・最近：${nearest.title} (${nearest.date})`
                : `已啟用 ${enabledCount} 項`);
    }

    if (schedules.length === 0) {
        listEl.innerHTML = `<p style="font-size:13px;color:var(--muted);text-align:center;margin:8px 0;">尚未建立任何節日自動寄信排程，點擊「➕ 新增節日排程」開始設定。</p>`;
        return;
    }

    listEl.innerHTML = schedules.map((s, idx) => {
        const nextInfo = getNextOccurrenceInfo(s);
        const targetMode = s.targetMode === "all" ? "all" : "selected";
        const targetRooms = Array.isArray(s.targetRooms) ? s.targetRooms.map(r => String(r || "").trim().toLowerCase()).filter(Boolean) : [];
        const targetSet = new Set(targetRooms);
        const extraRooms = targetRooms.filter(r => !allRoomKeySet.has(r));
        const nextText = s.enabled
            ? (nextInfo ? `下次寄送：${nextInfo.date} ${s.sendTime || "00:00"}（台灣時間）` : "已過期（未設每年重複）")
            : "已停用（範本待命）";
        const maleVal = (s.textMale || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const femaleVal = (s.textFemale || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

        const roomChipsHtml = allRoomKeys.length > 0
            ? allRoomKeys.map(rk => {
                const cfg = getRoomConfig(allData[rk]);
                const gLabel = cfg.youquanGender === "M" ? "男游泉" : "女游泉";
                const checked = targetSet.has(rk.toLowerCase());
                return `
                    <label class="holiday-room-chip">
                        <input type="checkbox" class="holiday-target-room-cb" data-idx="${idx}" value="${escapeAttr(rk)}" ${checked ? "checked" : ""} />
                        <span><strong>${escapeHtml(rk)}</strong>（${escapeHtml(cfg.playerName)}・${gLabel}）</span>
                    </label>
                `;
            }).join("")
            : `<span style="font-size:12px;color:var(--muted);">目前尚無已建立的房號，可直接在下方輸入房號。</span>`;

        return `
            <div class="holiday-card ${s.enabled ? "" : "is-disabled"}" id="holiday-card-${idx}">
                <div class="holiday-card-head">
                    <label class="holiday-toggle-label">
                        <input id="holiday-enabled-${idx}" type="checkbox" ${s.enabled ? "checked" : ""} onchange="toggleHolidaySchedule(${idx}, this.checked)" />
                        <span class="holiday-card-title-text">${escapeHtml(s.title || "未命名節日")}</span>
                    </label>
                    <span class="holiday-next-pill">${escapeHtml(nextText)}</span>
                </div>

                <div class="holiday-card-grid">
                    <label class="holiday-field">
                        <span>節日名稱</span>
                        <input id="holiday-title-${idx}" type="text" value="${escapeAttr(s.title || "")}" placeholder="例如：聖誕節、七夕" />
                    </label>
                    <label class="holiday-field">
                        <span>寄送日期</span>
                        <input id="holiday-date-${idx}" type="date" value="${escapeAttr(s.sendDate || "")}" />
                    </label>
                    <label class="holiday-field">
                        <span>寄送時間（UTC+8）</span>
                        <input id="holiday-time-${idx}" type="time" value="${escapeAttr(s.sendTime || "00:00")}" />
                    </label>
                    <label class="holiday-field holiday-check-field">
                        <input id="holiday-repeat-${idx}" type="checkbox" ${s.repeatYearly !== false ? "checked" : ""} />
                        <span>每年重複</span>
                    </label>
                </div>

                <div class="holiday-target-box">
                    <div class="holiday-target-head">
                        <label class="holiday-field" style="flex-direction:row;align-items:center;gap:6px;">
                            <span>🎯 發送對象：</span>
                            <select id="holiday-target-mode-${idx}" onchange="setHolidayTargetMode(${idx}, this.value)">
                                <option value="selected" ${targetMode === "selected" ? "selected" : ""}>指定房號（推薦）</option>
                                <option value="all" ${targetMode === "all" ? "selected" : ""}>全部啟用自動收信的房號</option>
                            </select>
                        </label>
                        ${targetMode === "selected" ? `
                            <div style="display:flex;gap:5px;">
                                <button type="button" class="btn-sm" style="font-size:11px;padding:2px 7px;" onclick="toggleHolidayTargetRoomsAll(${idx}, true)">全選</button>
                                <button type="button" class="btn-sm" style="font-size:11px;padding:2px 7px;" onclick="toggleHolidayTargetRoomsAll(${idx}, false)">全不選</button>
                            </div>
                        ` : ""}
                    </div>
                    ${targetMode === "selected" ? `
                        <div class="holiday-room-chips">${roomChipsHtml}</div>
                        <label class="holiday-field" style="margin-top:6px;">
                            <span>額外指定房號（尚未建立也可用逗號分隔填入）</span>
                            <input id="holiday-target-extra-${idx}" type="text" value="${escapeAttr(extraRooms.join(", "))}" placeholder="例如：0116, 1227" />
                        </label>
                    ` : `<div style="font-size:11px;color:#6b5342;">將在時間到達時派發給所有勾選「自動收節日信」的房號。</div>`}
                </div>

                <div class="holiday-textareas">
                    <label class="holiday-field">
                        <span>男游泉版（稱對方妻子／親愛的，支援 <code>{name}</code> 替換暱稱）</span>
                        <textarea id="holiday-male-${idx}" class="modal-textarea" rows="5" placeholder="輸入男版游泉的節日祝福短文...">${maleVal}</textarea>
                    </label>
                    <label class="holiday-field">
                        <span>女游泉版（稱對方親愛的／我的愛人／寶寶，支援 <code>{name}</code> 替換暱稱）</span>
                        <textarea id="holiday-female-${idx}" class="modal-textarea" rows="5" placeholder="輸入女版游泉的節日祝福短文...">${femaleVal}</textarea>
                    </label>
                </div>

                <div class="holiday-card-actions">
                    <button type="button" class="btn-sm holiday-btn-primary" onclick="saveHolidaySchedule(${idx})">💾 儲存</button>
                    <button type="button" class="btn-sm" onclick="sendHolidayScheduleNow(${idx})">📨 立即群發</button>
                    <button type="button" class="btn-sm btn-sm-danger" onclick="deleteHolidaySchedule(${idx})">🗑️ 刪除</button>
                </div>
            </div>
        `;
    }).join("");
};

window.setHolidayTargetMode = function (idx, mode) {
    const allData = getMemoriesData();
    const schedules = readHolidaySchedulesFromDom(getHolidaySchedules(allData));
    if (!schedules[idx]) return;
    schedules[idx].targetMode = mode === "all" ? "all" : "selected";
    setHolidaySchedules(allData, schedules);
    saveMemoriesData(allData, true, false, true);
    renderAdminHolidaySection();
};

window.toggleHolidayTargetRoomsAll = function (idx, selectAll) {
    const card = document.getElementById(`holiday-card-${idx}`);
    if (!card) return;
    card.querySelectorAll(`.holiday-target-room-cb[data-idx="${idx}"]`).forEach(cb => {
        cb.checked = Boolean(selectAll);
    });
};

window.addHolidaySchedule = function () {
    const allData = getMemoriesData();
    const schedules = readHolidaySchedulesFromDom(getHolidaySchedules(allData));
    const newSched = {
        id: "holiday_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        title: "自訂節日",
        sendDate: getTomorrowTaipeiDateStr(),
        sendTime: "00:00",
        repeatYearly: true,
        enabled: false,
        targetMode: "selected",
        targetRooms: [],
        textMale: "親愛的{name}：\n\n（在這裡寫下男游泉想對妻子說的祝福短文）\n\n始終念著你的 游泉",
        textFemale: "親愛的{name}：\n\n（在這裡寫下女游泉想對親愛的／我的愛人／寶寶說的祝福短文）\n\n靜靜等著你的 游泉"
    };
    schedules.push(newSched);
    setHolidaySchedules(allData, schedules);
    saveMemoriesData(allData, true, false, true);

    const section = document.getElementById("admin-holiday-section");
    if (section) section.open = true;
    renderAdminHolidaySection();

    const newIdx = schedules.length - 1;
    const titleEl = document.getElementById(`holiday-title-${newIdx}`);
    if (titleEl) {
        titleEl.scrollIntoView({ behavior: "smooth", block: "center" });
        titleEl.focus();
        titleEl.select();
    }
    showToast("➕ 已新增節日排程，編輯後請記得按「儲存」");
};

window.saveHolidaySchedule = function (idx) {
    const allData = getMemoriesData();
    const schedules = readHolidaySchedulesFromDom(getHolidaySchedules(allData));
    setHolidaySchedules(allData, schedules);
    saveMemoriesData(allData, true, false, true);
    renderAdminHolidaySection();
    const title = (schedules[idx] && schedules[idx].title) ? schedules[idx].title : "節日排程";
    showToast(`💾 已儲存「${title}」並同步至雲端！`);
};

window.toggleHolidaySchedule = function (idx, enabled) {
    const allData = getMemoriesData();
    const schedules = readHolidaySchedulesFromDom(getHolidaySchedules(allData));
    if (!schedules[idx]) return;
    schedules[idx].enabled = Boolean(enabled);
    setHolidaySchedules(allData, schedules);
    saveMemoriesData(allData, true, false, true);
    renderAdminHolidaySection();
    showToast(`${enabled ? "✅ 已啟用" : "⏸️ 已停用"}「${schedules[idx].title || "節日排程"}」`);
};

window.deleteHolidaySchedule = function (idx) {
    const allData = getMemoriesData();
    const schedules = getHolidaySchedules(allData);
    const target = schedules[idx];
    if (!target) return;
    if (!confirm(`確定要刪除「${target.title || "此節日排程"}」嗎？（已派發至玩家房間的信件不會被刪除）`)) return;
    const synced = readHolidaySchedulesFromDom(schedules);
    synced.splice(idx, 1);
    setHolidaySchedules(allData, synced);
    saveMemoriesData(allData, true, false, true);
    renderAdminHolidaySection();
    showToast(`🗑️ 已刪除「${target.title || "節日排程"}」`);
};

window.runDueHolidayCheckManual = function () {
    const allData = getMemoriesData();
    const schedules = readHolidaySchedulesFromDom(getHolidaySchedules(allData));
    setHolidaySchedules(allData, schedules);
    const result = deliverDueHolidayLetters(allData);
    saveMemoriesData(allData, true, false, true);
    renderAdminHolidaySection();
    if (result.deliveredCount > 0) {
        renderAdminSavedList();
        showToast(`🎄 已補發 ${result.deliveredCount} 封到期節日信！`);
        alert(`已成功派發 ${result.deliveredCount} 封到期節日信至以下房間：\n${result.deliveredRooms.join("、")}`);
    } else {
        showToast("目前沒有需要補發的到期節日信");
        alert("目前所有已啟用且到期的節日信皆已派發（或尚未到達寄送日期）。");
    }
};

window.sendHolidayScheduleNow = function (idx) {
    const allData = getMemoriesData();
    const schedules = readHolidaySchedulesFromDom(getHolidaySchedules(allData));
    const schedule = schedules[idx];
    if (!schedule) return;

    setHolidaySchedules(allData, schedules);

    const { year: curYear } = getTaipeiDateParts(Date.now());
    const occDate = schedule.repeatYearly && /^\d{4}-\d{2}-\d{2}$/.test(schedule.sendDate || "")
        ? `${curYear}-${String(schedule.sendDate).slice(5)}`
        : (schedule.sendDate || getTomorrowTaipeiDateStr());
    const holidayKey = `${schedule.id}_${occDate}`;

    const eligibleRooms = Object.keys(allData).filter(roomKey => {
        if (!roomKey || roomKey === SYSTEM_CONFIG_KEY) return false;
        const cards = allData[roomKey];
        if (!Array.isArray(cards) || cards.length === 0) return false;
        if (!isRoomTargetedBySchedule(schedule, roomKey)) return false;
        const cfg = getRoomConfig(cards);
        if (!cfg.autoHolidayMail) return false;
        if (cfg.skippedHolidayKeys.includes(holidayKey)) return false;
        const alreadySent = cards.some(c => c && c.type === "letter" && c.holidayKey === holidayKey);
        return !alreadySent;
    });

    if (eligibleRooms.length === 0) {
        saveMemoriesData(allData, true, false, true);
        renderAdminHolidaySection();
        alert(`目前沒有符合條件且尚未收到「${schedule.title} (${occDate})」的房號！\n（請確認已勾選目標房號、未停用自動收信，且未曾刪除此封信）`);
        return;
    }

    if (!confirm(`確定要立即將「${schedule.title} (${occDate})」群發給以下 ${eligibleRooms.length} 個房間嗎？\n\n房間：${eligibleRooms.join("、")}\n\n（會自動套用各房設定的玩家暱稱與男／女版游泉內文）`)) {
        saveMemoriesData(allData, true, false, true);
        return;
    }

    const nowMs = Date.now();
    let count = 0;
    eligibleRooms.forEach(roomKey => {
        const cards = allData[roomKey];
        const cfg = getRoomConfig(cards);
        const text = renderHolidayLetterText(schedule, cfg).trim();
        if (!text) return;
        insertItemBeforeRoomConfig(cards, {
            type: "letter",
            id: `letter_${holidayKey}_${roomKey}`,
            holidayKey,
            title: schedule.title || "節日來信",
            text,
            reply: "",
            opened: false,
            autoSent: true,
            sentAt: nowMs
        });
        count += 1;
    });

    saveMemoriesData(allData, true, false, true);
    renderAdminHolidaySection();
    renderAdminSavedList();
    showToast(`📨 已成功群發「${schedule.title}」給 ${count} 個房間！`);
};

// ═══════════════════════════════════════════════════════════════
// 小黑屋互動房間（手繪復古房間場景、花束、黃銅思念鈴鐺、復古黑膠錄音機）
// ═══════════════════════════════════════════════════════════════

function formatDurationSec(sec) {
    const s = Math.max(0, Math.round(Number(sec || 0)));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
}

// Web Audio 黃銅手搖鈴鐺合成音效（清脆微柔、零外部音檔）
function playBrassBellSFX() {
    try {
        const ctx = getAudioContext();
        if (!ctx) return;
        if (ctx.state === "suspended") ctx.resume().catch(() => { });
        const now = ctx.currentTime;
        const partials = [
            { freq: 1180, amp: 0.16, dur: 1.4 },
            { freq: 2375, amp: 0.08, dur: 0.95 },
            { freq: 3560, amp: 0.045, dur: 0.65 },
            { freq: 4790, amp: 0.02, dur: 0.45 }
        ];
        partials.forEach((p, idx) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = idx === 0 ? "sine" : "triangle";
            osc.frequency.setValueAtTime(p.freq, now);
            g.gain.setValueAtTime(0.0001, now);
            g.gain.exponentialRampToValueAtTime(p.amp, now + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);
            osc.connect(g);
            g.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + p.dur + 0.05);
        });
    } catch (e) {
        console.warn("Bell SFX skipped:", e);
    }
}

// 復古錄音機／黑膠音效引擎：人聲微悶暖糊＋輕柔磁帶沙沙底噪＋極輕針尖細響
const _gasAudioCache = new Map();
const VintageVinylEngine = {
    _ctx: null,
    _voiceSource: null,
    _noiseSource: null,
    _masterGain: null,
    _progressTimer: null,
    _startedAt: 0,
    _duration: 0,
    _isPlaying: false,
    _activeKey: null,
    _onEndedCb: null,
    _onProgressCb: null,
    _noiseBuffer: null,
    _tapeCurve: null,

    _getCtx() {
        const ctx = getAudioContext();
        if (ctx && ctx.state === "suspended") ctx.resume().catch(() => { });
        return ctx;
    },

    _makeTapeCurve(k = 18) {
        if (this._tapeCurve) return this._tapeCurve;
        const n = 2048;
        const curve = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const x = (i * 2) / n - 1;
            curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
        }
        this._tapeCurve = curve;
        return curve;
    },

    _getNoiseBuffer(ctx) {
        if (this._noiseBuffer) return this._noiseBuffer;
        const len = Math.floor(ctx.sampleRate * 4);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        // 粉紅感溫潤底噪 + 稀疏極輕黑膠針尖塵粒細響
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.997 * b0 + white * 0.029;
            b1 = 0.985 * b1 + white * 0.032;
            b2 = 0.950 * b2 + white * 0.048;
            let sample = (b0 + b1 + b2 + white * 0.14) * 0.42;
            if (Math.random() < 0.00055) {
                sample += (Math.random() * 2 - 1) * 0.32;
            }
            data[i] = Math.max(-1, Math.min(1, sample));
        }
        this._noiseBuffer = buf;
        return buf;
    },

    stop() {
        if (this._progressTimer) {
            clearInterval(this._progressTimer);
            this._progressTimer = null;
        }
        const ctx = getAudioContext();
        const master = this._masterGain;
        const vSrc = this._voiceSource;
        const nSrc = this._noiseSource;
        this._voiceSource = null;
        this._noiseSource = null;
        this._masterGain = null;
        this._isPlaying = false;
        this._activeKey = null;

        if (master && ctx) {
            try {
                const t = ctx.currentTime;
                master.gain.cancelScheduledValues(t);
                master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), t);
                master.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
            } catch (_) { }
        }
        setTimeout(() => {
            try { if (vSrc) vSrc.stop(); } catch (_) { }
            try { if (nSrc) nSrc.stop(); } catch (_) { }
        }, 200);
    },

    async _playArrayBuffer(arrayBuffer, activeKey, onProgress, onEnded) {
        this.stop();
        // 播放語音唱片時暫停原本背景 BGM（純語音體驗）
        if (typeof bgm !== "undefined" && bgm && !bgm.paused) {
            try {
                bgm.pause();
                isBgmOn = false;
                if (typeof updateAudioButton === "function") updateAudioButton();
            } catch (_) { }
        }

        const ctx = this._getCtx();
        if (!ctx) throw new Error("此瀏覽器不支援音訊播放");

        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        const master = ctx.createGain();
        master.gain.setValueAtTime(0.95, ctx.currentTime);
        master.connect(ctx.destination);

        // 人聲復古濾鏡鏈：收高頻低頻、中頻略提、溫和類比飽和
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 280;
        hp.Q.value = 0.8;

        const peak = ctx.createBiquadFilter();
        peak.type = "peaking";
        peak.frequency.value = 1250;
        peak.Q.value = 1.1;
        peak.gain.value = 3.5;

        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 3300;
        lp.Q.value = 0.7;

        const shaper = ctx.createWaveShaper();
        shaper.curve = this._makeTapeCurve(18);
        shaper.oversample = "2x";

        const voiceGain = ctx.createGain();
        voiceGain.gain.value = 1.15;

        const vSrc = ctx.createBufferSource();
        vSrc.buffer = decoded;
        vSrc.connect(hp);
        hp.connect(peak);
        peak.connect(lp);
        lp.connect(shaper);
        shaper.connect(voiceGain);
        voiceGain.connect(master);

        // 沙沙磁帶底噪層（循環）
        const nFilter = ctx.createBiquadFilter();
        nFilter.type = "bandpass";
        nFilter.frequency.value = 2600;
        nFilter.Q.value = 0.65;

        const nGain = ctx.createGain();
        nGain.gain.value = 0.065;

        const nSrc = ctx.createBufferSource();
        nSrc.buffer = this._getNoiseBuffer(ctx);
        nSrc.loop = true;
        nSrc.connect(nFilter);
        nFilter.connect(nGain);
        nGain.connect(master);

        const leadIn = 0.35; // 唱針落下後的細微沙沙前奏
        const now = ctx.currentTime;
        nSrc.start(now);
        vSrc.start(now + leadIn);

        this._ctx = ctx;
        this._voiceSource = vSrc;
        this._noiseSource = nSrc;
        this._masterGain = master;
        this._startedAt = now + leadIn;
        this._duration = decoded.duration;
        this._isPlaying = true;
        this._activeKey = activeKey;
        this._onEndedCb = onEnded || null;
        this._onProgressCb = onProgress || null;

        this._progressTimer = setInterval(() => {
            if (!this._isPlaying) return;
            const elapsed = Math.max(0, Math.min(this._duration, ctx.currentTime - this._startedAt));
            if (typeof this._onProgressCb === "function") {
                this._onProgressCb(elapsed, this._duration);
            }
        }, 120);

        vSrc.onended = () => {
            if (this._voiceSource !== vSrc) return;
            const cb = this._onEndedCb;
            this.stop();
            if (typeof cb === "function") cb();
        };
    },

    async playBlobWithVintageEffect(blob, onProgress, onEnded) {
        const ab = await blob.arrayBuffer();
        return this._playArrayBuffer(ab, "blob_" + Date.now(), onProgress, onEnded);
    },

    async fetchAudioArrayBufferByFileId(fileId) {
        if (_gasAudioCache.has(fileId)) {
            return _gasAudioCache.get(fileId);
        }
        if (!CLOUD_SYNC_ENDPOINT) throw new Error("尚未設定雲端端點");
        const res = await fetch(`${CLOUD_SYNC_ENDPOINT}?_action=get_audio&id=${encodeURIComponent(fileId)}`, { cache: "force-cache" });
        if (!res.ok) throw new Error("語音載入失敗 (" + res.status + ")");
        const data = await res.json();
        if (!data || data.status !== "success" || !data.dataUrl) {
            throw new Error(data?.message || "無法讀取語音檔案");
        }
        const b64 = String(data.dataUrl).split(",")[1] || "";
        const binStr = atob(b64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        _gasAudioCache.set(fileId, bytes.buffer);
        return bytes.buffer;
    },

    async playVoiceTrackByFileId(fileId, onProgress, onEnded) {
        const ab = await this.fetchAudioArrayBufferByFileId(fileId);
        return this._playArrayBuffer(ab, fileId, onProgress, onEnded);
    }
};

// 動態建置與升級小黑屋房間主畫面與 3 個專屬互動彈窗（確保 4 個 HTML 頁完全一致）
let _roomUiInitialized = false;
function ensureSecretRoomUI() {
    const screenEl = document.getElementById("secret-pan-screen");
    if (!screenEl) return;

    let wallEl = document.getElementById("polaroid-wall");
    if (!document.getElementById("secret-room-stage")) {
        // 先暫存原本的返回按鈕與 #polaroid-wall，避免遺失綁定事件
        const existingBackBtn = document.getElementById("secret-back-button");
        const existingAdminBtn = document.getElementById("secret-to-admin-button");

        const shell = document.createElement("div");
        shell.className = "secret-room-shell";
        shell.innerHTML = `
            <div class="secret-room-topbar">
                <span class="secret-room-title" id="secret-admin-trigger-room">我們的家</span>
                <div class="secret-room-top-actions" id="secret-room-top-actions"></div>
            </div>
            <div id="secret-room-stage-wrap" class="secret-room-stage-wrap">
                <div id="secret-room-stage" class="secret-room-stage">
                    <img src="assets/secret_room_bg.jpg?v=20261220_170000" alt="我們的家" class="secret-room-bg-img" draggable="false" />
                    <div class="secret-room-veil"></div>
                    ${ROOM_HOTSPOTS.map(h => `
                        <button type="button"
                                class="room-hotspot room-hotspot-${h.id}"
                                id="room-hotspot-${h.id}"
                                style="left: ${h.left}%; top: ${h.top}%;"
                                onclick="handleSecretRoomHotspot('${h.id}')"
                                aria-label="${h.label}">
                            <span class="room-hotspot-icon">${h.icon}</span>
                            <span class="room-hotspot-label">${h.label}</span>
                            ${h.id === "bouquet" ? `<span id="room-hotspot-sub-bouquet" class="room-hotspot-sub"></span>` : ""}
                            ${h.id === "letter" ? `<span id="room-hotspot-letter-badge" class="room-hotspot-badge hidden"></span>` : ""}
                        </button>
                    `).join("")}
                    <div id="room-bell-toast" class="room-bell-toast hidden"></div>
                </div>
            </div>
        `;

        // 保留既有隱藏的按鈕並移動到頂欄
        const topActions = shell.querySelector("#secret-room-top-actions");
        if (existingAdminBtn) {
            existingAdminBtn.className = "room-top-btn";
            topActions.appendChild(existingAdminBtn);
        }
        if (existingBackBtn) {
            existingBackBtn.className = "room-top-btn";
            topActions.appendChild(existingBackBtn);
        }

        // 建立照片牆專屬彈窗，將原本的 #polaroid-wall 完整移入（100% 保留原有拖曳、排版、放大功能）
        let pwModal = document.getElementById("room-photowall-modal");
        if (!pwModal) {
            pwModal = document.createElement("div");
            pwModal.id = "room-photowall-modal";
            pwModal.className = "modal-overlay hidden room-photowall-overlay";
            pwModal.innerHTML = `
                <div class="room-modal-card room-photowall-card" onclick="event.stopPropagation()">
                    <div class="room-modal-head">
                        <h3>🖼️ 我們的回憶</h3>
                        <button type="button" class="lightbox-close-btn" style="position:static;" onclick="closeSecretRoomModal('room-photowall-modal')" aria-label="關閉">&times;</button>
                    </div>
                    <div class="room-photowall-scroll" id="room-photowall-scroll"></div>
                </div>
            `;
            pwModal.addEventListener("click", (e) => {
                if (e.target === pwModal) closeSecretRoomModal("room-photowall-modal");
            });
            document.body.appendChild(pwModal);
        }
        const pwScroll = pwModal.querySelector("#room-photowall-scroll");
        if (wallEl && pwScroll) {
            pwScroll.appendChild(wallEl);
        }

        // 清空並放入房間主畫面
        screenEl.innerHTML = "";
        screenEl.appendChild(shell);

        // 管理員入口仍可從房間標題點擊觸發（非管理員預覽時）
        const titleTrigger = shell.querySelector("#secret-admin-trigger-room");
        if (titleTrigger && !document.body.contains(document.getElementById("youquan-admin-modal"))) {
            titleTrigger.style.cursor = "pointer";
            titleTrigger.addEventListener("click", checkAdminAuthAndOpen);
        }
    }

    if (!_roomUiInitialized) {
        _roomUiInitialized = true;

        if (!document.getElementById("room-bouquet-modal")) {
            const bModal = document.createElement("div");
            bModal.id = "room-bouquet-modal";
            bModal.className = "modal-overlay hidden";
            bModal.style.zIndex = "9998";
            bModal.innerHTML = `
                <div class="room-modal-card bouquet-modal-card" onclick="event.stopPropagation()">
                    <button type="button" class="lightbox-close-btn" onclick="closeSecretRoomModal('room-bouquet-modal')" aria-label="關閉">&times;</button>
                    <div class="bouquet-stage" id="bouquet-stage" onclick="triggerBouquetPetalTap()" title="輕點花束">
                        <img id="bouquet-modal-img" src="assets/flowers/white_rose.jpg" alt="游泉留下的花束" class="bouquet-modal-img" />
                        <div id="bouquet-petal-layer" class="bouquet-petal-layer"></div>
                    </div>
                    <div class="bouquet-meta">
                        <h3 id="bouquet-modal-name">白玫瑰</h3>
                        <div id="bouquet-modal-meaning" class="bouquet-meaning"></div>
                    </div>
                    <div id="bouquet-modal-note" class="bouquet-note"></div>
                    <div id="bouquet-whisper-line" class="bouquet-whisper-line">輕點花束，聽聽游泉留下的那句悄悄話</div>
                </div>
            `;
            bModal.addEventListener("click", (e) => {
                if (e.target === bModal) closeSecretRoomModal("room-bouquet-modal");
            });
            document.body.appendChild(bModal);
        }

        if (!document.getElementById("room-vinyl-modal")) {
            const vModal = document.createElement("div");
            vModal.id = "room-vinyl-modal";
            vModal.className = "modal-overlay hidden";
            vModal.style.zIndex = "9998";
            vModal.innerHTML = `
                <div class="room-modal-card vinyl-modal-card" onclick="event.stopPropagation()">
                    <button type="button" class="lightbox-close-btn" onclick="closeSecretRoomModal('room-vinyl-modal')" aria-label="關閉">&times;</button>
                    <h3 style="margin:0 0 14px 0; color:#f3e1c3;">🎵 復古留聲機</h3>
                    <div class="vinyl-turntable">
                        <div id="vinyl-disc" class="vinyl-disc">
                            <div class="vinyl-disc-label">
                                <img src="assets/vinyl_center.jpg" alt="唱片封面" class="vinyl-disc-label-img">
                            </div>
                        </div>
                        <div id="vinyl-tonearm" class="vinyl-tonearm"></div>
                    </div>
                    <div id="vinyl-now-playing" class="vinyl-now-playing">選擇一段錄音播放</div>
                    <div class="vinyl-progress-wrap">
                        <div id="vinyl-progress-bar" class="vinyl-progress-bar"></div>
                    </div>
                    <div class="vinyl-time-row">
                        <span id="vinyl-time-cur">00:00</span>
                        <span id="vinyl-time-dur">00:00</span>
                    </div>
                    <div class="vinyl-main-controls">
                        <button type="button" id="vinyl-play-btn" class="vinyl-play-btn" onclick="toggleVinylPlayCurrent()">▶ 播放</button>
                    </div>
                    <div id="vinyl-track-list" class="vinyl-track-list"></div>
                </div>
            `;
            vModal.addEventListener("click", (e) => {
                if (e.target === vModal) closeSecretRoomModal("room-vinyl-modal");
            });
            document.body.appendChild(vModal);
        }

        if (!document.getElementById("room-wishjar-modal")) {
            const wModal = document.createElement("div");
            wModal.id = "room-wishjar-modal";
            wModal.className = "modal-overlay hidden";
            wModal.style.zIndex = "9998";
            wModal.innerHTML = `
                <div class="room-modal-card wishjar-modal-card" onclick="event.stopPropagation()">
                    <button type="button" class="lightbox-close-btn" onclick="closeSecretRoomModal('room-wishjar-modal')" aria-label="關閉">&times;</button>
                    <h3 class="wishjar-title">✨ 許願星星罐</h3>
                    <div id="wishjar-count-line" class="wishjar-count-line"></div>
                    <div class="wishjar-vessel">
                        <div class="wishjar-cork"></div>
                        <div class="wishjar-neck"></div>
                        <div class="wishjar-body">
                            <div class="wishjar-glass-gloss"></div>
                            <div id="wishjar-stars-stage" class="wishjar-stars-stage"></div>
                        </div>
                    </div>
                    <div id="wishjar-detail-card" class="wishjar-detail-card hidden">
                        <div class="wishjar-detail-head">
                            <span id="wishjar-detail-status" class="wishjar-detail-status"></span>
                            <small id="wishjar-detail-date" class="wishjar-detail-date"></small>
                        </div>
                        <div id="wishjar-detail-text" class="wishjar-detail-text"></div>
                        <div id="wishjar-detail-reply" class="wishjar-detail-reply hidden"></div>
                    </div>
                    <div class="wishjar-composer">
                        <div class="wishjar-color-row">
                            <span class="wishjar-color-label">星星紙顏色：</span>
                            <div id="wishjar-color-picker" class="wishjar-color-picker">
                                ${WISH_STAR_COLORS.map(c => `<button type="button" class="wishjar-color-dot ${c.id === "gold" ? "is-active" : ""}" data-color="${c.id}" title="${c.label}" style="background:${c.bg}; --star-glow:${c.glow};" onclick="selectWishStarColor('${c.id}')"></button>`).join("")}
                            </div>
                        </div>
                        <div class="wishjar-input-row">
                            <textarea id="wishjar-input" class="wishjar-input" rows="2" maxlength="120" placeholder="寫下一個想和游泉一起實現的小心願…"></textarea>
                        </div>
                        <button type="button" class="wishjar-submit-btn" onclick="submitRoomWishStar()">✨ 折進罐子裡</button>
                    </div>
                    <div id="wishjar-list" class="wishjar-list"></div>
                </div>
            `;
            wModal.addEventListener("click", (e) => {
                if (e.target === wModal) closeSecretRoomModal("room-wishjar-modal");
            });
            document.body.appendChild(wModal);
        }
    }
}

window.closeSecretRoomModal = function (modalId) {
    const el = document.getElementById(modalId);
    if (el) el.classList.add("hidden");
    if (modalId === "room-vinyl-modal") {
        VintageVinylEngine.stop();
        updateVinylVisualState(false);
    }
};

function updateSecretRoomHotspotBadges(roomKey) {
    const allData = getMemoriesData();
    const resolvedKey = allData[roomKey]
        ? roomKey
        : Object.keys(allData).find(k => k.toLowerCase() === String(roomKey || "").toLowerCase());
    if (!resolvedKey) return;

    const cards = allData[resolvedKey] || [];
    const letters = getRoomLetters(allData, resolvedKey, isYouquanAdminMode);
    const unreadCount = letters.filter(l => !l.opened).length;
    const cfg = getRoomConfig(cards);
    const bouquet = cfg.bouquetType ? getBouquetById(cfg.bouquetType) : null;

    const bouquetSubEl = document.getElementById("room-hotspot-sub-bouquet");
    if (bouquetSubEl) bouquetSubEl.textContent = bouquet ? bouquet.name : "";

    const badgeEl = document.getElementById("room-hotspot-letter-badge");
    if (badgeEl) {
        if (unreadCount > 0) {
            badgeEl.textContent = String(unreadCount);
            badgeEl.classList.remove("hidden");
        } else {
            badgeEl.classList.add("hidden");
        }
    }

    const visibleIds = getVisibleRoomHotspotIds(allData, resolvedKey, isYouquanAdminMode);
    const coords = getBalancedHotspotCoords(visibleIds.length);
    let visibleIdx = 0;

    ROOM_HOTSPOTS.forEach(h => {
        const btn = document.getElementById(`room-hotspot-${h.id}`);
        if (!btn) return;
        if (visibleIds.includes(h.id)) {
            const pos = coords[visibleIdx] || { left: h.left, top: h.top };
            btn.style.left = `${pos.left}%`;
            btn.style.top = `${pos.top}%`;
            btn.classList.remove("hidden");
            visibleIdx += 1;
        } else {
            btn.classList.add("hidden");
        }
    });

    const stageEl = document.getElementById("secret-room-stage");
    let emptyHint = document.getElementById("room-empty-stage-hint");
    if (visibleIds.length === 0) {
        if (stageEl && !emptyHint) {
            emptyHint = document.createElement("div");
            emptyHint.id = "room-empty-stage-hint";
            emptyHint.className = "room-bell-toast";
            emptyHint.style.cssText = "bottom:auto; top:50%; transform:translate(-50%,-50%);";
            emptyHint.textContent = "房間目前還空空的，等游泉放進第一份回憶。";
            stageEl.appendChild(emptyHint);
        }
        if (emptyHint) emptyHint.classList.remove("hidden");
    } else if (emptyHint) {
        emptyHint.classList.add("hidden");
    }
}

window.handleSecretRoomHotspot = function (hotspotId) {
    const roomKey = activeSecretKey;
    if (!roomKey) return;

    if (hotspotId === "photowall") {
        playPaperSFX();
        const modal = document.getElementById("room-photowall-modal");
        if (modal) modal.classList.remove("hidden");
        return;
    }

    if (hotspotId === "letter") {
        const allData = getMemoriesData();
        const letters = getRoomLetters(allData, roomKey, isYouquanAdminMode);
        if (letters.length === 0) {
            playPaperSFX();
            showToast("書桌上的信封還是空的，游泉的下一封信正在路上。");
            return;
        }
        playPaperSFX();
        openPlayerLetterModal(roomKey);
        return;
    }

    if (hotspotId === "bouquet") {
        openRoomBouquetModal(roomKey);
        return;
    }

    if (hotspotId === "vinyl") {
        openRoomVinylModal(roomKey);
        return;
    }

    if (hotspotId === "bell") {
        ringRoomBell(roomKey);
        return;
    }

    if (hotspotId === "wishjar") {
        openRoomWishJarModal(roomKey);
        return;
    }
};

// ── 花束互動彈窗（選項 A）──────────────────────────────────────
let _bouquetWhisperIdx = 0;
function openRoomBouquetModal(roomKey) {
    const allData = getMemoriesData();
    const cfg = getRoomConfig(allData[roomKey] || []);
    const bouquet = getBouquetById(cfg.bouquetType);
    const name = cfg.playerName || "畔";
    const noteText = (cfg.bouquetNote || "").trim()
        ? cfg.bouquetNote.replace(/\{name\}|\{\{name\}\}/g, name)
        : "";
    const customWhispers = parseCustomWhisperLines(cfg.bouquetWhispers, name);

    const imgEl = document.getElementById("bouquet-modal-img");
    const nameEl = document.getElementById("bouquet-modal-name");
    const meaningEl = document.getElementById("bouquet-modal-meaning");
    const noteEl = document.getElementById("bouquet-modal-note");
    const whisperEl = document.getElementById("bouquet-whisper-line");
    if (imgEl) imgEl.src = bouquet.img;
    if (nameEl) nameEl.textContent = bouquet.name;
    if (meaningEl) {
        meaningEl.textContent = "";
        meaningEl.classList.add("hidden");
    }
    if (noteEl) {
        noteEl.textContent = noteText;
        noteEl.classList.toggle("hidden", !noteText);
    }
    if (whisperEl) {
        if (customWhispers.length > 0) {
            whisperEl.textContent = "輕點花束看看";
            whisperEl.classList.remove("hidden");
        } else {
            whisperEl.textContent = "";
            whisperEl.classList.add("hidden");
        }
    }

    playPaperSFX();
    const modal = document.getElementById("room-bouquet-modal");
    if (modal) modal.classList.remove("hidden");
    triggerBouquetPetalTap(true);
}

window.triggerBouquetPetalTap = function (silentWhisper = false) {
    const roomKey = activeSecretKey;
    const allData = getMemoriesData();
    const cfg = getRoomConfig(allData[roomKey] || []);
    const bouquet = getBouquetById(cfg.bouquetType);
    const layer = document.getElementById("bouquet-petal-layer");
    if (layer) {
        const count = silentWhisper ? 8 : 12;
        for (let i = 0; i < count; i++) {
            const p = document.createElement("span");
            p.className = "falling-petal";
            const color = bouquet.petalColors[i % bouquet.petalColors.length];
            p.style.background = color;
            p.style.left = `${15 + Math.random() * 70}%`;
            p.style.animationDelay = `${Math.random() * 0.45}s`;
            p.style.animationDuration = `${2.2 + Math.random() * 1.4}s`;
            p.style.setProperty("--drift", `${(Math.random() * 60 - 30).toFixed(1)}px`);
            p.style.setProperty("--spin", `${(Math.random() * 240 - 120).toFixed(0)}deg`);
            layer.appendChild(p);
            setTimeout(() => p.remove(), 4200);
        }
    }
    if (!silentWhisper) {
        playPaperSFX();
        const whispers = parseCustomWhisperLines(cfg.bouquetWhispers, cfg.playerName || "畔");
        const whisperEl = document.getElementById("bouquet-whisper-line");
        if (whisperEl) {
            if (whispers.length > 0) {
                const line = whispers[_bouquetWhisperIdx % whispers.length];
                _bouquetWhisperIdx += 1;
                whisperEl.textContent = line;
                whisperEl.classList.remove("hidden", "is-pop");
                void whisperEl.offsetWidth;
                whisperEl.classList.add("is-pop");
            } else {
                whisperEl.textContent = "";
                whisperEl.classList.add("hidden");
            }
        }
    }
};

// ── 黃銅思念鈴鐺（只累計次數 synced to cloud，不發即時 Email；文字完全自訂）────
let _bellPushTimer = null;
let _bellToastTimer = null;
let _bellWhisperIdx = 0;

function ringRoomBell(roomKey) {
    playBrassBellSFX();
    const hotspot = document.getElementById("room-hotspot-bell");
    if (hotspot) {
        hotspot.classList.remove("is-ringing");
        void hotspot.offsetWidth;
        hotspot.classList.add("is-ringing");
        setTimeout(() => hotspot.classList.remove("is-ringing"), 700);
    }

    const allData = getMemoriesData();
    const resolvedKey = allData[roomKey]
        ? roomKey
        : Object.keys(allData).find(k => k.toLowerCase() === String(roomKey || "").toLowerCase());
    if (!resolvedKey) return;

    const cfg = ensureRoomConfig(allData[resolvedKey]);
    const resolvedCfg = getRoomConfig(allData[resolvedKey]);
    const list = parseCustomWhisperLines(resolvedCfg.bellWhispers, resolvedCfg.playerName || "畔");

    // 只有一般玩家（非後台預覽）點擊才累計次數，避免自己測試弄髒統計
    if (!isYouquanAdminMode) {
        cfg.bellCount = Math.max(0, Number(cfg.bellCount || 0)) + 1;
        cfg.lastBellAt = Date.now();
        saveMemoriesData(allData, false);
        clearTimeout(_bellPushTimer);
        _bellPushTimer = setTimeout(() => {
            saveMemoriesData(getMemoriesData(), true, false, true);
        }, 1500);
    }

    const toastEl = document.getElementById("room-bell-toast");
    if (toastEl) {
        if (list.length > 0) {
            const msg = list[_bellWhisperIdx % list.length];
            _bellWhisperIdx += 1;
            toastEl.textContent = msg;
            toastEl.classList.remove("hidden", "is-showing");
            void toastEl.offsetWidth;
            toastEl.classList.add("is-showing");
            clearTimeout(_bellToastTimer);
            _bellToastTimer = setTimeout(() => {
                toastEl.classList.remove("is-showing");
                toastEl.classList.add("hidden");
            }, 5200);
        } else {
            toastEl.textContent = "";
            toastEl.classList.remove("is-showing");
            toastEl.classList.add("hidden");
        }
    }
}

// ── 復古黑膠唱片機彈窗（純語音，無 BGM）─────────────────────────
let _vinylTracks = [];
let _vinylSelectedIdx = 0;

function updateVinylVisualState(isPlaying, curSec = 0, durSec = 0) {
    const disc = document.getElementById("vinyl-disc");
    const arm = document.getElementById("vinyl-tonearm");
    const playBtn = document.getElementById("vinyl-play-btn");
    const bar = document.getElementById("vinyl-progress-bar");
    const curEl = document.getElementById("vinyl-time-cur");
    const durEl = document.getElementById("vinyl-time-dur");
    if (disc) disc.classList.toggle("is-spinning", Boolean(isPlaying));
    if (arm) arm.classList.toggle("is-playing", Boolean(isPlaying));
    if (playBtn) playBtn.textContent = isPlaying ? "⏹ 停止" : "▶ 播放";
    if (bar) {
        const pct = durSec > 0 ? Math.min(100, (curSec / durSec) * 100) : 0;
        bar.style.width = `${pct.toFixed(1)}%`;
    }
    if (curEl) curEl.textContent = formatDurationSec(curSec);
    if (durEl) durEl.textContent = formatDurationSec(durSec);
}

function openRoomVinylModal(roomKey) {
    const allData = getMemoriesData();
    const cfg = getRoomConfig(allData[roomKey] || []);
    _vinylTracks = cfg.voiceTracks || [];
    _vinylSelectedIdx = 0;

    renderVinylTrackList();
    updateVinylVisualState(false, 0, _vinylTracks[0]?.durationSec || 0);

    const nowEl = document.getElementById("vinyl-now-playing");
    const playBtn = document.getElementById("vinyl-play-btn");
    if (_vinylTracks.length === 0) {
        if (nowEl) nowEl.textContent = "唱片機上還沒有放置語音唱片";
        if (playBtn) playBtn.disabled = true;
    } else {
        const first = _vinylTracks[0];
        if (nowEl) nowEl.textContent = `準備播放：${first.title || "游泉語音"}`;
        if (playBtn) playBtn.disabled = false;
    }

    playPaperSFX();
    const modal = document.getElementById("room-vinyl-modal");
    if (modal) modal.classList.remove("hidden");
}

function renderVinylTrackList() {
    const listEl = document.getElementById("vinyl-track-list");
    if (!listEl) return;
    if (_vinylTracks.length === 0) {
        listEl.innerHTML = `<div class="vinyl-empty-note">游泉還沒把新的聲音錄進來。<br>過陣子再回來轉動它吧。</div>`;
        return;
    }
    listEl.innerHTML = _vinylTracks.map((t, idx) => `
        <button type="button" class="vinyl-track-btn ${idx === _vinylSelectedIdx ? "active" : ""}" onclick="selectAndPlayVinylTrack(${idx})">
            <span>♪ ${escapeHtml(t.title || "游泉語音")}</span>
            <small>${t.durationSec ? formatDurationSec(t.durationSec) : ""}</small>
        </button>
    `).join("");
}

window.selectAndPlayVinylTrack = async function (idx) {
    if (!_vinylTracks[idx]) return;
    _vinylSelectedIdx = idx;
    renderVinylTrackList();
    await startVinylTrackPlayback(_vinylTracks[idx]);
};

window.toggleVinylPlayCurrent = async function () {
    if (VintageVinylEngine._isPlaying) {
        VintageVinylEngine.stop();
        updateVinylVisualState(false, 0, _vinylTracks[_vinylSelectedIdx]?.durationSec || 0);
        return;
    }
    const track = _vinylTracks[_vinylSelectedIdx];
    if (!track) return;
    await startVinylTrackPlayback(track);
};

async function startVinylTrackPlayback(track) {
    const nowEl = document.getElementById("vinyl-now-playing");
    if (nowEl) nowEl.textContent = `載入唱盤中：${track.title || "游泉語音"}…`;
    try {
        await VintageVinylEngine.playVoiceTrackByFileId(
            track.fileId,
            (cur, dur) => updateVinylVisualState(true, cur, dur),
            () => {
                updateVinylVisualState(false, 0, track.durationSec || 0);
                if (nowEl) nowEl.textContent = `播放完畢：${track.title || "游泉語音"}`;
            }
        );
        if (nowEl) nowEl.textContent = `正在播放：${track.title || "游泉語音"}`;
        updateVinylVisualState(true, 0, track.durationSec || 0);
    } catch (err) {
        console.error("Vinyl playback error:", err);
        updateVinylVisualState(false, 0, 0);
        if (nowEl) nowEl.textContent = `無法播放語音：${err.message || "請稍後再試"}`;
    }
}

// ── 後台小黑屋互動管理（鈴鐺歸零、花束切換、直接錄音／上傳）────
window.resetRoomBellCount = function (key) {
    if (!confirm(`確定要將房號「${key}」的思念鈴鐺次數歸零嗎？`)) return;
    const allData = getMemoriesData();
    if (!Array.isArray(allData[key])) return;
    syncVisibleRoomInputsIntoData(allData, key);
    const cfg = ensureRoomConfig(allData[key]);
    cfg.bellCount = 0;
    cfg.lastBellAt = 0;
    cfg.bellResetAt = Date.now();
    saveMemoriesData(allData, true, false, true);
    const searchInput = document.getElementById("admin-search-input");
    renderAdminSavedList(searchInput ? searchInput.value.trim() : "", key);
    showToast(`🔔 已將「${key}」的搖鈴次數歸零`);
};

window.updateRoomBouquetSetting = function (key) {
    const allData = getMemoriesData();
    if (!Array.isArray(allData[key])) return;
    syncVisibleRoomInputsIntoData(allData, key);
    const cfg = getRoomConfig(allData[key]);
    const thumb = document.getElementById(`room-bouquet-thumb-${key}`);
    if (thumb) {
        if (cfg.bouquetType) {
            thumb.src = getBouquetById(cfg.bouquetType).img;
            thumb.style.display = "";
        } else {
            thumb.style.display = "none";
        }
    }
    saveMemoriesData(allData, true, false);
    showToast(cfg.bouquetType ? `💐 已更新「${key}」的花束設定並同步雲端` : `💐 已隱藏「${key}」房間內的花束`);
};

const _roomVoiceRecorders = {};
const _roomVoiceStarting = {};
const _roomVoicePendingBlobs = {};

function resetRoomVoiceRecordButton(key) {
    const btn = document.getElementById(`room-voice-rec-btn-${key}`);
    if (btn) {
        btn.classList.remove("is-recording");
        btn.disabled = false;
        btn.textContent = "🎙️ 開始錄音";
    }
}

function cleanupRoomVoiceRecorder(key) {
    const recState = _roomVoiceRecorders[key];
    if (recState) {
        recState.cancelled = true;
        if (recState.timer) {
            clearInterval(recState.timer);
            recState.timer = null;
        }
        if (recState.recorder) {
            recState.recorder.ondataavailable = null;
            recState.recorder.onerror = null;
            recState.recorder.onstop = null;
            try {
                if (recState.recorder.state === "recording") {
                    recState.recorder.stop();
                }
            } catch (_) { /* ignore stop errors during cleanup */ }
        }
        if (recState.stream) {
            try {
                recState.stream.getTracks().forEach(t => t.stop());
            } catch (_) { /* ignore track stop errors */ }
        }
        delete _roomVoiceRecorders[key];
    }
    resetRoomVoiceRecordButton(key);
}

function renderPendingVoiceBar(key) {
    const box = document.getElementById(`room-voice-pending-${key}`);
    if (!box) return;
    const pending = _roomVoicePendingBlobs[key];
    if (!pending) {
        box.classList.add("hidden");
        box.innerHTML = "";
        return;
    }
    const safeKeyJs = escapeHtml(key).replace(/'/g, "\\'");
    box.classList.remove("hidden");
    box.innerHTML = `
        <span>🎧 已準備語音（約 ${formatDurationSec(pending.durationSec)}）</span>
        <div style="display:flex; gap:5px; flex-wrap:wrap;">
            <button type="button" class="btn-sm" style="font-size:11px; padding:3px 8px;" onclick="previewPendingVoice('${safeKeyJs}')">🔊 試聽復古效果</button>
            <button type="button" class="btn-sm holiday-btn-primary" style="font-size:11px; padding:3px 8px;" onclick="uploadPendingVoiceToRoom('${safeKeyJs}')">☁️ 上傳至唱片機</button>
            <button type="button" class="btn-sm btn-sm-danger" style="font-size:11px; padding:3px 8px;" onclick="cancelPendingVoice('${safeKeyJs}')">✖ 取消</button>
        </div>
    `;
}

function getSupportedRecorderMime() {
    if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return "";
    const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
    for (const m of candidates) {
        if (MediaRecorder.isTypeSupported(m)) return m;
    }
    return "";
}

window.toggleRoomVoiceRecord = async function (key) {
    const recState = _roomVoiceRecorders[key];

    if (recState) {
        if (recState.timer) {
            clearInterval(recState.timer);
            recState.timer = null;
        }
        resetRoomVoiceRecordButton(key);
        if (recState.recorder && recState.recorder.state === "recording") {
            try {
                recState.recorder.stop();
            } catch (_) {
                cleanupRoomVoiceRecorder(key);
            }
        } else {
            cleanupRoomVoiceRecorder(key);
        }
        return;
    }

    if (_roomVoiceStarting[key]) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
        alert("此裝置或瀏覽器不支援直接錄音，請改用「📁 上傳音檔」選擇錄音檔！");
        return;
    }

    cleanupRoomVoiceRecorder(key);
    _roomVoiceStarting[key] = true;
    const startBtn = document.getElementById(`room-voice-rec-btn-${key}`);
    if (startBtn) {
        startBtn.disabled = true;
        startBtn.textContent = "⏳ 開啟麥克風中…";
    }

    let stream = null;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = getSupportedRecorderMime();
        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        const chunks = [];
        const startAt = Date.now();
        const stateObj = { recorder, stream, timer: null, cancelled: false };
        _roomVoiceRecorders[key] = stateObj;

        recorder.ondataavailable = (e) => {
            if (!stateObj.cancelled && e.data && e.data.size > 0) chunks.push(e.data);
        };
        recorder.onerror = (e) => {
            console.error("錄音器錯誤:", e);
            cleanupRoomVoiceRecorder(key);
            alert("錄音過程中發生錯誤，請重新再試或改用「📁 上傳音檔」。");
        };
        recorder.onstop = () => {
            if (stateObj.timer) {
                clearInterval(stateObj.timer);
                stateObj.timer = null;
            }
            if (stateObj.stream) {
                try {
                    stateObj.stream.getTracks().forEach(t => t.stop());
                } catch (_) { /* ignore */ }
            }
            if (_roomVoiceRecorders[key] === stateObj) {
                delete _roomVoiceRecorders[key];
            }
            resetRoomVoiceRecordButton(key);
            if (stateObj.cancelled) return;
            const durationSec = Math.max(1, Math.round((Date.now() - startAt) / 1000));
            const finalMime = recorder.mimeType || mimeType || "audio/webm";
            const blob = new Blob(chunks, { type: finalMime });
            _roomVoicePendingBlobs[key] = { blob, mimeType: finalMime, durationSec };
            renderPendingVoiceBar(key);
            showToast("🎙️ 錄音完成！可先試聽復古效果再上傳");
        };

        recorder.start();
        const timer = setInterval(() => {
            if (!_roomVoiceRecorders[key] || _roomVoiceRecorders[key].timer !== timer) {
                clearInterval(timer);
                return;
            }
            const elapsed = Math.round((Date.now() - startAt) / 1000);
            const liveBtn = document.getElementById(`room-voice-rec-btn-${key}`);
            if (liveBtn) {
                liveBtn.classList.add("is-recording");
                liveBtn.textContent = `⏹ 停止錄音 (${formatDurationSec(elapsed)})`;
            }
        }, 500);
        stateObj.timer = timer;
        const liveBtn = document.getElementById(`room-voice-rec-btn-${key}`);
        if (liveBtn) {
            liveBtn.classList.add("is-recording");
            liveBtn.textContent = "⏹ 停止錄音 (00:00)";
        }
    } catch (err) {
        console.error("錄音失敗:", err);
        cleanupRoomVoiceRecorder(key);
        if (stream) {
            try { stream.getTracks().forEach(t => t.stop()); } catch (_) { /* ignore */ }
        }
        alert("無法取得麥克風權限，請允許瀏覽器使用麥克風，或改用「📁 上傳音檔」。");
    } finally {
        delete _roomVoiceStarting[key];
        const finalBtn = document.getElementById(`room-voice-rec-btn-${key}`);
        if (finalBtn) finalBtn.disabled = false;
    }
};

window.handleRoomVoiceFileSelect = function (key, inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    if (file.size > 7.5 * 1024 * 1024) {
        alert("⚠️ 音檔超過 7.5MB 上限，請縮短錄音長度或壓縮後再上傳！");
        inputEl.value = "";
        return;
    }
    const probe = document.createElement("audio");
    const objUrl = URL.createObjectURL(file);
    probe.src = objUrl;
    const finalize = (dur) => {
        URL.revokeObjectURL(objUrl);
        _roomVoicePendingBlobs[key] = {
            blob: file,
            mimeType: file.type || "audio/mpeg",
            durationSec: Number.isFinite(dur) ? Math.round(dur) : 0
        };
        renderPendingVoiceBar(key);
        showToast("📁 已選取音檔！可先試聽復古效果再上傳");
    };
    probe.onloadedmetadata = () => finalize(probe.duration);
    probe.onerror = () => finalize(0);
    inputEl.value = "";
};

window.previewPendingVoice = async function (key) {
    const pending = _roomVoicePendingBlobs[key];
    if (!pending) return;
    try {
        showToast("🔊 正在以復古錄音機效果試聽…");
        await VintageVinylEngine.playBlobWithVintageEffect(pending.blob);
    } catch (err) {
        alert("無法解碼此音檔，請確認格式（建議 mp3 / m4a / webm）。");
    }
};

window.previewSavedVoiceTrack = async function (fileId, btnEl) {
    const orig = btnEl ? btnEl.textContent : "";
    if (VintageVinylEngine._isPlaying && VintageVinylEngine._activeKey === fileId) {
        VintageVinylEngine.stop();
        if (btnEl) btnEl.textContent = "▶ 試聽";
        return;
    }
    if (btnEl) btnEl.textContent = "⏳";
    try {
        await VintageVinylEngine.playVoiceTrackByFileId(fileId, null, () => {
            if (btnEl) btnEl.textContent = orig || "▶ 試聽";
        });
        if (btnEl) btnEl.textContent = "⏹ 停止";
    } catch (err) {
        if (btnEl) btnEl.textContent = orig || "▶ 試聽";
        alert("語音讀取失敗，請確認 GAS 已更新並重新部署。");
    }
};

window.cancelPendingVoice = function (key) {
    cleanupRoomVoiceRecorder(key);
    VintageVinylEngine.stop();
    delete _roomVoicePendingBlobs[key];
    renderPendingVoiceBar(key);
};

window.uploadPendingVoiceToRoom = async function (key) {
    cleanupRoomVoiceRecorder(key);
    const pending = _roomVoicePendingBlobs[key];
    if (!pending) return;
    const titleEl = document.getElementById(`room-voice-title-${key}`);
    const title = (titleEl ? titleEl.value.trim() : "") || "游泉的語音";

    await checkGasDriveSupport(true);
    if (!_gasAudioSupported) {
        alert("⚠️ 雲端後台尚未支援語音上傳。\n請先將更新後的 gas_script.gs 複製覆蓋至 Google Apps Script 並重新部署，之後再按一次上傳！（現在已經可以先試聽復古效果）");
        return;
    }

    const box = document.getElementById(`room-voice-pending-${key}`);
    if (box) box.innerHTML = `<span style="color:var(--gold); font-weight:bold;">⏳ 正在上傳語音至 Google 雲端硬碟…</span>`;

    try {
        const base64Data = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                const str = String(reader.result || "");
                resolve(str.split(",")[1] || "");
            };
            reader.onerror = () => reject(new Error("讀取音檔失敗"));
            reader.readAsDataURL(pending.blob);
        });
        const ext = pending.mimeType.includes("mp4") ? "m4a"
            : (pending.mimeType.includes("mpeg") ? "mp3"
                : (pending.mimeType.includes("ogg") ? "ogg" : "webm"));
        const safeRoom = String(key || "room").replace(/[^a-zA-Z0-9_-]/g, "") || "room";
        const filename = `${safeRoom}_voice_${Date.now()}.${ext}`;

        const res = await fetch(CLOUD_SYNC_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({
                _action: "upload_audio",
                audioBase64: base64Data,
                mimeType: pending.mimeType,
                filename
            })
        });
        const result = await res.json();
        if (!result || result.status !== "success" || !result.fileId) {
            throw new Error(result?.message || "上傳回傳異常");
        }

        const allData = getMemoriesData();
        if (!Array.isArray(allData[key])) allData[key] = [];
        syncVisibleRoomInputsIntoData(allData, key);
        const cfg = ensureRoomConfig(allData[key]);
        cfg.voiceTracks.push({
            id: "voice_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
            title,
            fileId: result.fileId,
            mimeType: pending.mimeType,
            durationSec: pending.durationSec || 0,
            createdAt: Date.now()
        });
        saveMemoriesData(allData, true, false, true);

        delete _roomVoicePendingBlobs[key];
        if (titleEl) titleEl.value = "";
        const searchInput = document.getElementById("admin-search-input");
        renderAdminSavedList(searchInput ? searchInput.value.trim() : "", key);
        showToast(`🎵 已成功上傳語音「${title}」到「${key}」的唱片機！`);
    } catch (err) {
        console.error("語音上傳失敗:", err);
        renderPendingVoiceBar(key);
        alert(`❌ 語音上傳失敗：${err.message || "請稍後再試"}`);
    }
};

window.renameRoomVoiceTrack = function (key, trackId, inputEl) {
    const allData = getMemoriesData();
    if (!Array.isArray(allData[key])) return;
    syncVisibleRoomInputsIntoData(allData, key);
    const cfg = ensureRoomConfig(allData[key]);
    const track = cfg.voiceTracks.find(t => t && (t.id === trackId || (!t.id && t.fileId === trackId)));
    if (!track) return;
    const newTitle = (inputEl ? inputEl.value.trim() : "") || "游泉的語音";
    track.title = newTitle;
    if (inputEl) {
        inputEl.value = newTitle;
        inputEl.defaultValue = newTitle;
    }
    saveMemoriesData(allData, true, false, true);
    showToast(`✏️ 已更新錄音標題為「${newTitle}」並同步雲端`);
};

window.deleteRoomVoiceTrack = function (key, trackId) {
    if (!confirm("確定從這間房的唱片機移除這段語音嗎？")) return;
    const allData = getMemoriesData();
    if (!Array.isArray(allData[key])) return;
    syncVisibleRoomInputsIntoData(allData, key);
    const cfg = ensureRoomConfig(allData[key]);
    cfg.voiceTracks = cfg.voiceTracks.filter(t => t && t.id !== trackId);
    saveMemoriesData(allData, true, false, true);
    const searchInput = document.getElementById("admin-search-input");
    renderAdminSavedList(searchInput ? searchInput.value.trim() : "", key);
    showToast("🗑️ 已移除該段語音唱片");
};

// ── 許願星星罐（玩家折星星許願・後台標記已實現並回覆）────────────
let _wishJarSelectedColor = "gold";
let _wishJarSelectedStarId = null;

function getWishStarColorObj(colorId) {
    return WISH_STAR_COLORS.find(c => c.id === colorId) || WISH_STAR_COLORS[0];
}

function hashWishStarId(str) {
    const s = String(str || "");
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
}

function playStarChimeSFX() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const notes = [880, 1174.66];
        notes.forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, now + i * 0.11);
            gain.gain.setValueAtTime(0.0001, now + i * 0.11);
            gain.gain.exponentialRampToValueAtTime(0.09, now + i * 0.11 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.11 + 0.95);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + i * 0.11);
            osc.stop(now + i * 0.11 + 1.0);
        });
        setTimeout(() => { try { ctx.close(); } catch (_) {} }, 1300);
    } catch (_) { /* ignore audio errors */ }
}

function resolveWishRoomKey(roomKey) {
    const allData = getMemoriesData();
    if (allData[roomKey]) return { allData, resolvedKey: roomKey };
    const found = Object.keys(allData).find(k => k.toLowerCase() === String(roomKey || "").toLowerCase());
    return { allData, resolvedKey: found || null };
}

function openRoomWishJarModal(roomKey) {
    const { allData, resolvedKey } = resolveWishRoomKey(roomKey);
    if (!resolvedKey) return;
    const cfg = getRoomConfig(allData[resolvedKey] || []);
    const stars = cfg.wishStars || [];
    if (stars.length > 0) {
        const fulfilledSorted = [...stars].filter(s => s.fulfilled).sort((a, b) => Number(b.fulfilledAt || b.createdAt || 0) - Number(a.fulfilledAt || a.createdAt || 0));
        const newestSorted = [...stars].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
        _wishJarSelectedStarId = (fulfilledSorted[0] || newestSorted[0]).id;
    } else {
        _wishJarSelectedStarId = null;
    }
    renderRoomWishJarModal(resolvedKey);
    playPaperSFX();
    const modal = document.getElementById("room-wishjar-modal");
    if (modal) modal.classList.remove("hidden");
}

function renderRoomWishJarModal(roomKey, animateNewStarId = null) {
    const { allData, resolvedKey } = resolveWishRoomKey(roomKey);
    if (!resolvedKey) return;
    const cfg = getRoomConfig(allData[resolvedKey] || []);
    const stars = cfg.wishStars || [];
    const fulfilledCount = stars.filter(s => s.fulfilled).length;

    const countEl = document.getElementById("wishjar-count-line");
    if (countEl) {
        countEl.textContent = stars.length === 0
            ? "罐子還是空空的，折下第一顆星星吧。"
            : `共收藏 ${stars.length} 顆星星・已實現 ${fulfilledCount} 顆`;
    }

    const stageEl = document.getElementById("wishjar-stars-stage");
    if (stageEl) {
        if (stars.length === 0) {
            stageEl.innerHTML = `<div class="wishjar-empty-in-jar">✧</div>`;
        } else {
            const cols = 6;
            stageEl.innerHTML = stars.map((s, idx) => {
                const cObj = getWishStarColorObj(s.color);
                const h = hashWishStarId(s.id || `${idx}_${s.text}`);
                const row = Math.floor(idx / cols);
                const col = idx % cols;
                const jitterX = ((h % 13) - 6) * 0.9;
                const jitterY = (((h >> 4) % 9) - 4) * 0.9;
                const leftPct = Math.max(9, Math.min(91, 13 + col * 14.5 + jitterX));
                const bottomPct = Math.max(6, Math.min(82, 8 + row * 16.5 + jitterY));
                const rot = ((h >> 8) % 36) - 18;
                const delay = ((h % 20) / 10).toFixed(1);
                const classes = ["wishjar-star-btn"];
                if (s.fulfilled) classes.push("is-fulfilled");
                if (s.id === _wishJarSelectedStarId) classes.push("is-selected");
                if (animateNewStarId && s.id === animateNewStarId) classes.push("is-dropping");
                return `<button type="button" class="${classes.join(" ")}" style="left:${leftPct.toFixed(1)}%; bottom:${bottomPct.toFixed(1)}%; color:${cObj.bg}; --star-glow:${cObj.glow}; --star-rot:${rot}deg; animation-delay:${delay}s;" title="${escapeAttr(s.text)}" onclick="selectRoomWishStar('${escapeAttr(s.id)}')">${s.fulfilled ? "✦" : "★"}</button>`;
            }).join("");
        }
    }

    const detailCard = document.getElementById("wishjar-detail-card");
    const selected = stars.find(s => s.id === _wishJarSelectedStarId) || null;
    if (detailCard) {
        if (!selected) {
            detailCard.classList.add("hidden");
        } else {
            detailCard.classList.remove("hidden");
            const statusEl = document.getElementById("wishjar-detail-status");
            const dateEl = document.getElementById("wishjar-detail-date");
            const textEl = document.getElementById("wishjar-detail-text");
            const replyEl = document.getElementById("wishjar-detail-reply");
            if (statusEl) {
                statusEl.textContent = selected.fulfilled ? "✨ 游泉已實現" : "🌙 靜靜收在罐子裡";
                statusEl.classList.toggle("is-fulfilled", Boolean(selected.fulfilled));
            }
            if (dateEl) dateEl.textContent = selected.createdAt ? formatTaipeiDateTimeParts(selected.createdAt).label : "";
            if (textEl) textEl.textContent = selected.text;
            if (replyEl) {
                const replyText = (selected.reply || "").trim();
                if (replyText) {
                    replyEl.textContent = `游泉：「${replyText}」`;
                    replyEl.classList.remove("hidden");
                } else {
                    replyEl.textContent = "";
                    replyEl.classList.add("hidden");
                }
            }
        }
    }

    const listEl = document.getElementById("wishjar-list");
    if (listEl) {
        if (stars.length === 0) {
            listEl.innerHTML = "";
        } else {
            const newest = [...stars].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
            listEl.innerHTML = newest.map(s => {
                const cObj = getWishStarColorObj(s.color);
                const activeCls = s.id === _wishJarSelectedStarId ? " is-selected" : "";
                const fulCls = s.fulfilled ? " is-fulfilled" : "";
                return `<button type="button" class="wishjar-list-item${activeCls}${fulCls}" onclick="selectRoomWishStar('${escapeAttr(s.id)}')">
                    <span class="wishjar-list-star" style="color:${cObj.bg};">${s.fulfilled ? "✦" : "★"}</span>
                    <span class="wishjar-list-text">${escapeHtml(s.text)}</span>
                    <span class="wishjar-list-badge">${s.fulfilled ? "已實現" : "待實現"}</span>
                </button>`;
            }).join("");
        }
    }
}

window.selectWishStarColor = function (colorId) {
    _wishJarSelectedColor = WISH_STAR_COLORS.some(c => c.id === colorId) ? colorId : "gold";
    const picker = document.getElementById("wishjar-color-picker");
    if (picker) {
        picker.querySelectorAll(".wishjar-color-dot").forEach(btn => {
            btn.classList.toggle("is-active", btn.getAttribute("data-color") === _wishJarSelectedColor);
        });
    }
};

window.selectRoomWishStar = function (starId) {
    _wishJarSelectedStarId = starId;
    playPaperSFX();
    if (activeSecretKey) renderRoomWishJarModal(activeSecretKey);
};

window.submitRoomWishStar = function () {
    const roomKey = activeSecretKey;
    if (!roomKey) return;
    const inputEl = document.getElementById("wishjar-input");
    const rawText = inputEl ? inputEl.value.trim() : "";
    if (!rawText) {
        alert("先寫下一個小心願，再折進星星罐裡吧。");
        return;
    }
    const text = rawText.slice(0, 120);
    const { allData, resolvedKey } = resolveWishRoomKey(roomKey);
    if (!resolvedKey) return;
    const cfg = ensureRoomConfig(allData[resolvedKey]);
    if (cfg.wishStars.length >= 50) {
        alert("這個星星罐已經裝滿 50 顆星星了！可以先請游泉整理一下再繼續許願喔。");
        return;
    }
    const newStar = {
        id: "star_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        text,
        color: _wishJarSelectedColor || "gold",
        createdAt: Date.now(),
        fulfilled: false,
        reply: "",
        fulfilledAt: 0
    };
    cfg.wishStars.push(newStar);
    saveMemoriesData(allData, true, false, true);
    if (inputEl) inputEl.value = "";
    _wishJarSelectedStarId = newStar.id;
    playStarChimeSFX();
    renderRoomWishJarModal(resolvedKey, newStar.id);
    showToast("✨ 已折好一顆星星放進罐子裡");
};

window.updateRoomWishJarEnabled = function (key) {
    const allData = getMemoriesData();
    if (!Array.isArray(allData[key])) return;
    syncVisibleRoomInputsIntoData(allData, key);
    const cfg = ensureRoomConfig(allData[key]);
    saveMemoriesData(allData, true, false, true);
    showToast(cfg.wishJarEnabled ? `✨ 已在「${key}」顯示許願星星罐` : `已隱藏「${key}」的許願星星罐`);
};

window.toggleRoomWishStarFulfilled = function (key, starId) {
    const allData = getMemoriesData();
    if (!Array.isArray(allData[key])) return;
    syncVisibleRoomInputsIntoData(allData, key);
    const cfg = ensureRoomConfig(allData[key]);
    const star = cfg.wishStars.find(s => s && s.id === starId);
    if (!star) return;
    const replyEl = document.getElementById(`room-wish-reply-${key}-${starId}`);
    if (replyEl) {
        star.reply = replyEl.value;
        replyEl.defaultValue = star.reply;
    }
    star.fulfilled = !star.fulfilled;
    star.fulfilledAt = star.fulfilled ? Date.now() : 0;
    saveMemoriesData(allData, true, false, true);
    const searchInput = document.getElementById("admin-search-input");
    renderAdminSavedList(searchInput ? searchInput.value.trim() : "", key);
    showToast(star.fulfilled ? "✨ 已標記這顆星星為「已實現」並同步雲端！" : "↩ 已將這顆星星改回「待實現」");
};

window.updateRoomWishStarReply = function (key, starId, inputEl) {
    const allData = getMemoriesData();
    if (!Array.isArray(allData[key])) return;
    syncVisibleRoomInputsIntoData(allData, key);
    const cfg = ensureRoomConfig(allData[key]);
    const star = cfg.wishStars.find(s => s && s.id === starId);
    if (!star) return;
    star.reply = inputEl ? inputEl.value : "";
    if (inputEl) inputEl.defaultValue = star.reply;
    saveMemoriesData(allData, true, false, true);
    showToast("💬 已儲存星星回應並同步雲端");
};

window.deleteRoomWishStar = function (key, starId) {
    if (!confirm("確定從許願星星罐移除這顆星星嗎？")) return;
    const allData = getMemoriesData();
    if (!Array.isArray(allData[key])) return;
    syncVisibleRoomInputsIntoData(allData, key);
    const cfg = ensureRoomConfig(allData[key]);
    cfg.wishStars = cfg.wishStars.filter(s => s && s.id !== starId);
    saveMemoriesData(allData, true, false, true);
    const searchInput = document.getElementById("admin-search-input");
    renderAdminSavedList(searchInput ? searchInput.value.trim() : "", key);
    showToast("🗑️ 已移除該顆許願星星");
};
