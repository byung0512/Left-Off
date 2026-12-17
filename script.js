/* ==========================================================
   어디까지 봤더라 — Teachable Machine 표지 인식 + 시청/독서 기록
   ========================================================== */

/* ---------- 1. 설정 (여기만 고치면 돼요) ---------- */
const CONFIG = {
  // 섹션마다 Teachable Machine 모델이 따로 있어요.
  // [모델 내보내기 > 업로드]로 나온 주소를 해당 섹션 따옴표 안에 붙여 넣으세요.
  // 비워 두면 그 섹션은 '직접 등록'만 쓸 수 있어요.
  MODEL_URLS: {
    "만화": "https://teachablemachine.withgoogle.com/models/wVSRLQT6T/",
    "웹툰": "https://teachablemachine.withgoogle.com/models/MSKEaho0B/",
    "애니": "https://teachablemachine.withgoogle.com/models/kXfqBDg3k/",
  },
  MIN_CONFIDENCE: 0.7,   // 이 값(70%) 이상일 때만 "이 작품인가요?"로 제안
  UNKNOWN_CLASS: "기타", // 학습시킬 때 만든 '모르는 작품' 클래스 이름
};

/* ---------- 2. 작품 정보 DB ----------
   키(작품 이름)는 Teachable Machine 클래스 이름과 "똑같이" 적어야 해요.
   genre는 아래 GENRES 중에서 적고, 여러 개면 쉼표로 이어 써요. 예: "로맨스, 판타지"
   platform 칸의 의미는 분류마다 달라요: 만화=출판사, 웹툰=연재처, 애니=제작사.
   아래는 예시예요. 정보와 날짜는 직접 확인해서 고쳐 쓰세요. (애니는 1기 기준) */
const GENRES = ["액션", "로맨스", "판타지", "스릴러", "드라마", "개그", "스포츠", "일상", "재난", "어린이", "가족"];

const WORKS_DB = {
  // ▼ 만화 모델 클래스 (클래스 이름과 똑같이!). 비어 있는 칸은 직접 확인해서 채워 주세요.
  "슬램덩크":      { type: "만화", genre: "스포츠", platform: "슈에이샤", startDate: "1990-10-01", author: "이노우에 다케히코", unit: "권" },
  "하이큐!!":      { type: "만화", genre: "스포츠", platform: "슈에이샤", startDate: "2012-03-05", author: "후루다테 하루이치", unit: "권" },
  "약사의 혼잣말": { type: "만화", genre: "드라마", platform: "", startDate: "2017-09-25", author: "네코쿠라게", unit: "권" },
  "주술회전":      { type: "만화", genre: "액션", platform: "슈에이샤", startDate: "2018-03-05", author: "아쿠타미 게게", unit: "권" },

  // ▼ 웹툰 모델 클래스 (띄어쓰기까지 Teachable Machine 클래스 이름과 똑같이!)
  "가비지 타임":              { type: "웹툰", genre: "스포츠", platform: "네이버", startDate: "2019-03-02", author: "2사장", unit: "화" },
  "데뷔 못하면 죽는 병 걸림": { type: "웹툰", genre: "판타지", platform: "카카오페이지", startDate: "2022-08-01", author: "백덕수, 소흔, 장진", unit: "화" },
  "나 혼자만 레벨업":         { type: "웹툰", genre: "액션",   platform: "카카오페이지", startDate: "2016-07-25", author: "추공", unit: "화" },
  "화산귀환":                 { type: "웹툰", genre: "액션",   platform: "네이버", startDate: "2019-04-25", author: "비가", unit: "화" },

  // ▼ 애니 모델 클래스 (제작사 / 원작자는 직접 확인해서 고쳐 주세요. 클래스 이름과 똑같이!)
  "날씨의 아이":     { type: "애니", genre: "로맨스, 판타지, 재난", platform: "CoMix Wave Films", startDate: "2019-07-19", author: "신카이 마코토",   unit: "편" },
  "모노노케 히메":   { type: "애니", genre: "판타지, 액션, 드라마", platform: "스튜디오 지브리",  startDate: "1997-07-12", author: "미야자키 하야오", unit: "편" },
  "뽀롱뽀롱 뽀로로": { type: "애니", genre: "일상, 어린이",   platform: "아이코닉스",       startDate: "2003-11-27", author: "",               unit: "화" },
  "귀멸의 칼날":     { type: "애니", genre: "액션, 판타지, 가족",   platform: "ufotable",         startDate: "2016-04-06", author: "고토게 코요하루", unit: "화" },
};

/* ---------- 3. 상태 ---------- */
const STORE_KEY = "eodigkkaji.v1";
let works = loadWorks();
let currentSection = null; // null이면 처음 화면(섹션 고르기)
let selectedId = null;
const models = {};   // 섹션 이름 → 불러온 Teachable Machine 모델
let currentGenre = "전체";
let query = "";            // 섹션 안 검색어
let pendingThumb = "";     // 방금 올린 이미지의 작은 복사본 (등록할 때 작품에 붙임)
let candidateName = null;

const $ = (id) => document.getElementById(id);

function loadWorks() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}
function saveWorks() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(works)); } catch (e) { /* 저장 실패해도 앱은 계속 */ }
}

/* 안전하게 DOM 만드는 도우미 (사용자 입력을 HTML로 넣지 않음) */
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([k, v]) => {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  });
  kids.flat().forEach((c) => c && node.append(c));
  return node;
}

/* 올린 이미지를 작게 줄여서(가로세로 최대 320px) 문자열로 바꿔요.
   브라우저 저장 공간(localStorage)은 작아서, 원본 그대로 저장하지 않아요. */
function makeThumb(file, max = 320) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * ratio));
      canvas.height = Math.max(1, Math.round(img.height * ratio));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";                       // 투명 배경 PNG가 검게 나오지 않게
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.75));
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(""); };
    img.src = url;
  });
}

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ---------- 4. Teachable Machine 모델 ---------- */
function setStatus(msg, kind = "") {
  const s = $("status");
  s.textContent = msg;
  s.className = "status " + kind;
}

function statusIdle() {
  const url = CONFIG.MODEL_URLS[currentSection];
  if (!url) setStatus(`${currentSection} 작품 데이터가 아직 없어요. 아래 '직접 등록하기'로 먼저 써볼 수 있어요.`, "warn");
  else if (models[currentSection]) setStatus("작품 로딩 완료! 표지 사진을 올려 보세요.", "ok");
  else ensureModel(currentSection);
}

/* 섹션 모델을 처음 쓸 때 한 번만 불러와요 */
async function ensureModel(section) {
  const url = CONFIG.MODEL_URLS[section];
  if (!url) return null;
  if (models[section]) return models[section];
  const base = url.endsWith("/") ? url : url + "/";
  try {
    setStatus("작품 데이터 불러오는 중...");
    models[section] = await tmImage.load(base + "model.json", base + "metadata.json");
    if (section === currentSection) setStatus("작품 로딩 완료! 표지 사진을 올려 보세요.", "ok");
    return models[section];
  } catch (e) {
    console.error(e);
    setStatus("작품 데이터를 불러오지 못했어요. MODEL_URLS 주소를 확인해 주세요.", "error");
    return null;
  }
}

async function classify() {
  const img = $("preview");
  clearResults();
  const model = await ensureModel(currentSection);
  if (!model) {
    if (!CONFIG.MODEL_URLS[currentSection]) statusIdle();
    return;
  }
  setStatus("표지를 살펴보는 중...");
  try {
    const preds = await model.predict(img);
    preds.sort((a, b) => b.probability - a.probability);
    showMatches(preds);
  } catch (e) {
    console.error(e);
    setStatus("인식 중 오류가 났어요. 다른 사진으로 다시 시도해 주세요.", "error");
  }
}

function clearResults() {
  $("candidate").hidden = true;
  $("similar-title").hidden = true;
  $("results").replaceChildren();
}

/* 인식 결과를 어떻게 쓸지 정하는 부분 (이 프로젝트의 핵심 기능)
   - 70% 이상 일치: 위에 "정확한 정보" 카드 + 아래에 "유사한 작품"
   - 그보다 낮음: "유사한 작품"만 보여 주고 사용자가 고르게 함 */
function showMatches(preds) {
  clearResults();
  const matches = preds.filter((p) => p.className !== CONFIG.UNKNOWN_CLASS && WORKS_DB[p.className]);
  if (matches.length === 0) {
    setStatus("비슷한 작품을 찾지 못했어요. 아래 '직접 등록하기'를 이용해 주세요.", "warn");
    return;
  }
  const best = matches[0];
  const exact = best.probability >= CONFIG.MIN_CONFIDENCE && preds[0].className === best.className;

  let similar = (exact ? matches.slice(1) : matches).filter((p) => p.probability >= 0.05).slice(0, 3);
  if (!exact && similar.length === 0) similar = [best];

  if (exact) {
    setStatus("작품을 찾았어요!", "ok");
    showCandidate(best.className, WORKS_DB[best.className], best.probability);
  } else {
    setStatus("정확히 일치하는 작품은 없어요. 비슷한 작품을 보여 드릴게요.", "warn");
  }
  if (similar.length > 0) {
    $("similar-title").hidden = false;
    similar.forEach((p) => $("results").append(similarItem(p)));
  }
}

function describe(info) {
  const note = info.type !== currentSection ? ` (${info.type} 작품이라 ${info.type}에 등록돼요)` : "";
  return infoLine(info) + note;
}

function actionButton(name) {
  const already = works.find((w) => w.title === name);
  return already
    ? el("button", { type: "button", text: "이미 등록됨 · 기록하러 가기", onclick: () => selectWork(already.id) })
    : el("button", { type: "button", text: "내 목록에 추가", onclick: () => addFromDb(name) });
}

function showCandidate(name, info, prob) {
  const box = $("candidate");
  const shot = $("preview");   // 방금 내가 올린 이미지를 제목 옆에 같이 보여 줘요
  const mine = !shot.hidden && shot.getAttribute("src")
    ? el("img", { class: "cand-img", src: shot.getAttribute("src"), alt: "내가 올린 이미지" })
    : null;
  box.replaceChildren(
    el("div", { class: "cand-head" },
      mine,
      el("div", {},
        el("h3", { text: `${name} (${Math.round(prob * 100)}% 일치)` }),
        el("p", { text: describe(info) })
      )
    ),
    el("div", { class: "row" }, actionButton(name))
  );
  box.hidden = false;
}

function similarItem(p) {
  const info = WORKS_DB[p.className];
  return el("li", {},
    el("details", {},
      el("summary", {},
        el("span", { class: "sim-name", text: p.className }),
        el("span", { class: "sim-pct", text: `${Math.round(p.probability * 100)}% 비슷` })
      ),
      el("div", { class: "sim-body" },
        el("p", { text: describe(info) }),
        el("div", { class: "row" }, actionButton(p.className))
      )
    )
  );
}

const PLATFORM_LABEL = { 만화: "출판사", 웹툰: "연재처", 애니: "제작사" };
const START_LABEL = { 만화: "연재 시작일", 웹툰: "연재 시작일", 애니: "방영 시작일" };
const PLATFORM_EXAMPLE = { 만화: "예: 슈에이샤", 웹툰: "예: 네이버웹툰", 애니: "예: WIT STUDIO" };

function infoLine(info) {
  const t = info.type;
  return [
    info.genre && `장르 ${info.genre}`,
    info.platform && `${PLATFORM_LABEL[t] || "연재처"} ${info.platform}`,
    info.startDate && `${START_LABEL[t] || "시작일"} ${info.startDate}`,
    info.author && `${t === "애니" ? "원작" : "작가"} ${info.author}`,
  ].filter(Boolean).join(" · ");
}

/* ---------- 5. 작품 등록 ---------- */
function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

function addWork(data) {
  const work = { id: newId(), progress: 0, status: "보는 중", logs: [], unit: "화", firstWatched: today(), image: pendingThumb, ...data };
  works.unshift(work);
  saveWorks();
  currentSection = work.type;
  resetFilters();
  selectedId = work.id;
  closeAddPanel();
  render();
  return work;
}

function addFromDb(name) {
  const info = WORKS_DB[name];
  if (!info) return;
  if (works.find((w) => w.title === name)) { selectWork(works.find((w) => w.title === name).id); return; }
  addWork({ title: name, ...info });
  $("candidate").hidden = true;
}

/* ---------- 6. 화면 그리기 ---------- */
const SECTIONS = ["만화", "웹툰", "애니"];

/* "로맨스, 판타지" 같은 문자열을 ["로맨스", "판타지"]로 나눠요 */
function genresOf(w) {
  return (w.genre || "").split(",").map((g) => g.trim()).filter(Boolean);
}

/* 제목·장르·연재처·작가·한 줄 기록 어디에든 검색어가 들어 있으면 통과 */
function matches(w, q) {
  const key = q.trim().toLowerCase();
  if (!key) return true;
  const texts = [w.title, w.genre, w.platform, w.author, ...(w.logs || []).map((l) => l.text)];
  return texts.filter(Boolean).some((t) => t.toLowerCase().includes(key));
}

function resetFilters() {
  currentGenre = "전체";
  query = "";
  $("list-search").value = "";
}

/* 목록의 한 줄 (섹션 목록과 전체 검색 결과가 같이 씀) */
function workItem(w, showType) {
  return el("li", { class: w.type },
    el("button", { type: "button", "aria-current": String(w.id === selectedId), onclick: () => selectWork(w.id) },
      el("span", { class: "item-left" },
        w.image ? el("img", { class: "thumb", src: w.image, alt: "" }) : null,
        el("span", {},
          el("span", { class: "item-title", text: w.title }),
          showType ? el("span", { class: "item-genre", text: w.type }) : null,
          genresOf(w).map((g) => el("span", { class: "item-genre", text: g }))
        )
      ),
      el("span", { class: "item-meta", text: `${w.progress}${w.unit}까지 · ${w.status}` })
    )
  );
}

function render() {
  const inSection = currentSection !== null;
  $("home").hidden = inSection;
  $("section").hidden = !inSection;
  if (!inSection) { renderHome(); renderHomeResults(); return; }
  $("section-title").textContent = currentSection;
  $("m-platform-label").textContent = PLATFORM_LABEL[currentSection];
  $("m-platform").placeholder = PLATFORM_EXAMPLE[currentSection];
  $("m-start-label").textContent = START_LABEL[currentSection];
  fillKnownSelect();
  renderGenreFilter();
  renderList();
  renderDetail();
}

function renderGenreFilter() {
  const box = $("genre-filter");
  const inSection = works.filter((w) => w.type === currentSection);
  const present = GENRES.filter((g) => inSection.some((w) => genresOf(w).includes(g)));
  if (currentGenre !== "전체" && !present.includes(currentGenre)) currentGenre = "전체";
  box.replaceChildren();
  box.hidden = present.length === 0;
  ["전체", ...present].forEach((g) => {
    if (present.length === 0) return;
    box.append(el("button", {
      type: "button", "aria-pressed": String(g === currentGenre), text: g,
      onclick: () => { currentGenre = g; renderGenreFilter(); renderList(); },
    }));
  });
}

function renderHome() {
  SECTIONS.forEach((name) => {
    const n = works.filter((w) => w.type === name).length;
    $("count-" + name).textContent = n === 0 ? "아직 없어요" : `${n}개 등록`;
  });
}

function renderHomeResults() {
  const q = $("home-search").value;
  const ul = $("home-results");
  ul.replaceChildren();
  ul.hidden = !q.trim();
  if (!q.trim()) return;
  const found = works.filter((w) => matches(w, q));
  if (found.length === 0) { ul.append(el("li", { class: "empty", text: "검색 결과가 없어요." })); return; }
  found.forEach((w) => ul.append(workItem(w, true)));
}

function openSection(name) {
  currentSection = name;
  resetFilters();
  selectedId = null;
  closeAddPanel();
  render();
  window.scrollTo(0, 0);
}

function goHome() {
  currentSection = null;
  resetFilters();
  $("home-search").value = "";
  selectedId = null;
  closeAddPanel();
  render();
}

function closeAddPanel() {
  $("add-panel").hidden = true;
  $("add-btn").setAttribute("aria-expanded", "false");
  clearResults();
  $("preview").hidden = true;
  $("file-input").value = "";
  $("camera-input").value = "";
  pendingThumb = "";
}

function renderList() {
  const ul = $("list");
  const inSection = works.filter((w) => w.type === currentSection);
  const shown = inSection.filter((w) => (currentGenre === "전체" || genresOf(w).includes(currentGenre)) && matches(w, query));
  ul.replaceChildren();
  if (shown.length === 0) {
    const msg = inSection.length === 0
      ? `아직 등록한 ${currentSection} 작품이 없어요. 위의 '+ 추가하기'로 첫 작품을 넣어 보세요.`
      : "검색 결과가 없어요.";
    ul.append(el("li", { class: "empty", text: msg }));
    return;
  }
  shown.forEach((w) => ul.append(workItem(w, false)));
}

function selectWork(id) {
  const w = works.find((x) => x.id === id);
  if (w) currentSection = w.type;
  if (w && ((currentGenre !== "전체" && !genresOf(w).includes(currentGenre)) || !matches(w, query))) resetFilters();
  selectedId = id;
  closeAddPanel();
  render();
  $("detail").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderDetail() {
  const box = $("detail");
  const w = works.find((x) => x.id === selectedId);
  if (!w) { box.hidden = true; return; }

  const epInput = el("input", { type: "number", min: "0", id: "ep-input", value: String(w.progress), "aria-label": `현재 ${w.unit}` });
  const setProgress = (n) => {
    w.progress = Math.max(0, Number(n) || 0);
    saveWorks();
    renderList();
    epInput.value = String(w.progress);
    const logEp = $("log-ep");
    if (logEp) logEp.value = String(w.progress);
  };
  epInput.addEventListener("change", () => setProgress(epInput.value));

  const statusSel = el("select", { "aria-label": "상태" },
    ...["보는 중", "완결 감상", "보고 싶음", "잠시 멈춤"].map((s) => el("option", { value: s, text: s }))
  );
  statusSel.value = w.status;
  statusSel.addEventListener("change", () => { w.status = statusSel.value; saveWorks(); renderList(); });

  const genreBox = el("div", { class: "tabs", role: "group", "aria-label": "장르" });
  const drawGenreChips = () => {
    const cur = genresOf(w);
    genreBox.replaceChildren(...GENRES.map((g) => el("button", {
      type: "button", "aria-pressed": String(cur.includes(g)), text: g,
      onclick: () => {
        const next = cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g];
        w.genre = next.join(", ");
        saveWorks();
        drawGenreChips();
        renderGenreFilter();
        renderList();
      },
    })));
  };
  drawGenreChips();

  const firstInput = el("input", { type: "date", value: w.firstWatched || "", "aria-label": "처음 본 날" });
  firstInput.addEventListener("change", () => { w.firstWatched = firstInput.value; saveWorks(); });

  const logEp = el("input", { type: "number", min: "0", id: "log-ep", value: String(w.progress), "aria-label": `기록할 ${w.unit}` });
  const logText = el("input", { type: "text", maxlength: "80", placeholder: "한 줄 기록 (예: 이번 화 반전 미쳤다)", "aria-label": "한 줄 기록", required: "" });
  const form = el("form", {},
    logEp, logText, el("button", { type: "submit", text: "기록 남기기" })
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = logText.value.trim();
    if (!text) return;
    const ep = Math.max(0, Number(logEp.value) || 0);
    w.logs.unshift({ date: today(), ep, text });
    if (ep > w.progress) w.progress = ep;
    saveWorks();
    render();
  });

  const timeline = el("ul", { class: "timeline" },
    ...(w.logs.length === 0
      ? [el("li", { class: "empty", text: "아직 한 줄 기록이 없어요. 위에 첫 감상을 남겨 보세요." })]
      : w.logs.map((l) => el("li", {},
          el("span", { class: "when", text: l.date }),
          el("span", {}, el("span", { class: "ep", text: `${l.ep}${w.unit}` }), document.createTextNode(l.text))
        )))
  );

  const imgInput = el("input", { type: "file", accept: "image/*" });
  imgInput.addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const t = await makeThumb(f);
    if (t) { w.image = t; saveWorks(); render(); }
  });
  const imgBtn = el("label", { class: "img-btn" }, w.image ? "이미지 바꾸기" : "이미지 추가", imgInput);

  box.replaceChildren(
    el("div", { class: "detail-head" },
      w.image ? el("img", { class: "detail-img", src: w.image, alt: `${w.title} 표지` }) : null,
      el("div", {},
        el("h3", { text: w.title }),
        el("p", { class: "info", text: `${w.type} · ${infoLine(w) || "정보 없음"}` }),
        imgBtn
      )
    ),
    el("label", { class: "first-row" }, document.createTextNode("처음 본 날 "), firstInput),
    el("div", { class: "progress" },
      el("button", { type: "button", class: "ghost step", text: "−1", onclick: () => setProgress(w.progress - 1) }),
      epInput,
      el("span", { text: w.unit }),
      el("button", { type: "button", class: "step", text: "+1", onclick: () => setProgress(w.progress + 1) }),
      statusSel
    ),
    el("div", { class: "genre-row" }, el("span", { text: "장르" }), genreBox),
    form,
    timeline,
    el("div", { class: "detail-actions" },
      el("button", { type: "button", class: "danger", text: "이 작품 삭제", onclick: () => {
        if (!confirm(`'${w.title}'과(와) 기록을 모두 삭제할까요?`)) return;
        works = works.filter((x) => x.id !== w.id);
        selectedId = null;
        saveWorks();
        render();
      } })
    )
  );
  box.hidden = false;
}

/* ---------- 7. 이벤트 연결 ---------- */
function fillGenreSelect() {
  const sel = $("m-genre");
  GENRES.forEach((g) => sel.append(el("option", { value: g, text: g })));
}

function fillKnownSelect() {
  const sel = $("pick-known");
  sel.replaceChildren();
  const names = Object.keys(WORKS_DB).filter((n) => WORKS_DB[n].type === currentSection);
  names.forEach((name) => sel.append(el("option", { value: name, text: name })));
  if (names.length === 0) sel.append(el("option", { value: "", text: "고를 수 있는 작품이 없어요" }));
  $("btn-pick").disabled = names.length === 0;
}

async function handleFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  const img = $("preview");
  if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
  const url = URL.createObjectURL(file);
  img.dataset.url = url;
  img.src = url;
  img.hidden = false;
  pendingThumb = "";
  makeThumb(file).then((t) => { pendingThumb = t; });
  try { await img.decode(); } catch (err) { /* 일부 브라우저는 decode 실패해도 표시는 됨 */ }
  classify();
}
$("file-input").addEventListener("change", handleFile);
$("camera-input").addEventListener("change", handleFile);

$("btn-pick").addEventListener("click", () => addFromDb($("pick-known").value));

$("manual-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const title = $("m-title").value.trim();
  if (!title) return;
  if (works.find((w) => w.title === title)) { selectWork(works.find((w) => w.title === title).id); return; }
  const type = currentSection;
  addWork({
    title,
    type,
    genre: $("m-genre").value,
    platform: $("m-platform").value.trim(),
    startDate: $("m-start").value,
    author: "",
    unit: type === "만화" ? "권" : "화",
  });
  e.target.reset();
});

document.querySelectorAll("[data-section]").forEach((b) => {
  b.addEventListener("click", () => openSection(b.dataset.section));
});
$("btn-home").addEventListener("click", goHome);
$("list-search").addEventListener("input", (e) => { query = e.target.value; renderList(); });
$("home-search").addEventListener("input", renderHomeResults);
$("add-btn").addEventListener("click", () => {
  const panel = $("add-panel");
  panel.hidden = !panel.hidden;
  $("add-btn").setAttribute("aria-expanded", String(!panel.hidden));
  if (!panel.hidden) statusIdle();
});

/* ---------- 8. 시작 ---------- */
fillGenreSelect();
render();