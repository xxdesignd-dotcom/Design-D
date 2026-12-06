// 화면을 그리는 코드입니다. 작품 목록은 data.js와 Sanity에 있습니다.

// Design:D 로고가 쉬어 있는 시간(초).
// 앞에서부터 한 번씩 쓰고, 마지막 숫자는 그 뒤로 계속 쓴다.
const LOGO_REST_SECONDS = [4, 8];

// 호버 영상(mp4) 재생 속도. 1이 원래 속도입니다.
const HOVER_PLAYBACK_RATE = 1;

// 카카오톡 오픈채팅. 이 값만 바꾸면 로고와 오른쪽 아래 아이콘이 같이 바뀝니다.
const KAKAO_URL = "https://open.kakao.com/o/s8ir54Zi";
const WHOAMD_URL = "https://who-d.designd.me";

// 작품 그리드. 열 간격 20px, 같은 열 안에서 카드와 다음 카드 태그 사이 17px.
const GRID_COLUMN_GAP = 20;
const GRID_CARD_GAP = 17;

const FILTERS = document.querySelectorAll(".filter");
const GRID = document.getElementById("grid");

const config =
  typeof SANITY_CONFIG === "undefined"
    ? { projectId: "", dataset: "production", apiVersion: "2021-10-21" }
    : SANITY_CONFIG;

const fallbackProjects =
  typeof FALLBACK_PROJECTS === "undefined" ? [] : FALLBACK_PROJECTS;

let projects = [];
let activeCategory = null;

const SANITY_QUERY = `*[_type == "project"] | order(orderRank asc) {
  "id": _id,
  title,
  subtitle,
  client,
  year,
  categories,
  scope,
  orderRank,
  description,
  coverImage {
    crop,
    "url": asset->url,
    "width": asset->metadata.dimensions.width,
    "height": asset->metadata.dimensions.height
  },
  "videoUrl": hoverVideo.asset->url,
  "videoName": hoverVideo.asset->originalFilename,
  detailMedia[] {
    _key,
    _type,
    crop,
    "url": asset->url,
    "width": asset->metadata.dimensions.width,
    "height": asset->metadata.dimensions.height,
    gapEnabled,
    images[] {
      _key,
      crop,
      "url": asset->url,
      "width": asset->metadata.dimensions.width,
      "height": asset->metadata.dimensions.height
    },
    foldType,
    panelWidth1,
    panelWidth2,
    panelWidth3,
    panelWidth4,
    outsideImage {
      crop,
      "url": asset->url,
      "width": asset->metadata.dimensions.width,
      "height": asset->metadata.dimensions.height
    },
    insideImage {
      crop,
      "url": asset->url,
      "width": asset->metadata.dimensions.width,
      "height": asset->metadata.dimensions.height
    }
  }
}`;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function tidyBreaks(value) {
  const lines = String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""));
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start] === "") start += 1;
  while (end > start && lines[end - 1] === "") end -= 1;
  return lines.slice(start, end).join("\n");
}

function oneLine(value) {
  return tidyBreaks(value).replace(/\n+/g, " ");
}

function textList(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function presentProject(project) {
  if (!project) return project;
  return {
    ...project,
    title: tidyBreaks(project.title),
    subtitle: project.subtitle ? tidyBreaks(project.subtitle) : "",
    categories: textList(project.categories),
    scope: textList(project.scope),
  };
}

function sortedProjects(list) {
  return list.slice().sort((a, b) => {
    if (typeof a.order === "number" && typeof b.order === "number") {
      return a.order - b.order;
    }
    const left = String(a.order || "");
    const right = String(b.order || "");
    if (left < right) return -1;
    if (left > right) return 1;
    return 0;
  });
}

// Sanity crop은 각 변에서 잘라낸 비율(0~1)입니다.
// left가 0.1이면 왼쪽 10%를 잘라낸 것입니다.
// 그 비율을 원본 픽셀에 곱해 rect=왼쪽,위,너비,높이 로 붙입니다.
function rectFromCrop(width, height, crop) {
  if (!crop) return null;

  const leftRatio = Number(crop.left) || 0;
  const rightRatio = Number(crop.right) || 0;
  const topRatio = Number(crop.top) || 0;
  const bottomRatio = Number(crop.bottom) || 0;

  if (leftRatio === 0 && rightRatio === 0 && topRatio === 0 && bottomRatio === 0) {
    return null;
  }

  let left = Math.round(width * leftRatio);
  let top = Math.round(height * topRatio);
  let rectWidth = Math.round(width * (1 - leftRatio - rightRatio));
  let rectHeight = Math.round(height * (1 - topRatio - bottomRatio));

  left = Math.min(Math.max(left, 0), width - 1);
  top = Math.min(Math.max(top, 0), height - 1);
  rectWidth = Math.min(Math.max(rectWidth, 1), width - left);
  rectHeight = Math.min(Math.max(rectHeight, 1), height - top);

  return { left, top, width: rectWidth, height: rectHeight };
}

function imageUrlWithRect(url, rect) {
  const value = `rect=${rect.left},${rect.top},${rect.width},${rect.height}`;
  return url.includes("?") ? `${url}&${value}` : `${url}?${value}`;
}

function isSanityImage(url) {
  return /cdn\.sanity\.io/i.test(String(url || ""));
}

function withSanityFit(url, w, q) {
  const value = String(url || "");
  if (!isSanityImage(value)) return value;
  const stripped = value
    .replace(/([?&])(?:w|h|q|auto|fit)=[^&]*/g, "$1")
    .replace(/[?&]+$/g, "")
    .replace(/\?&/g, "?")
    .replace(/&&+/g, "&");
  const extra = `w=${w}&auto=format&q=${q}`;
  return stripped.includes("?") ? `${stripped}&${extra}` : `${stripped}?${extra}`;
}

const CARD_FIT = { w: 1200, q: 80 };
const DETAIL_FIT = { w: 2000, q: 85 };

function sharpenDetailImage(img) {
  if (!mobileLayout() || !img || img.dataset.sharpened === "1") return;
  const src = img.currentSrc || img.src;
  if (!isSanityImage(src) || !(img.naturalWidth > 0)) return;
  const need = window.innerWidth * 3;
  const asked = Number((src.match(/[?&]w=(\d+)/) || [])[1] || 0);
  img.dataset.sharpened = "1";
  if (img.naturalWidth >= need || asked >= DETAIL_FIT.w) return;
  const base = src.split("?")[0];
  const rect = (src.match(/[?&](rect=[^&]+)/) || [])[1];
  img.src = withSanityFit(rect ? `${base}?${rect}` : base, DETAIL_FIT.w, DETAIL_FIT.q);
}

function imageFromCover(cover, fit = CARD_FIT) {
  if (!cover || !cover.url || !cover.width || !cover.height) return null;

  const rect = rectFromCrop(cover.width, cover.height, cover.crop);
  const base = rect ? imageUrlWithRect(cover.url, rect) : cover.url;
  return {
    src: withSanityFit(base, fit.w, fit.q),
    base,
    width: rect ? rect.width : cover.width,
    height: rect ? rect.height : cover.height,
  };
}

function imageRecord(source, fit = CARD_FIT) {
  if (!source) return null;
  if (source.src) {
    const base = String(source.src);
    return {
      src: withSanityFit(base, fit.w, fit.q),
      base,
      width: Number(source.width) || 0,
      height: Number(source.height) || 0,
    };
  }
  return imageFromCover(source, fit);
}

function cardSrcSet(base) {
  if (!isSanityImage(base)) return "";
  return [600, 900, 1200].map((w) => `${withSanityFit(base, w, CARD_FIT.q)} ${w}w`).join(", ");
}

function yearText(value) {
  if (value === null || value === undefined || value === "") return "";
  const number = Number(value);
  if (!Number.isFinite(number)) return "";
  return String(Math.trunc(number));
}

function detailFromSanity(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => {
      if (!item) return null;
      if (item._type === "detailSlide") {
        const images = (item.images || []).map((image) => imageRecord(image, DETAIL_FIT)).filter(Boolean);
        if (!images.length) return null;
        return { type: "slide", images, gap: Boolean(item.gapEnabled) };
      }
      if (item._type === "detailLeaflet") {
        const outside = imageRecord(item.outsideImage, DETAIL_FIT);
        const inside = imageRecord(item.insideImage, DETAIL_FIT);
        if (!outside || !inside) return null;
        return {
          type: "leaflet",
          fold: item.foldType || "closedGate",
          widths: leafletWidths([item.panelWidth1, item.panelWidth2, item.panelWidth3, item.panelWidth4]),
          outside,
          inside,
        };
      }
      const image = imageRecord(item, DETAIL_FIT);
      if (!image) return null;
      return { type: "image", image };
    })
    .filter(Boolean);
}

function normalizeSanityProject(doc) {
  if (!doc || !doc.title) return null;

  const image = imageFromCover(doc.coverImage);
  return presentProject({
    id: String(doc.id || oneLine(doc.title)),
    title: String(doc.title),
    subtitle: doc.subtitle ? String(doc.subtitle) : "",
    client: doc.client ? String(doc.client) : "",
    year: yearText(doc.year),
    categories: textList(doc.categories),
    scope: textList(doc.scope),
    order: typeof doc.orderRank === "string" ? doc.orderRank : "",
    description: Array.isArray(doc.description) ? doc.description : [],
    detailMedia: detailFromSanity(doc.detailMedia),
    image: image || { src: "", width: 4, height: 5 },
    video: doc.videoUrl ? String(doc.videoUrl) : "",
    videoName: doc.videoName ? String(doc.videoName) : "",
  });
}

async function loadProjects() {
  const projectId = String(config.projectId || "").trim();
  if (!projectId) return sortedProjects(fallbackProjects).map(presentProject);

  const dataset = String(config.dataset || "production").trim();
  const apiVersion = config.apiVersion || "2021-10-21";
  const endpoint =
    `https://${projectId}.api.sanity.io/v${apiVersion}/data/query/${dataset}` +
    `?query=${encodeURIComponent(SANITY_QUERY)}`;

  try {
    const response = await fetch(endpoint);
    if (!response.ok) throw new Error("Sanity 응답 오류");
    const payload = await response.json();
    const list = Array.isArray(payload.result) ? payload.result : [];
    const next = list.map(normalizeSanityProject).filter(Boolean);
    if (!next.length) return sortedProjects(fallbackProjects).map(presentProject);
    return sortedProjects(next);
  } catch (error) {
    console.info("Sanity에서 작품을 불러오지 못해 임시 데이터로 보여 줍니다.");
    return sortedProjects(fallbackProjects).map(presentProject);
  }
}

function renderProjects(list) {
  GRID.innerHTML = list
    .map((project, index) => {
      const width = project.image.width || 4;
      const height = project.image.height || 5;
      const tags = (project.categories || [])
        .map((category) => `<span>${escapeHtml(category)}</span>`)
        .join("");
      const srcset = cardSrcSet(project.image.base || project.image.src);
      const image = project.image.src
        ? `<img src="${escapeHtml(project.image.src)}"${
            srcset
              ? ` srcset="${escapeHtml(srcset)}" sizes="(max-width: 700px) 100vw, (max-width: 900px) 50vw, 25vw"`
              : ""
          } alt="${escapeHtml(oneLine(project.title))}" width="${width}" height="${height}" decoding="async" loading="${
            index < 4 ? "eager" : "lazy"
          }" />`
        : "";
      const video = hoverMarkup(project.video, project.videoName);

      return `
        <article
          class="card"
          data-project-id="${escapeHtml(project.id)}"
          data-categories="${escapeHtml((project.categories || []).join("|"))}"
          data-cover-width="${width}"
          data-cover-height="${height}"
        >
          <p class="card-tags">${tags}</p>
          <div class="card-media" style="aspect-ratio: ${width} / ${height}">
            ${image}
            ${video}
            <span class="card-shade" aria-hidden="true"></span>
            <span class="card-client">${escapeHtml(project.client)}</span>
          </div>
          <button
            type="button"
            class="card-hit"
            data-project-id="${escapeHtml(project.id)}"
            aria-label="${escapeHtml(oneLine(project.title))} 상세 보기"
          ></button>
        </article>
      `;
    })
    .join("");

  GRID.querySelectorAll(".card-media > img:not(.card-hover-gif)").forEach((img) => {
    const recover = () => {
      if (img.dataset.retried === "1") {
        img.hidden = true;
        return;
      }
      img.dataset.retried = "1";
      const src = img.getAttribute("src");
      const set = img.getAttribute("srcset");
      img.removeAttribute("src");
      if (set) img.removeAttribute("srcset");
      if (set) img.setAttribute("srcset", set);
      if (src) img.setAttribute("src", src);
    };
    img.addEventListener("error", recover);
    if (img.complete && img.naturalWidth === 0) recover();
  });

  preloadHoverVideos();
  syncMobilePreload();
}

function hoverFileName(src, name) {
  if (name) return String(name);
  const path = String(src || "").split("?")[0].split("#")[0];
  return path.split("/").pop() || path;
}

function hoverIsGif(src, name) {
  return /\.gif$/i.test(hoverFileName(src, name));
}

function hoverPlaysOnce(src, name) {
  return /once/i.test(hoverFileName(src, name));
}

function hoverMarkup(src, name) {
  if (!src) return "";
  const safe = escapeHtml(src);
  if (hoverIsGif(src, name)) {
    return `<img class="card-hover-gif" alt="" data-src="${safe}" />`;
  }
  const once = hoverPlaysOnce(src, name) ? "1" : "0";
  const loop = once === "1" ? "" : " loop";
  return `<video muted playsinline preload="none"${loop} data-src="${safe}" data-once="${once}"></video>`;
}

let hoverPageReady = document.readyState === "complete";

function preloadHoverVideos() {
  if (!hoverPageReady || !GRID || mobileLayout()) return;
  GRID.querySelectorAll("video[data-src]").forEach((video) => {
    video.muted = true;
    video.playsInline = true;
    video.loop = video.dataset.once !== "1";
    video.playbackRate = HOVER_PLAYBACK_RATE;
    video.preload = "auto";
    if (video.getAttribute("src")) return;
    video.src = video.dataset.src;
    video.load();
  });
}

window.addEventListener("load", () => {
  hoverPageReady = true;
  preloadHoverVideos();
  syncMobilePreload();
});

// 4열, 900px 이하는 2열, 700px 이하는 1열. 작품 순서대로, 그 순간 가장 짧은 열에 넣는다.
// 이미지 높이는 불러오기 전에 커버 비율로 계산한다. 비율에는 Sanity 크롭이 이미 반영되어 있다.
function mobileLayout() {
  return window.matchMedia("(max-width: 700px)").matches;
}

function gridColumnCount() {
  if (mobileLayout()) return 1;
  return window.matchMedia("(max-width: 900px)").matches ? 2 : 4;
}

let laidOutWidth = -1;
let laidOutColumns = -1;

function layoutGrid() {
  if (!GRID) return;

  const columns = gridColumnCount();
  const gridWidth = GRID.clientWidth;
  laidOutWidth = gridWidth;
  laidOutColumns = columns;

  const cards = [...GRID.querySelectorAll(".card")];
  const visible = cards.filter((card) => !card.hidden);

  cards.forEach((card) => {
    if (!card.hidden) return;
    card.style.width = "";
    card.style.left = "";
    card.style.top = "";
    const media = card.querySelector(".card-media");
    if (media) media.style.height = "";
  });

  if (!visible.length || gridWidth <= 0) {
    GRID.style.height = "0px";
    return;
  }

  const columnWidth = (gridWidth - GRID_COLUMN_GAP * (columns - 1)) / columns;
  const heights = Array(columns).fill(0);

  visible.forEach((card) => {
    const coverWidth = Number(card.dataset.coverWidth) || 4;
    const coverHeight = Number(card.dataset.coverHeight) || 5;
    const media = card.querySelector(".card-media");
    card.style.width = `${columnWidth}px`;
    if (media) {
      media.style.height = `${columnWidth * (coverHeight / coverWidth)}px`;
    }
  });

  visible.forEach((card) => {
    let shortest = 0;
    for (let index = 1; index < columns; index += 1) {
      if (heights[index] < heights[shortest]) shortest = index;
    }

    const left = shortest * (columnWidth + GRID_COLUMN_GAP);
    const top = heights[shortest];
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
    heights[shortest] = top + card.getBoundingClientRect().height + GRID_CARD_GAP;
  });

  GRID.style.height = `${Math.max(Math.max(...heights) - GRID_CARD_GAP, 0)}px`;
}

function applyFilter() {
  FILTERS.forEach((button) => {
    const on = button.dataset.filter === activeCategory;
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  });

  GRID.querySelectorAll(".card").forEach((card) => {
    const categories = (card.getAttribute("data-categories") || "")
      .split("|")
      .filter(Boolean);
    const visible = !activeCategory || categories.includes(activeCategory);
    card.hidden = !visible;
    if (!visible) {
      if (mobileLayout()) {
        if (mobileTapCard === card) mobileTapCard = null;
        unloadTapMedia(card);
      } else if (!hoverFinished(card)) stopVideo(card);
    }
  });

  layoutGrid();
  syncMobileHover();
  syncMobilePreload();
}

function playGif(card, gif) {
  const src = gif.dataset.src;
  if (!src) return;

  if (!gif.dataset.guarded) {
    gif.dataset.guarded = "1";
    gif.addEventListener("error", () => {
      if (gif.getAttribute("src")) gif.remove();
    });
  }

  const show = () => card.classList.add("is-playing");
  if (gif.getAttribute("src") !== src) {
    gif.addEventListener("load", show, { once: true });
    gif.src = src;
    return;
  }
  show();
}

function showHoverVideo(card, video, token) {
  if (card.dataset.hoverToken !== token) return;
  video.muted = true;
  video.playsInline = true;
  video.loop = video.dataset.once !== "1";
  video.playbackRate = HOVER_PLAYBACK_RATE;
  const playing = video.play();
  if (!playing) return;
  playing
    .then(() => {
      if (card.dataset.hoverToken !== token) {
        video.pause();
        return;
      }
      card.classList.add("is-playing");
    })
    .catch((error) => {
      console.log("hover-play-rejected", error && error.name, error && error.message);
    });
}

function playVideo(card) {
  const gif = card.querySelector(".card-hover-gif");
  if (gif) {
    playGif(card, gif);
    return;
  }

  const video = card.querySelector("video");
  if (!video || !video.dataset.src) return;

  if (!video.dataset.armed) {
    video.dataset.armed = "1";
    video.addEventListener("error", () => {
      if (video.getAttribute("src")) video.remove();
    });
  }

  const token = String((Number(card.dataset.hoverToken) || 0) + 1);
  card.dataset.hoverToken = token;

  const fromStart = () => {
    if (card.dataset.hoverToken !== token) return;
    if (video.currentTime > 0.05) {
      const onSeeked = () => {
        if (card.dataset.hoverToken !== token) return;
        showHoverVideo(card, video, token);
      };
      video.addEventListener("seeked", onSeeked, { once: true });
      try {
        video.currentTime = 0;
      } catch (error) {
        video.removeEventListener("seeked", onSeeked);
        showHoverVideo(card, video, token);
      }
      return;
    }
    showHoverVideo(card, video, token);
  };

  if (!video.getAttribute("src")) {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.playbackRate = HOVER_PLAYBACK_RATE;
    video.addEventListener("loadeddata", fromStart, { once: true });
    video.src = video.dataset.src;
    video.load();
    return;
  }

  fromStart();
}

function stopVideo(card) {
  card.dataset.hoverToken = String((Number(card.dataset.hoverToken) || 0) + 1);
  card.classList.remove("is-playing");

  const gif = card.querySelector(".card-hover-gif");
  if (gif) {
    gif.removeAttribute("src");
    return;
  }

  const video = card.querySelector("video");
  if (!video) return;
  video.pause();
  try {
    video.currentTime = 0;
  } catch (error) {
    /* 아직 재생 준비가 안 된 영상은 되감기를 건너뜁니다. */
  }
}

function hoverFinished(card) {
  const video = card.querySelector("video");
  if (video) return video.dataset.once === "1" && video.dataset.played === "1";
  const gif = card.querySelector(".card-hover-gif");
  return Boolean(gif && /once/i.test(gif.dataset.src || "") && gif.dataset.played === "1");
}

function cardHasHover(card) {
  return Boolean(card.querySelector("video[data-src], .card-hover-gif[data-src]"));
}

let mobileTapCard = null;
let mobileTapBlockClick = false;

function unloadTapMedia(card) {
  if (!card) return;
  card.dataset.tapToken = String((Number(card.dataset.tapToken) || 0) + 1);
  card.classList.remove("is-playing");
  const gif = card.querySelector(".card-hover-gif");
  if (gif) gif.removeAttribute("src");
  const video = card.querySelector("video");
  if (!video) return;
  video.pause();
  if (video.getAttribute("src")) {
    video.removeAttribute("src");
    video.load();
  }
}

function resetAllMobileTaps() {
  mobileTapCard = null;
  if (!GRID) return;
  GRID.querySelectorAll(".card").forEach((card) => {
    card.dataset.tapFailed = "";
    unloadTapMedia(card);
  });
}

function failMobileTap(card) {
  unloadTapMedia(card);
  card.dataset.tapFailed = "1";
  if (mobileTapCard === card) mobileTapCard = null;
}

function cardBeyondPreload(card) {
  const box = card.getBoundingClientRect();
  const view = window.innerHeight || 1;
  return box.bottom < -view * 2 || box.top > view + view * 2;
}

function pauseOtherTaps(card) {
  if (!GRID) return;
  GRID.querySelectorAll(".card").forEach((other) => {
    if (other === card) return;
    other.classList.remove("is-playing");
    const video = other.querySelector("video");
    if (!video) return;
    video.pause();
    try {
      video.currentTime = 0;
    } catch (error) {
      /* 아직 준비되지 않은 영상은 되감기를 건너뜁니다. */
    }
  });
}

function primeHover(card) {
  const video = card.querySelector("video[data-src]");
  if (video) {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.loop = video.dataset.once !== "1";
    video.playbackRate = HOVER_PLAYBACK_RATE;
    if (video.getAttribute("src") !== video.dataset.src) video.src = video.dataset.src;
    return;
  }
  const gif = card.querySelector(".card-hover-gif[data-src]");
  if (gif && gif.getAttribute("src") !== gif.dataset.src) gif.src = gif.dataset.src;
}

function mobilePreloadCards() {
  if (!GRID) return [];
  const cards = [...GRID.querySelectorAll(".card")].filter((card) => !card.hidden);
  if (!cards.length) return [];
  const view = window.innerHeight || 1;
  let best = 0;
  let bestDist = Infinity;
  cards.forEach((card, index) => {
    const box = card.getBoundingClientRect();
    const dist = Math.abs((box.top + box.bottom) / 2 - view / 2);
    if (dist < bestDist) {
      bestDist = dist;
      best = index;
    }
  });
  return [cards[best], cards[best + 1]].filter(Boolean);
}

function syncMobilePreload() {
  if (!mobileLayout() || !GRID || document.body.classList.contains("is-work-open")) return;
  const keep = new Set(mobilePreloadCards().filter((card) => cardHasHover(card)));
  if (mobileTapCard && !cardBeyondPreload(mobileTapCard)) keep.add(mobileTapCard);
  GRID.querySelectorAll(".card").forEach((card) => {
    if (!cardHasHover(card)) return;
    if (keep.has(card)) {
      primeHover(card);
      return;
    }
    const video = card.querySelector("video");
    const gif = card.querySelector(".card-hover-gif");
    const loaded = (video && video.getAttribute("src")) || (gif && gif.getAttribute("src"));
    if (!loaded) return;
    if (card === mobileTapCard) mobileTapCard = null;
    unloadTapMedia(card);
  });
}

function beginMobileTap(card) {
  pauseOtherTaps(card);
  mobileTapCard = card;
  card.dataset.tapFailed = "";
  const token = String((Number(card.dataset.tapToken) || 0) + 1);
  card.dataset.tapToken = token;
  const alive = () => card.dataset.tapToken === token && mobileTapCard === card;
  const started = performance.now();

  const gif = card.querySelector(".card-hover-gif");
  if (gif && gif.dataset.src) {
    const show = () => {
      if (!alive()) return;
      card.classList.add("is-playing");
      console.log("tap-to-playing", `${Math.round(performance.now() - started)}ms`);
    };
    if (gif.getAttribute("src") === gif.dataset.src && gif.complete && gif.naturalWidth > 0) {
      show();
      return;
    }
    gif.addEventListener("error", () => {
      if (alive()) failMobileTap(card);
    }, { once: true });
    gif.addEventListener("load", show, { once: true });
    gif.src = gif.dataset.src;
    return;
  }

  const video = card.querySelector("video");
  if (!video || !video.dataset.src) {
    failMobileTap(card);
    return;
  }
  console.log("tap-pointerdown", card.dataset.projectId || "");
  video.muted = true;
  video.playsInline = true;
  video.loop = video.dataset.once !== "1";
  video.preload = "auto";
  video.playbackRate = HOVER_PLAYBACK_RATE;
  const fail = (error) => {
    if (card.dataset.tapToken !== token) return;
    if (error) console.log("tap-play-rejected", error.name, error.message);
    failMobileTap(card);
  };
  video.addEventListener("error", () => fail(), { once: true });
  video.addEventListener("ended", () => {
    if (!alive() || video.dataset.once !== "1") return;
    video.pause();
    card.classList.add("is-playing");
  });
  video.addEventListener("playing", () => {
    if (!alive()) return;
    card.classList.add("is-playing");
    console.log("tap-to-playing", `${Math.round(performance.now() - started)}ms`);
  }, { once: true });
  const startPlay = () => {
    if (!alive()) return;
    const running = video.play();
    if (!running) {
      fail();
      return;
    }
    running.catch((error) => {
      console.log("tap-play-rejected", error && error.name, error && error.message);
      if (!alive() || video.readyState < 2) return;
      fail(error);
    });
  };
  if (video.getAttribute("src") !== video.dataset.src) video.src = video.dataset.src;
  startPlay();
  if (video.readyState < 2) video.addEventListener("loadeddata", startPlay, { once: true });
}

function mobileTapShouldOpen(card) {
  if (!cardHasHover(card)) return true;
  if (card.dataset.tapFailed === "1") return true;
  if (mobileTapCard === card) return true;
  if (card.classList.contains("is-playing")) return true;
  const video = card.querySelector("video");
  return Boolean(video && video.getAttribute("src") && !video.paused);
}

function watchMobileTapLeave() {
  if (!mobileLayout() || !mobileTapCard) return;
  if (!cardBeyondPreload(mobileTapCard)) return;
  const card = mobileTapCard;
  mobileTapCard = null;
  unloadTapMedia(card);
}

function chooseMobileHover() {
  if (!mobileLayout()) return;
  resetAllMobileTaps();
  syncMobilePreload();
}

function syncMobileHover() {
  if (mobileHoverObserver) {
    mobileHoverObserver.disconnect();
    mobileHoverObserver = null;
  }
  if (!GRID) return;
  if (!mobileLayout()) {
    if (mobileHoverActive) {
      GRID.querySelectorAll(".card").forEach((card) => {
        card.dataset.mobileVisible = "0";
        stopVideo(card);
      });
    }
    mobileHoverActive = false;
  }
}

let mobileHoverObserver = null;
let mobileHoverActive = false;

function bindMobileHover() {
  const main = document.querySelector("main");
  if (main) {
    main.addEventListener(
      "scroll",
      () => {
        watchMobileTapLeave();
        syncMobilePreload();
      },
      { passive: true }
    );
  }
  const query = window.matchMedia("(max-width: 700px)");
  const onChange = () => {
    syncHeaderOffset();
    syncTopFadeShape();
    layoutGrid();
    syncMobileHover();
    syncMobilePopupLogo();
    syncLogoLink();
    if (!mobileLayout()) preloadHoverVideos();
    else {
      resetAllMobileTaps();
      syncMobilePreload();
    }
  };
  if (query.addEventListener) query.addEventListener("change", onChange);
  else query.addListener(onChange);
}

function bindGrid() {
  GRID.addEventListener("mouseover", (event) => {
    if (mobileLayout()) return;
    const card = event.target.closest(".card");
    if (!card || card.hidden) return;
    if (card.contains(event.relatedTarget)) return;
    playVideo(card);
  });

  GRID.addEventListener("mouseout", (event) => {
    if (mobileLayout()) return;
    const card = event.target.closest(".card");
    if (!card) return;
    if (card.contains(event.relatedTarget)) return;
    stopVideo(card);
  });

  // 상세 팝업은 designd:open-project 를 받아 연다.
  GRID.addEventListener("pointerdown", (event) => {
    if (!mobileLayout() || event.pointerType !== "touch") return;
    mobileTapBlockClick = false;
    if (event.button !== 0) return;
    const hit = event.target.closest("[data-project-id]");
    if (!hit) return;
    const card = hit.closest(".card");
    if (!card || !cardHasHover(card) || mobileTapShouldOpen(card)) return;
    beginMobileTap(card);
    mobileTapBlockClick = true;
  });

  GRID.addEventListener("click", (event) => {
    const hit = event.target.closest("[data-project-id]");
    if (!hit) return;
    const card = hit.closest(".card");
    if (mobileLayout() && mobileTapBlockClick) {
      mobileTapBlockClick = false;
      return;
    }
    if (mobileLayout() && card && !mobileTapShouldOpen(card)) {
      beginMobileTap(card);
      return;
    }
    const id = hit.dataset.projectId;
    const project = projects.find((item) => item.id === id) || null;
    window.dispatchEvent(
      new CustomEvent("designd:open-project", {
        detail: { id, project },
      })
    );
  });
}

function bindFilters() {
  FILTERS.forEach((button) => {
    button.addEventListener("click", () => {
      if (document.body.classList.contains("is-work-open")) requestCloseWork();
      const category = button.dataset.filter;
      activeCategory = activeCategory === category ? null : category;
      applyFilter();
    });
  });
}

function syncHeaderOffset() {
  const header = document.querySelector(".header");
  if (!header) return;
  if (mobileLayout()) {
    const bar = Math.ceil(header.getBoundingClientRect().height);
    document.documentElement.style.setProperty("--header-offset", `${bar}px`);
    return;
  }
  // 버튼을 줄이기 전 첫 화면 여백. 헤더가 그보다 높아지면 카드가 가려지지 않게 더 내린다.
  const kept = 104;
  const needed = header.offsetHeight + 28;
  document.documentElement.style.setProperty(
    "--header-offset",
    `${Math.max(needed, kept)}px`
  );
}

// 로고 모션
// 쉬는 시간이 끝나면 한 번 움직인다.
// 접힘 0.5초 → 0.3초 뒤 콜론만 깜빡(감기 0.07초, 뜨기 0.1초) → :D 로 0.8초 → 펼침 0.5초
// 상세 팝업이 열리면 하단 로고가 :D로 접히며 왼쪽 아래로 0.4초 이동한 뒤 깜빡인다.
// 닫힐 때는 깜빡임을 멈추고, 시트가 내려가는 0.4초 동안 가운데로 돌아온 다음 펼친다.

const LOGO_TIMING = {
  collapse: 500,
  preBlink: 300,
  close: 70,
  open: 100,
  hold2: 800,
  expand: 500,
};

const LOGO = document.getElementById("logo");
const LOGO_ANCHOR = document.getElementById("logo-anchor");
const LOGO_CLIP = document.getElementById("logo-design-clip");
const LOGO_DESIGN = document.getElementById("logo-design");
const LOGO_COLON = document.getElementById("logo-colon");
const MEASURE_DESIGN = document.getElementById("measure-design");
const MEASURE_COLON = document.getElementById("measure-colon");
const MEASURE_D = document.getElementById("measure-d");

const LOGO_SLIDE = "cubic-bezier(0.65, 0, 0.35, 1)";
const LOGO_BLINK_CLOSE = "cubic-bezier(0.4, 0, 1, 1)";
const LOGO_BLINK_OPEN = "cubic-bezier(0, 0, 0.2, 1)";

let logoAnimations = [];
let logoResizeTimer = 0;
let logoRestTimer = 0;
let logoBlinkTimer = 0;
let logoPlaceTimer = 0;
let logoRestStep = 0;
let logoRun = 0;
let logoMode = "main";
let logoPhase = "bottom";
let logoRevealAt = 0;

const LOGO_HIDE_MS = 150;
const LOGO_POP_MS = 250;
const LOGO_SHEET_MS = 400;
const LOGO_POP_EASE = "cubic-bezier(0.34, 1.45, 0.64, 1)";

function logoTotal() {
  return Object.values(LOGO_TIMING).reduce((sum, value) => sum + value, 0);
}

function logoVisualScale() {
  const transform = getComputedStyle(LOGO).transform;
  if (!transform || transform === "none") return 1;
  const scale = new DOMMatrix(transform).a;
  return scale > 0 ? scale : 0;
}

function measureLogo() {
  const scale = logoVisualScale();
  const box = (el) => {
    if (scale < 0.001) {
      const left = el.offsetLeft;
      const width = el.offsetWidth;
      return { left, right: left + width, width };
    }
    const rect = el.getBoundingClientRect();
    return { left: rect.left / scale, right: rect.right / scale, width: rect.width / scale };
  };
  const designRect = box(MEASURE_DESIGN);
  const colonRect = box(MEASURE_COLON);
  const dRect = box(MEASURE_D);
  const designWidth = designRect.width;
  const gap = colonRect.left - designRect.right;
  const faceWidth = dRect.right - colonRect.left;
  const restX = (designWidth + gap - faceWidth) / 2;
  const collapsedX = -faceWidth / 2;
  return { designWidth, gap, faceWidth, restX, collapsedX };
}

function stopLogoMotion() {
  logoAnimations.forEach((animation) => animation.cancel());
  logoAnimations = [];
  [LOGO_ANCHOR, LOGO_DESIGN, LOGO_COLON].forEach((element) => {
    element.getAnimations().forEach((animation) => animation.cancel());
  });
}

function applyLogoPose(metrics) {
  LOGO_CLIP.style.width = `${metrics.designWidth}px`;
  LOGO_CLIP.style.marginRight = `${metrics.gap}px`;
  LOGO_ANCHOR.style.transform = `translateX(${metrics.restX}px)`;
  LOGO_DESIGN.style.transform = "translateX(0px)";
  LOGO_COLON.style.transform = "scaleX(1)";
}

function applyCollapsedPose(metrics) {
  LOGO_CLIP.style.width = `${metrics.designWidth}px`;
  LOGO_CLIP.style.marginRight = `${metrics.gap}px`;
  LOGO_ANCHOR.style.transform = `translateX(${metrics.collapsedX}px)`;
  LOGO_DESIGN.style.transform = `translateX(${metrics.designWidth}px)`;
  LOGO_COLON.style.transform = "scaleX(1)";
}

function pinLogoPose(metrics, pose) {
  LOGO_CLIP.style.width = `${metrics.designWidth}px`;
  LOGO_CLIP.style.marginRight = `${metrics.gap}px`;
  LOGO_ANCHOR.style.transform = `translateX(${pose.anchorX}px)`;
  LOGO_DESIGN.style.transform = `translateX(${pose.designX}px)`;
  LOGO_COLON.style.transform = `scaleX(${pose.colonScale})`;
}

function logoMatrix(element) {
  const transform = getComputedStyle(element).transform;
  if (!transform || transform === "none") return new DOMMatrix();
  return new DOMMatrix(transform);
}

function currentLogoPose() {
  return {
    anchorX: logoMatrix(LOGO_ANCHOR).m41,
    designX: logoMatrix(LOGO_DESIGN).m41,
    colonScale: logoMatrix(LOGO_COLON).a,
  };
}

function logoMetricsReady(metrics) {
  return metrics.designWidth > 0 && metrics.faceWidth > 0;
}

function logoReduceMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function logoNear(a, b) {
  return Math.abs(a - b) < 1;
}

function logoEyeOpen(scale) {
  return Math.abs(scale - 1) < 0.02;
}

function cssTime(name, fallback) {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const value = parseFloat(raw);
  if (!Number.isFinite(value)) return fallback;
  if (raw.endsWith("ms")) return value;
  return value * 1000;
}

function clearLogoTimers() {
  window.clearTimeout(logoRestTimer);
  logoRestTimer = 0;
  window.clearTimeout(logoBlinkTimer);
  logoBlinkTimer = 0;
  window.clearTimeout(logoPlaceTimer);
  logoPlaceTimer = 0;
}

function logoTranslateX() {
  const transform = getComputedStyle(LOGO).transform;
  if (!transform || transform === "none") return 0;
  const value = new DOMMatrix(transform).m41;
  return Number.isFinite(value) ? value : 0;
}

function detailLogoShift() {
  const face = document.getElementById("logo-face");
  if (!face) return null;
  const width = face.offsetWidth;
  if (!(width > 0)) return null;
  const logoBox = LOGO.getBoundingClientRect();
  const center = logoBox.left - logoTranslateX() + logoBox.width / 2;
  let target = null;
  if (mobileLayout()) target = 20;
  else {
    const graphic = document.querySelector('.filter[data-filter="Graphic"]');
    if (graphic) target = graphic.getBoundingClientRect().left;
  }
  if (target == null) return null;
  return target - (center - width / 2);
}

function placeDetailLogo() {
  const shift = detailLogoShift();
  if (shift == null || !LOGO.classList.contains("is-ready")) return false;
  LOGO.style.setProperty("--detail-logo-x", `${shift}px`);
  LOGO.classList.add("is-detail");
  if (mobileLayout()) LOGO.style.transform = `translateX(${shift}px)`;
  return true;
}

function resetDetailLogo() {
  LOGO.classList.remove("is-detail");
  LOGO.style.removeProperty("--detail-logo-x");
  LOGO.style.transform = "";
}

function logoOpacity() {
  const value = parseFloat(getComputedStyle(LOGO).opacity);
  return Number.isFinite(value) ? value : 1;
}

function stopLogoEffects() {
  LOGO.getAnimations().forEach((animation) => animation.cancel());
  stopLogoMotion();
}

function freezeLogoLook() {
  const opacity = logoOpacity();
  const transform = getComputedStyle(LOGO).transform;
  const parked = LOGO.classList.contains("is-detail");
  stopLogoEffects();
  LOGO.style.opacity = String(opacity);
  LOGO.style.transform = parked && transform && transform !== "none" ? transform : "";
}

function hideLogo(run, ms) {
  const from = logoOpacity();
  if (ms <= 0 || from <= 0.01) {
    LOGO.style.opacity = "0";
    return Promise.resolve(run === logoRun);
  }
  const animation = LOGO.animate(
    [{ opacity: from }, { opacity: 0 }],
    { duration: ms, easing: "linear", fill: "forwards" }
  );
  return animation.finished.then(
    () => {
      if (run !== logoRun) return false;
      animation.cancel();
      LOGO.style.opacity = "0";
      return true;
    },
    () => false
  );
}

function commitLogo(pose) {
  pose();
  stopLogoMotion();
}

function openLogoEye(run, fromScale) {
  const animation = LOGO_COLON.animate(
    [
      { transform: `scaleX(${fromScale})`, easing: LOGO_BLINK_OPEN },
      { transform: "scaleX(1)" },
    ],
    { duration: LOGO_TIMING.open, fill: "forwards" }
  );
  logoAnimations.push(animation);
  return animation.finished.then(
    () => run === logoRun && logoMode === "popup",
    () => false
  );
}

function scheduleLogoRest() {
  if (logoMode !== "main") return;
  window.clearTimeout(logoRestTimer);
  const index = Math.min(logoRestStep, LOGO_REST_SECONDS.length - 1);
  const wait = LOGO_REST_SECONDS[index] * 1000;
  logoRestTimer = window.setTimeout(() => {
    logoRestTimer = 0;
    playLogoCycle();
  }, wait);
}

function schedulePopupBlink(run) {
  window.clearTimeout(logoBlinkTimer);
  logoBlinkTimer = 0;
  if (run !== logoRun || logoMode !== "popup" || logoReduceMotion()) return;
  logoBlinkTimer = window.setTimeout(() => {
    logoBlinkTimer = 0;
    playPopupBlink(run);
  }, cssTime("--logo-blink-gap", 3000));
}

function playPopupBlink(run) {
  if (run !== logoRun || logoMode !== "popup" || logoReduceMotion()) return;
  const metrics = measureLogo();
  commitLogo(() => applyCollapsedPose(metrics));
  const blink = LOGO_TIMING.close + LOGO_TIMING.open;
  const colonAnimation = LOGO_COLON.animate(
    [
      { transform: "scaleX(1)", offset: 0, easing: LOGO_BLINK_CLOSE },
      { transform: "scaleX(0)", offset: LOGO_TIMING.close / blink, easing: LOGO_BLINK_OPEN },
      { transform: "scaleX(1)", offset: 1, easing: "linear" },
    ],
    { duration: blink, fill: "forwards" }
  );
  logoAnimations = [colonAnimation];
  colonAnimation.finished.then(
    () => {
      if (run !== logoRun || logoMode !== "popup") return;
      commitLogo(() => applyCollapsedPose(metrics));
      schedulePopupBlink(run);
    },
    () => {}
  );
}

function settlePopupLogo(run, metrics) {
  if (run !== logoRun || logoMode !== "popup") return;
  commitLogo(() => applyCollapsedPose(metrics));
  if (!logoReduceMotion()) schedulePopupBlink(run);
}

function revealTopLogo(run) {
  if (run !== logoRun || logoMode !== "popup") return;
  const metrics = measureLogo();
  if (!logoMetricsReady(metrics) || !LOGO.classList.contains("is-ready")) {
    logoPhase = "waiting";
    return;
  }
  stopLogoEffects();
  commitLogo(() => applyCollapsedPose(metrics));
  LOGO.style.opacity = "0";
  LOGO.style.transform = "";
  placeDetailLogo();
  if (!LOGO.classList.contains("is-detail")) {
    logoPhase = "waiting";
    return;
  }
  if (logoReduceMotion()) {
    LOGO.style.opacity = "1";
    logoPhase = "top";
    return;
  }
  const y = LOGO.style.getPropertyValue("--detail-logo-y").trim() || "0px";
  const scale = parseFloat(LOGO.style.getPropertyValue("--detail-logo-scale")) || 1;
  logoPhase = "popping";
  const opacityAnim = LOGO.animate(
    [{ opacity: 0 }, { opacity: 1 }],
    { duration: LOGO_POP_MS, easing: "ease-out", fill: "forwards" }
  );
  const scaleAnim = LOGO.animate(
    [
      { transform: `translateY(${y}) scale(${scale * 0.9})` },
      { transform: `translateY(${y}) scale(${scale})` },
    ],
    { duration: LOGO_POP_MS, easing: LOGO_POP_EASE, fill: "forwards" }
  );
  Promise.all([opacityAnim.finished, scaleAnim.finished]).then(
    () => {
      if (run !== logoRun || logoMode !== "popup") return;
      opacityAnim.cancel();
      scaleAnim.cancel();
      LOGO.style.opacity = "1";
      LOGO.style.transform = "";
      logoPhase = "top";
      schedulePopupBlink(run);
    },
    () => {}
  );
}

function expandFromCollapsed(run, metrics) {
  const beginMain = () => {
    if (run !== logoRun || logoMode !== "main") return;
    if (logoMetricsReady(metrics)) commitLogo(() => applyLogoPose(metrics));
    else stopLogoMotion();
    LOGO.classList.add("is-ready");
    logoPhase = "bottom";
    if (!logoReduceMotion()) scheduleLogoRest();
  };
  if (logoReduceMotion() || !logoMetricsReady(metrics) || !LOGO.classList.contains("is-ready")) {
    beginMain();
    return;
  }
  const pose = currentLogoPose();
  stopLogoMotion();
  pinLogoPose(metrics, pose);
  const expanded = logoNear(pose.anchorX, metrics.restX) && logoNear(pose.designX, 0);
  if (expanded) {
    beginMain();
    return;
  }
  const options = { duration: LOGO_TIMING.expand, fill: "forwards", easing: LOGO_SLIDE };
  logoAnimations = [
    LOGO_ANCHOR.animate(
      [
        { transform: `translateX(${pose.anchorX}px)` },
        { transform: `translateX(${metrics.restX}px)` },
      ],
      options
    ),
    LOGO_DESIGN.animate(
      [
        { transform: `translateX(${pose.designX}px)` },
        { transform: "translateX(0px)" },
      ],
      options
    ),
  ];
  if (!logoEyeOpen(pose.colonScale)) {
    logoAnimations.push(
      LOGO_COLON.animate(
        [
          { transform: `scaleX(${pose.colonScale})`, easing: LOGO_BLINK_OPEN },
          { transform: "scaleX(1)" },
        ],
        { duration: LOGO_TIMING.open, fill: "forwards" }
      )
    );
  }
  Promise.all(logoAnimations.map((animation) => animation.finished)).then(beginMain, () => {});
}

function showBottomLogo(run, metrics) {
  if (run !== logoRun || logoMode !== "main") return;
  stopLogoEffects();
  LOGO.style.transform = "";
  resetDetailLogo();
  if (logoMetricsReady(metrics)) commitLogo(() => applyCollapsedPose(metrics));
  LOGO.style.opacity = "1";
  logoPhase = "bottom";
  expandFromCollapsed(run, metrics);
}

function syncMobilePopupLogo() {
  const open = document.body.classList.contains("is-work-open");
  if (!open) return;
  if (logoMode !== "popup") enterPopupLogo();
  else placeDetailLogo();
}

function enterPopupLogo() {
  if (logoMode === "popup") {
    if (logoPhase !== "sliding") {
      LOGO.getAnimations().forEach((animation) => animation.cancel());
      LOGO.style.transform = "";
      if (placeDetailLogo()) logoPhase = "parked";
    }
    return;
  }
  logoMode = "popup";
  logoRun += 1;
  const run = logoRun;
  clearLogoTimers();
  const pose = currentLogoPose();
  const metrics = measureLogo();
  freezeLogoLook();
  if (logoMetricsReady(metrics)) pinLogoPose(metrics, pose);
  LOGO.style.opacity = "1";
  logoPhase = "sliding";

  const finish = () => {
    if (run !== logoRun || logoMode !== "popup") return;
    if (logoMetricsReady(metrics)) commitLogo(() => applyCollapsedPose(metrics));
    LOGO.style.opacity = "1";
    LOGO.style.transform = "";
    if (!placeDetailLogo()) {
      logoPhase = "waiting";
      return;
    }
    logoPhase = "parked";
    if (!logoReduceMotion()) schedulePopupBlink(run);
  };

  if (logoReduceMotion() || !logoMetricsReady(metrics)) {
    finish();
    return;
  }

  const shift = detailLogoShift() || 0;
  const options = { duration: LOGO_SHEET_MS, easing: "ease", fill: "forwards" };
  logoAnimations = [
    LOGO_ANCHOR.animate(
      [
        { transform: `translateX(${pose.anchorX}px)` },
        { transform: `translateX(${metrics.collapsedX}px)` },
      ],
      options
    ),
    LOGO_DESIGN.animate(
      [
        { transform: `translateX(${pose.designX}px)` },
        { transform: `translateX(${metrics.designWidth}px)` },
      ],
      options
    ),
  ];
  if (!logoEyeOpen(pose.colonScale)) {
    logoAnimations.push(
      LOGO_COLON.animate(
        [
          { transform: `scaleX(${pose.colonScale})` },
          { transform: "scaleX(1)" },
        ],
        { duration: LOGO_SHEET_MS, easing: "ease", fill: "forwards" }
      )
    );
  }
  const slide = LOGO.animate(
    [{ transform: "translateX(0px)" }, { transform: `translateX(${shift}px)` }],
    options
  );
  let settled = false;
  const settle = () => {
    if (settled || run !== logoRun || logoMode !== "popup") return;
    settled = true;
    slide.cancel();
    finish();
  };
  Promise.all([...logoAnimations, slide].map((animation) => animation.finished)).then(settle, settle);
  window.setTimeout(() => {
    if (run !== logoRun || logoMode !== "popup" || logoPhase !== "sliding") return;
    settle();
  }, LOGO_SHEET_MS + 80);
}

function leavePopupLogo({ immediate = false } = {}) {
  if (logoMode !== "popup") return;
  logoMode = "main";
  logoRun += 1;
  const run = logoRun;
  clearLogoTimers();
  logoRestStep = 0;
  const metrics = measureLogo();
  const fromX = logoTranslateX();
  stopLogoEffects();
  if (logoMetricsReady(metrics)) commitLogo(() => applyCollapsedPose(metrics));
  LOGO.style.opacity = "1";
  logoPhase = "closing";

  const arrive = () => {
    if (run !== logoRun || logoMode !== "main") return;
    resetDetailLogo();
    expandFromCollapsed(run, metrics);
  };

  if (immediate || logoReduceMotion()) {
    arrive();
    return;
  }

  LOGO.style.transform = `translateX(${fromX}px)`;
  LOGO.classList.remove("is-detail");
  const slide = LOGO.animate(
    [{ transform: `translateX(${fromX}px)` }, { transform: "translateX(0px)" }],
    { duration: LOGO_SHEET_MS, easing: "ease", fill: "forwards" }
  );
  slide.finished.then(
    () => {
      if (run !== logoRun || logoMode !== "main") return;
      slide.cancel();
      arrive();
    },
    () => {}
  );
}

function holdPopupLogo() {
  if (logoMode !== "popup") return;
  if (logoPhase === "sliding") return;
  const metrics = measureLogo();
  if (!logoMetricsReady(metrics)) return;
  LOGO.classList.add("is-ready");
  if (logoReduceMotion()) {
    clearLogoTimers();
    stopLogoEffects();
    commitLogo(() => applyCollapsedPose(metrics));
    LOGO.style.opacity = "1";
    LOGO.style.transform = "";
    if (placeDetailLogo()) logoPhase = "parked";
    return;
  }
  if (logoPhase === "parked" || logoPhase === "waiting") {
    const pose = currentLogoPose();
    const drifted =
      !logoNear(pose.anchorX, metrics.collapsedX) || !logoNear(pose.designX, metrics.designWidth);
    if (drifted) {
      commitLogo(() => applyCollapsedPose(metrics));
      schedulePopupBlink(logoRun);
    }
    LOGO.style.opacity = "1";
    LOGO.style.transform = "";
    if (placeDetailLogo()) logoPhase = "parked";
  }
}

function playLogoCycle() {
  if (logoMode !== "main") return;
  logoRun += 1;
  const run = logoRun;
  stopLogoMotion();
  window.clearTimeout(logoRestTimer);
  logoRestTimer = 0;

  const metrics = measureLogo();
  applyLogoPose(metrics);

  const total = logoTotal();
  const collapsed = LOGO_TIMING.collapse / total;
  const blinkStart = (LOGO_TIMING.collapse + LOGO_TIMING.preBlink) / total;
  const blinkClosed =
    (LOGO_TIMING.collapse + LOGO_TIMING.preBlink + LOGO_TIMING.close) / total;
  const blinkOpen =
    (LOGO_TIMING.collapse +
      LOGO_TIMING.preBlink +
      LOGO_TIMING.close +
      LOGO_TIMING.open) /
    total;
  const expandStart = (total - LOGO_TIMING.expand) / total;
  const slide = "cubic-bezier(0.65, 0, 0.35, 1)";
  const options = { duration: total, iterations: 1, fill: "forwards" };

  const anchorAnimation = LOGO_ANCHOR.animate(
    [
      { transform: `translateX(${metrics.restX}px)`, offset: 0, easing: slide },
      { transform: `translateX(${metrics.collapsedX}px)`, offset: collapsed, easing: "linear" },
      { transform: `translateX(${metrics.collapsedX}px)`, offset: expandStart, easing: slide },
      { transform: `translateX(${metrics.restX}px)`, offset: 1, easing: "linear" },
    ],
    options
  );

  const designAnimation = LOGO_DESIGN.animate(
    [
      { transform: "translateX(0px)", offset: 0, easing: slide },
      {
        transform: `translateX(${metrics.designWidth}px)`,
        offset: collapsed,
        easing: "linear",
      },
      {
        transform: `translateX(${metrics.designWidth}px)`,
        offset: expandStart,
        easing: slide,
      },
      { transform: "translateX(0px)", offset: 1, easing: "linear" },
    ],
    options
  );

  const colonAnimation = LOGO_COLON.animate(
    [
      { transform: "scaleX(1)", offset: 0, easing: "linear" },
      { transform: "scaleX(1)", offset: blinkStart, easing: "cubic-bezier(0.4, 0, 1, 1)" },
      { transform: "scaleX(0)", offset: blinkClosed, easing: "cubic-bezier(0, 0, 0.2, 1)" },
      { transform: "scaleX(1)", offset: blinkOpen, easing: "linear" },
      { transform: "scaleX(1)", offset: 1, easing: "linear" },
    ],
    options
  );

  logoAnimations = [anchorAnimation, designAnimation, colonAnimation];
  Promise.all(logoAnimations.map((animation) => animation.finished)).then(
    () => {
      if (run !== logoRun || logoMode !== "main") return;
      logoRestStep += 1;
      scheduleLogoRest();
    },
    () => {}
  );
}

function startLogo() {
  if (logoMode === "popup") {
    holdPopupLogo();
    return;
  }

  const reduceMotion = logoReduceMotion();
  if (reduceMotion) {
    logoRun += 1;
    stopLogoMotion();
    clearLogoTimers();
    applyLogoPose(measureLogo());
    LOGO.classList.add("is-ready");
    placeMobileEmail();
    return;
  }

  const playing = logoAnimations.some((animation) => animation.playState === "running");
  if (playing) return;

  applyLogoPose(measureLogo());
  LOGO.classList.add("is-ready");
  placeMobileEmail();
  if (!logoRestTimer) scheduleLogoRest();
}

function bindLogo() {
  const boot = () => {
    const timeout = new Promise((resolve) => setTimeout(resolve, 2000));
    const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
    Promise.race([fontsReady, timeout]).then(startLogo);
    if (document.fonts) {
      document.fonts.addEventListener("loadingdone", startLogo);
    }
  };

  boot();

  window.addEventListener("resize", () => {
    window.clearTimeout(logoResizeTimer);
    logoResizeTimer = window.setTimeout(() => {
      startLogo();
      syncLogoLink();
    }, 150);
  });

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (motion.addEventListener) {
    motion.addEventListener("change", startLogo);
  }
}

function syncScrollbarGutter() {
  const main = document.querySelector("main");
  if (!main) return;
  const gutter = Math.max(0, main.offsetWidth - main.clientWidth);
  document.documentElement.style.setProperty("--gutter", `${gutter}px`);
}

function syncFilterScale() {
  const root = document.documentElement;
  const filters = document.querySelector(".filters");
  const buttons = [...document.querySelectorAll(".filter")];
  if (!filters || !buttons.length) return;

  if (window.matchMedia("(max-width: 900px)").matches) {
    root.style.setProperty("--filter-grow", "1");
    return;
  }

  // 필터를 누르면 보이는 카드가 바뀐다. 그 카드에 맞춰 다시 키우지 않는다.
  if (activeCategory) return;

  const cards = [...document.querySelectorAll(".card")].filter((card) => !card.hidden);
  const second = cards[1];
  const word =
    second &&
    [...second.querySelectorAll(".card-tags span")].find(
      (span) => span.textContent.trim() === "Conference"
    );
  if (!word) return;

  const current = parseFloat(getComputedStyle(root).getPropertyValue("--filter-grow")) || 1;
  const left = filters.getBoundingClientRect().left;
  const row = buttons[buttons.length - 1].getBoundingClientRect().right - left;
  const target = word.getBoundingClientRect().right - left;
  const borders = buttons.reduce((sum, button) => {
    const style = getComputedStyle(button);
    return sum + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
  }, 0);
  const variable = (row - borders) / current;
  if (!(variable > 0)) return;

  const scale = Math.max(1, (target - borders) / variable);
  const next = Math.round(scale * 1000) / 1000;
  if (Math.abs(next - current) < 0.002) return;
  root.style.setProperty("--filter-grow", String(next));
}

function filterPillGap(buttons) {
  const rects = buttons.map((button) => button.getBoundingClientRect());
  let gap = null;
  rects.forEach((rect, index) => {
    rects.forEach((other, otherIndex) => {
      if (otherIndex <= index) return;
      if (Math.abs(rect.top - other.top) > 1) return;
      const left = rect.left <= other.left ? rect : other;
      const right = left === rect ? other : rect;
      const between = right.left - left.right;
      if (between >= 0 && (gap === null || between < gap)) gap = between;
    });
  });
  if (gap !== null) return gap;
  const parent = buttons[0] && buttons[0].parentElement;
  if (!parent) return 0;
  return parseFloat(getComputedStyle(parent).columnGap) || 0;
}

function pillContentWidth(button) {
  const span = button.querySelector("span");
  const style = getComputedStyle(button);
  const pad = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  const saved = button.style.fontSize;
  button.style.fontSize = "";
  const width = (span ? span.scrollWidth : 0) + pad;
  button.style.fontSize = saved;
  return width;
}

function fitMobileFilterText() {
  const buttons = [...document.querySelectorAll(".filter")];
  if (!mobileLayout()) {
    buttons.forEach((button) => {
      button.style.fontSize = "";
    });
    return;
  }
  buttons.forEach((button) => {
    const span = button.querySelector("span");
    if (!span) return;
    button.style.fontSize = "";
    const style = getComputedStyle(button);
    const max = parseFloat(style.fontSize);
    const pad = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const available = button.clientWidth - pad - 1;
    if (!(available > 0) || !(max > 0) || span.scrollWidth <= available + 0.5) return;
    let low = 8;
    let high = max;
    for (let step = 0; step < 12; step += 1) {
      const mid = (low + high) / 2;
      button.style.fontSize = `${mid}px`;
      if (span.scrollWidth > available + 0.5) high = mid;
      else low = mid;
    }
    button.style.fontSize = `${low}px`;
  });
}

function placeCornerControl(node) {
  if (!node) return;
  const frame = document.querySelector("main .frame");
  const side = frame ? Math.round(frame.getBoundingClientRect().left) : 20;
  node.style.right = `${side}px`;
  node.style.bottom = `${side}px`;
  if (!LOGO || !LOGO.classList.contains("is-ready")) return;
  if (parseFloat(getComputedStyle(LOGO).opacity) < 0.5) return;
  const box = node.getBoundingClientRect();
  if (box.width < 1) return;
  const parts = ["logo-design-clip", "logo-face"]
    .map((id) => document.getElementById(id))
    .filter(Boolean)
    .map((el) => el.getBoundingClientRect())
    .filter((rect) => rect.width > 1 && rect.height > 1);
  if (!parts.length) return;
  const logo = {
    left: Math.min(...parts.map((rect) => rect.left)),
    right: Math.max(...parts.map((rect) => rect.right)),
    top: Math.min(...parts.map((rect) => rect.top)),
    bottom: Math.max(...parts.map((rect) => rect.bottom)),
  };
  const gap = 8;
  const hits =
    box.left < logo.right + gap &&
    box.right > logo.left - gap &&
    box.top < logo.bottom + gap &&
    box.bottom > logo.top - gap;
  if (!hits) return;
  node.style.bottom = `${Math.round(window.innerHeight - logo.top + gap)}px`;
}

function placeMobileEmail() {
  const email = document.querySelector(".email");
  const end = document.querySelector(".filter-end");
  const kakao = document.querySelector(".kakao");
  if (!email || !end) return;
  if (email.parentElement !== end) end.appendChild(email);
  email.style.right = "";
  email.style.bottom = "";
  if (!mobileLayout()) {
    if (kakao) {
      kakao.style.right = "";
      kakao.style.bottom = "";
    }
    return;
  }
  placeCornerControl(kakao);
}

function logoDesignVisible() {
  const clip = document.getElementById("logo-design-clip");
  const design = document.getElementById("logo-design");
  if (!clip || !design) return true;
  const clipBox = clip.getBoundingClientRect();
  const designBox = design.getBoundingClientRect();
  if (!(clipBox.height > 0)) return true;
  const visible = Math.min(clipBox.right, designBox.right) - Math.max(clipBox.left, designBox.left);
  return visible >= 1;
}

function syncLogoLink() {
  const logo = document.getElementById("logo-anchor");
  if (!logo) return;
  const folded = !mobileLayout() && !logoDesignVisible();
  const href = folded ? WHOAMD_URL : KAKAO_URL;
  if (logo.getAttribute("href") !== href) logo.setAttribute("href", href);
}

let logoLinkFrame = 0;

function watchLogoLink() {
  cancelAnimationFrame(logoLinkFrame);
  const step = () => {
    syncLogoLink();
    const logo = document.getElementById("logo-anchor");
    if (logo && logo.matches(":hover")) logoLinkFrame = requestAnimationFrame(step);
  };
  logoLinkFrame = requestAnimationFrame(step);
}

function bindKakao() {
  const link = document.querySelector(".kakao");
  if (link) link.href = KAKAO_URL;
  const logo = document.getElementById("logo-anchor");
  if (!logo) return;
  syncLogoLink();
  if (logo.dataset.linkBound === "1") return;
  logo.dataset.linkBound = "1";
  logo.addEventListener("pointerenter", watchLogoLink);
  logo.addEventListener("pointermove", syncLogoLink);
  logo.addEventListener("pointerdown", syncLogoLink);
  logo.addEventListener("focus", syncLogoLink);
}

function syncEmailMode() {
  const filters = document.querySelector(".filters");
  const email = document.querySelector(".email");
  const text = email && email.querySelector(".email-text");
  const frame = document.querySelector(".header-inner");
  const buttons = [...document.querySelectorAll(".filter")];
  if (!filters || !email || !text || !frame || !buttons.length) return;

  if (mobileLayout()) {
    filters.classList.remove("is-icon");
    email.classList.remove("is-icon");
    email.removeAttribute("aria-label");
    const kakao = document.querySelector(".kakao");
    const pillHeight = buttons[0].getBoundingClientRect().height;
    if (kakao && pillHeight > 0) kakao.style.setProperty("--email-mark", `${pillHeight}px`);
    return;
  }

  const grid = frame.getBoundingClientRect().width;
  const showingIcon = filters.classList.contains("is-icon");
  if (showingIcon) {
    filters.classList.remove("is-icon");
    email.classList.remove("is-icon");
  }
  const pillHeight = buttons[0].getBoundingClientRect().height;
  const gap = filterPillGap(buttons);
  const line =
    buttons.reduce((sum, button) => sum + button.getBoundingClientRect().width, 0) +
    gap * Math.max(0, buttons.length - 1);
  const textWidth = text.getBoundingClientRect().width;
  const icon = line + 24 + textWidth > grid + 0.5;
  filters.classList.toggle("is-icon", icon);
  email.classList.toggle("is-icon", icon);
  if (pillHeight > 0) email.style.setProperty("--email-mark", `${pillHeight}px`);
  if (icon) email.setAttribute("aria-label", "메일 보내기");
  else email.removeAttribute("aria-label");
}

function syncMobileFilterEdges() {
  const inner = document.querySelector(".header-inner");
  if (!inner) return;
  if (!mobileLayout()) {
    inner.style.marginLeft = "";
    inner.style.marginRight = "";
    inner.style.width = "";
    return;
  }
  const frame = document.querySelector("main .frame");
  const header = inner.parentElement;
  if (!frame || !header) return;
  const box = frame.getBoundingClientRect();
  const host = header.getBoundingClientRect();
  inner.style.width = "auto";
  inner.style.marginLeft = `${Math.round(box.left - host.left)}px`;
  inner.style.marginRight = `${Math.round(host.right - box.right)}px`;
}

function syncTopFadeShape() {
  syncMobileFilterEdges();
  placeMobileEmail();
  fitMobileFilterText();
  syncEmailMode();
  const buttons = [...document.querySelectorAll(".filter")];
  if (!buttons.length) return;
  let bottom = 0;
  buttons.forEach((button) => {
    bottom = Math.max(bottom, button.getBoundingClientRect().bottom);
  });
  const root = document.documentElement;
  root.style.setProperty("--top-fade-b", `${bottom}px`);
  if (mobileLayout()) root.style.setProperty("--top-fade-h", `${Math.round(bottom + 16)}px`);
  else root.style.removeProperty("--top-fade-h");

  const graphic = buttons.find((button) => button.dataset.filter === "Graphic");
  const editorial = buttons.find((button) => button.dataset.filter === "Editorial");
  const email = document.querySelector(".email");
  if (graphic && editorial && email) {
    const start = graphic.getBoundingClientRect().left;
    const mobile = mobileLayout();
    const narrow = window.matchMedia("(max-width: 900px)").matches;
    const filters = document.querySelector(".filters");
    const gridGap = filters ? parseFloat(getComputedStyle(filters).columnGap) || 0 : 0;
    let column = editorial.getBoundingClientRect().right - start;
    if (mobile) column = pillContentWidth(graphic) + gridGap + pillContentWidth(editorial);
    const frame = document.querySelector(".header-inner");
    const frameEnd = frame ? frame.getBoundingClientRect().right : email.getBoundingClientRect().right;
    const end = narrow ? window.innerWidth - start : frameEnd;
    const total = end - start;
    const gutter = narrow ? (mobile ? gridGap : filterPillGap(buttons)) : (total - column * 10) / 9;
    if (column > 0 && total > 0) {
      root.style.setProperty("--detail-grid-x", `${start}px`);
      root.style.setProperty("--detail-col", `${column}px`);
      root.style.setProperty("--detail-gutter", `${gutter}px`);
      root.style.setProperty("--detail-grid-end", `${end}px`);
    }
  }
  placeMobileEmail();
  syncDetailColumns();
}

function measureTitleTrim(title) {
  const style = getComputedStyle(title);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return { trim: 0, over: 0, short: 0 };
  context.font = style.font;
  const cap = context.measureText("H");
  const firstLine =
    (title.textContent || "H")
      .split("\n")
      .map((line) => line.trim())
      .find(Boolean) || "H";
  const ink = context.measureText(firstLine);
  const lineHeight = parseFloat(style.lineHeight);
  const ascent = cap.fontBoundingBoxAscent;
  const descent = cap.fontBoundingBoxDescent;
  const capTop = cap.actualBoundingBoxAscent;
  const inkTop = ink.actualBoundingBoxAscent;
  if (![lineHeight, ascent, descent, capTop, inkTop].every((value) => value > 0)) {
    return { trim: 0, over: 0, short: 0 };
  }
  const halfLeading = (lineHeight - (ascent + descent)) / 2;
  return {
    trim: Math.max(0, halfLeading + (ascent - inkTop)),
    over: Math.max(0, inkTop - capTop),
    short: Math.max(0, capTop - inkTop),
  };
}

function glyphTop(element) {
  const box = element.getBoundingClientRect();
  const metrics = measureTitleTrim(element);
  const trim = getComputedStyle(element).textBoxTrim;
  const trimmed = trim && trim !== "none";
  if (!trimmed) return box.top + metrics.trim;
  return box.top - metrics.over + metrics.short;
}

function syncMetaShift() {
  const root = document.documentElement;
  const metaCol = WORK_COPY.querySelector(".work-meta-col");
  const label = metaCol && metaCol.querySelector(".work-meta-label");
  if (!metaCol || !label || window.matchMedia("(max-width: 900px)").matches) {
    root.style.setProperty("--detail-meta-shift", "0px");
    return;
  }
  const desc = WORK_COPY.querySelector(".work-body p");
  let target;
  if (desc) {
    target = glyphTop(desc);
  } else {
    const anchor = WORK_COPY.querySelector(".work-subtitle") || WORK_COPY.querySelector(".work-title");
    if (!anchor) {
      root.style.setProperty("--detail-meta-shift", "0px");
      return;
    }
    const gap = parseFloat(getComputedStyle(root).getPropertyValue("--work-title-gap")) || 0;
    target = anchor.getBoundingClientRect().bottom + gap;
  }
  const current = parseFloat(getComputedStyle(root).getPropertyValue("--detail-meta-shift")) || 0;
  const next = current + (target - glyphTop(label));
  if (Math.abs(next - current) < 0.5) return;
  root.style.setProperty("--detail-meta-shift", `${next}px`);
}

function syncWorkBodyWidth() {
  const root = document.documentElement;
  const title = WORK_COPY && WORK_COPY.querySelector(".work-title");
  const titleCol = title && title.closest(".work-title-col");
  const wide = window.matchMedia("(min-width: 901px)").matches;
  const branding = document.querySelector('.filter[data-filter="Branding"]');
  const box = branding ? branding.getBoundingClientRect() : null;
  const visible =
    wide &&
    title &&
    titleCol &&
    box &&
    box.width > 1 &&
    box.height > 1 &&
    box.right > 0 &&
    box.left < window.innerWidth;
  if (!visible) {
    root.style.removeProperty("--work-body-width");
    if (titleCol) titleCol.style.width = "";
    return;
  }
  const left = title.getBoundingClientRect().left;
  const width = box.right - left;
  if (!(width > 1)) {
    root.style.removeProperty("--work-body-width");
    titleCol.style.width = "";
    return;
  }
  root.style.setProperty("--work-body-width", `${width}px`);
  titleCol.style.width = "";
  const natural = titleCol.getBoundingClientRect().width;
  const needed = box.right - titleCol.getBoundingClientRect().left;
  if (needed > natural + 0.5) titleCol.style.width = `${needed}px`;
}

function syncDetailColumns() {
  if (!WORK_LAYER || WORK_LAYER.hidden) return;
  placeMobileWorkPin();
  const root = document.documentElement;
  const narrow = window.matchMedia("(max-width: 900px)").matches;
  const title = WORK_COPY.querySelector(".work-title");
  if (title && !narrow) {
    const metrics = measureTitleTrim(title);
    root.style.setProperty("--detail-title-trim", `${-metrics.trim}px`);
    root.style.setProperty("--detail-title-over", `${metrics.over}px`);
  }
  const label = document.querySelector(".work-meta-label");
  if (label) {
    const meta = measureTitleTrim(label);
    root.style.setProperty("--detail-meta-trim", `${-meta.trim}px`);
    root.style.setProperty("--detail-meta-over", `${meta.over - meta.short}px`);
  }
  syncMetaShift();
  syncWorkBodyWidth();
  syncWorkTextScroll();
  layoutLeaflets();
}

function clearMobileWorkBody(body) {
  if (!body) return;
  body.style.position = "";
  body.style.left = "";
  body.style.width = "";
  body.style.top = "";
  body.style.zIndex = "";
  body.style.marginLeft = "";
  body.style.marginBottom = "";
}

function sheetShiftY(sheet) {
  const value = getComputedStyle(sheet).transform;
  if (!value || value === "none") return 0;
  try {
    return new DOMMatrix(value).m42 || 0;
  } catch (error) {
    return 0;
  }
}

function fixedHomeY(sheet, viewportY) {
  const layoutTop = sheet.getBoundingClientRect().top - sheetShiftY(sheet);
  return viewportY - layoutTop;
}

function flowHomeY(sheet, viewportY) {
  return viewportY - sheet.getBoundingClientRect().top + sheet.scrollTop;
}

function bindMobileSheetReflow(sheet) {
  if (!sheet || sheet.dataset.flowReflow === "1") return;
  sheet.dataset.flowReflow = "1";
  sheet.addEventListener("transitionend", (event) => {
    if (event.target !== sheet || event.propertyName !== "transform") return;
    if (!mobileLayout() || !document.body.classList.contains("is-work-open")) return;
    if (!WORK_LAYER || !WORK_LAYER.classList.contains("is-open")) return;
    const pin = document.getElementById("work-pin");
    if (pin) placeMobileFlowBody(pin, sheet);
  });
}

function restoreWorkPin() {
  const pin = document.getElementById("work-pin");
  if (!pin || !WORK_COPY) return;
  const head = pin.querySelector(".work-head");
  const meta = pin.querySelector(".work-meta-col");
  const body = pin.querySelector(".work-body");
  const titleCol = WORK_COPY.querySelector(".work-title-col");
  if (meta) meta.style.maxWidth = "";
  clearMobileWorkBody(body);
  if (head && titleCol) titleCol.insertBefore(head, titleCol.firstChild);
  if (body && titleCol) titleCol.appendChild(body);
  if (meta) WORK_COPY.appendChild(meta);
}

let mobileBodyWatch = null;

function watchMobileWorkFlow(pin, sheet) {
  if (!window.ResizeObserver || !pin || !sheet) return;
  if (!mobileBodyWatch) {
    mobileBodyWatch = new ResizeObserver(() => {
      const open = mobileLayout() && document.body.classList.contains("is-work-open");
      const currentPin = document.getElementById("work-pin");
      const currentSheet = document.querySelector(".work-sheet");
      if (!open || !currentPin || !currentSheet) return;
      placeMobileFlowBody(currentPin, currentSheet);
    });
  }
  mobileBodyWatch.disconnect();
  mobileBodyWatch.observe(pin);
  const body = sheet.querySelector(".work-body");
  if (body) mobileBodyWatch.observe(body);
}

function placeMobileFlowBody(pin, sheet) {
  const body =
    (sheet && sheet.querySelector(".work-body")) ||
    (WORK_COPY && WORK_COPY.querySelector(".work-body"));
  const lead = sheet && sheet.querySelector(".work-snap-top");
  const board = sheet && sheet.querySelector(".work-board");
  if (!sheet || !lead) return;
  if (board) board.style.marginTop = "0px";
  if (!body) {
    const pinBottom = fixedHomeY(sheet, pin.getBoundingClientRect().bottom);
    lead.style.height = `${Math.max(0, Math.round(pinBottom + 24))}px`;
    if (board) delete board.dataset.imageGap;
    delete sheet.dataset.clientTop;
    delete sheet.dataset.bodyTop;
    return;
  }
  const editorial = document.querySelector('.filter[data-filter="Editorial"]');
  const illustration = document.querySelector('.filter[data-filter="Illustration"]');
  const meta = pin.querySelector(".work-meta-col");
  const pad = parseFloat(getComputedStyle(sheet).paddingLeft) || 0;
  const origin = sheet.getBoundingClientRect().left + pad;
  body.style.position = "";
  body.style.top = "";
  body.style.left = "";
  body.style.marginTop = "0px";
  body.style.marginBottom = "0px";
  if (editorial && illustration) {
    const start = editorial.getBoundingClientRect();
    const end = illustration.getBoundingClientRect();
    body.style.marginLeft = `${start.left - origin}px`;
    body.style.width = `${Math.max(0, end.right - start.left)}px`;
    if (meta) {
      const room = start.left - pin.getBoundingClientRect().left - 12;
      meta.style.maxWidth = room > 40 ? `${room}px` : "";
    }
  }
  const label = meta && meta.querySelector(".work-meta-label");
  const first = body.querySelector("p") || body;
  lead.style.height = "0px";
  if (label && first) {
    const labelHome = fixedHomeY(sheet, glyphTop(label));
    const lineHome = flowHomeY(sheet, glyphTop(first));
    lead.style.height = `${Math.max(0, Math.round(labelHome - lineHome))}px`;
    const aligned = flowHomeY(sheet, glyphTop(first));
    const drift = Math.round(labelHome - aligned);
    if (Math.abs(drift) > 1) {
      const current = lead.offsetHeight;
      lead.style.height = `${Math.max(0, Math.round(current + drift))}px`;
    }
    sheet.dataset.clientTop = String(Math.round(labelHome));
    sheet.dataset.bodyTop = String(Math.round(flowHomeY(sheet, glyphTop(first))));
  }
  const metaBottom = meta
    ? fixedHomeY(sheet, meta.getBoundingClientRect().bottom)
    : fixedHomeY(sheet, pin.getBoundingClientRect().bottom);
  const bodyBottom = flowHomeY(sheet, body.getBoundingClientRect().bottom);
  const target = Math.max(metaBottom, bodyBottom) + 24;
  if (!board) return;
  const boardTop = flowHomeY(sheet, board.getBoundingClientRect().top);
  board.style.marginTop = `${Math.max(0, Math.round(target - boardTop))}px`;
  board.dataset.imageGap = String(Math.max(0, Math.round(target - bodyBottom)));
}

function placeMobileWorkPin() {
  const pin = document.getElementById("work-pin");
  if (!pin || !WORK_COPY) return;
  const mobileOpen = mobileLayout() && document.body.classList.contains("is-work-open");
  const sheet = document.querySelector(".work-sheet");
  const lead = sheet && sheet.querySelector(".work-snap-top");
  if (!mobileOpen) {
    restoreWorkPin();
    if (sheet) sheet.style.paddingTop = "";
    if (lead) lead.style.height = "";
    const board = sheet && sheet.querySelector(".work-board");
    if (board) board.style.marginTop = "";
    if (mobileBodyWatch) mobileBodyWatch.disconnect();
    return;
  }
  const head = WORK_COPY.querySelector(".work-head") || pin.querySelector(".work-head");
  const meta = WORK_COPY.querySelector(".work-meta-col") || pin.querySelector(".work-meta-col");
  const parkedBody = pin.querySelector(".work-body");
  const titleCol = WORK_COPY.querySelector(".work-title-col");
  if (parkedBody && titleCol) {
    clearMobileWorkBody(parkedBody);
    titleCol.appendChild(parkedBody);
  }
  if (head && head.parentElement !== pin) pin.appendChild(head);
  if (meta && meta.parentElement !== pin) pin.appendChild(meta);
  if (sheet) sheet.style.paddingTop = "";
  placeMobileFlowBody(pin, sheet);
  watchMobileWorkFlow(pin, sheet);
  if (sheet) bindMobileSheetReflow(sheet);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (!pin.isConnected || !mobileLayout() || !document.body.classList.contains("is-work-open")) return;
      placeMobileFlowBody(pin, document.querySelector(".work-sheet"));
    });
  }
  if (logoPhase !== "sliding") {
    LOGO.getAnimations().forEach((animation) => animation.cancel());
    LOGO.style.transform = "";
    placeDetailLogo();
  }
  const section = sheet && sheet.querySelector(".leaflet-scroll");
  if (section) delete section.dataset.endFit;
  if (section) fitMobileLeafletEnd(section);
  requestAnimationFrame(() => {
    if (!pin.isConnected || !mobileLayout() || !document.body.classList.contains("is-work-open")) return;
    placeMobileFlowBody(pin, document.querySelector(".work-sheet"));
    const again = document.querySelector(".leaflet-scroll");
    if (again) {
      delete again.dataset.endFit;
      fitMobileLeafletEnd(again);
    }
  });
}

function wheelPixels(event) {
  let delta = event.deltaY;
  if (event.deltaMode === 1) delta *= 16;
  else if (event.deltaMode === 2) delta *= WORK_BOARD.clientHeight || 0;
  return delta;
}

function syncWorkTextScroll() {
  const titleCol = WORK_COPY.querySelector(".work-title-col");
  if (!titleCol || window.matchMedia("(max-width: 900px)").matches) return;
  const overflows = titleCol.scrollHeight > titleCol.clientHeight + 1;
  titleCol.classList.toggle("is-scroll", overflows);
}

function onWorkTextWheel(event) {
  if (!document.body.classList.contains("is-work-open")) return;
  if (window.matchMedia("(max-width: 900px)").matches) return;
  const column = event.target.closest && event.target.closest(".work-title-col, .work-meta-col");
  if (!column || !WORK_BOARD) return;
  if (column.classList.contains("is-scroll")) return;
  event.preventDefault();
  WORK_BOARD.scrollTop += wheelPixels(event);
}

function bindTopFade() {
  const fade = document.querySelector(".top-fade");
  const scroller = document.querySelector("main");
  if (!fade || !scroller) return;

  const sync = () => {
    fade.classList.toggle("is-on", scroller.scrollTop > 0);
  };

  sync();
  scroller.addEventListener("scroll", sync, { passive: true });
}

const WORK_LAYER = document.getElementById("work-layer");
const WORK_COPY = document.getElementById("work-copy");
const WORK_BOARD = document.getElementById("work-board");
const WORK_CLOSE = document.querySelector(".work-close");

let workScroll = 0;
let workReturnFocus = null;
let openWorkId = "";
let workCloseToken = 0;

function workIdFromHash() {
  const match = location.hash.match(/^#work=(.*)$/);
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]);
  } catch (error) {
    return match[1];
  }
}

function descriptionHtml(blocks) {
  if (!Array.isArray(blocks) || !blocks.length) return "";
  const paragraphs = blocks
    .filter((block) => block && block._type === "block" && Array.isArray(block.children))
    .map((block) => {
      const text = block.children
        .map((child) => escapeHtml(child.text || "").replaceAll("\n", "<br>"))
        .join("");
      return `<p>${text || "<br>"}</p>`;
    });
  if (!paragraphs.length) return "";
  return `<div class="work-body">${paragraphs.join("")}</div>`;
}

function metaGroup(label, value) {
  return `<div class="work-meta-group"><p class="work-meta-label">${label}</p><p class="work-meta-value">${escapeHtml(value)}</p></div>`;
}

function metaLines(label, lines) {
  const items = textList(lines);
  if (!items.length) return "";
  const value = items.map((item) => escapeHtml(item)).join("<br>");
  return `<div class="work-meta-group"><p class="work-meta-label">${label}</p><p class="work-meta-value">${value}</p></div>`;
}

function metaHtml(project) {
  const groups = [];
  if (project.client) groups.push(metaGroup("Client", project.client));
  const year = yearText(project.year);
  if (year) groups.push(metaGroup("Year", year));
  const category = metaLines("Category", project.categories);
  if (category) groups.push(category);
  const scope = metaLines("Scope", project.scope);
  if (scope) groups.push(scope);
  if (!groups.length) return "";
  return `<div class="work-meta-col">${groups.join("")}</div>`;
}

function photoTag(image, className, hidden, alt) {
  if (!image || !image.src) return "";
  const width = Number(image.width);
  const height = Number(image.height);
  const known = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
  const size = known
    ? ` width="${width}" height="${height}" style="aspect-ratio: ${width} / ${height}"`
    : "";
  const hide = hidden ? " hidden" : "";
  const drag = className === "work-slide-photo" ? ' draggable="false"' : "";
  return `<img class="${className}" src="${escapeHtml(image.src)}" alt="${escapeHtml(oneLine(alt || ""))}"${size}${hide}${drag} loading="lazy" />`;
}

function slideHtml(images, alt, gap) {
  const photos = images.map((image) => photoTag(image, "work-slide-photo", false, alt)).join("");
  if (!photos) return "";
  const mark = gap ? ' data-strip-gap="1"' : "";
  return `
    <div class="work-slide"${mark}>
      <div class="work-slide-frame">
        <div class="work-slide-track">${photos}</div>
      </div>
      <button type="button" class="work-slide-prev" aria-label="왼쪽으로 이동" hidden>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M10 3.5 L5 8 L10 12.5" />
        </svg>
      </button>
      <button type="button" class="work-slide-next" aria-label="오른쪽으로 이동" hidden>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M6 3.5 L11 8 L6 12.5" />
        </svg>
      </button>
    </div>
  `;
}

const SLIDE_MOVE_MS = 400;

function clearSlideControls() {
  document.querySelectorAll(".slide-controls").forEach((node) => node.remove());
}

function slideControls(sheet) {
  let layer = sheet.querySelector(":scope > .slide-controls");
  if (!layer) {
    layer = document.createElement("div");
    layer.className = "slide-controls";
    sheet.insertBefore(layer, sheet.querySelector(".work-close"));
  }
  return layer;
}

function setupSlide(slide) {
  const frame = slide.querySelector(".work-slide-frame");
  const track = slide.querySelector(".work-slide-track");
  const button = slide.querySelector(".work-slide-next");
  const prev = slide.querySelector(".work-slide-prev");
  if (!frame || !track) return;
  const sheet = frame.closest(".work-sheet");
  if (sheet) {
    const layer = slideControls(sheet);
    if (prev) layer.appendChild(prev);
    if (button) layer.appendChild(button);
  }

  const state = {
    offset: 0,
    velocity: 0,
    raf: 0,
    dragging: false,
    pointerId: null,
    lastX: 0,
    lastTime: 0,
  };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let lastWidth = -1;
  let lastView = -1;

  function portraitScreenHeight() {
    const board = frame.closest(".work-board") || document;
    const images = [...board.querySelectorAll(".work-photo, .work-slide-photo")];
    for (const img of images) {
      const naturalWidth = Number(img.getAttribute("width"));
      const naturalHeight = Number(img.getAttribute("height"));
      if (!(naturalWidth > 0 && naturalHeight > naturalWidth)) continue;
      if (img.classList.contains("work-photo")) {
        const box = img.getBoundingClientRect().height;
        if (box > 1) return box;
      }
      return frame.clientWidth * (naturalHeight / naturalWidth);
    }
    return 0;
  }

  function slideViewHeight() {
    const board = frame.closest(".work-board");
    if (!board) return 0;
    const narrow = window.matchMedia("(max-width: 900px)").matches;
    if (narrow) {
      const sheet = board.closest(".work-sheet");
      const margin =
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--work-board-bottom")) || 0;
      const box = (sheet || board).getBoundingClientRect();
      return Math.max(0, box.bottom - margin - box.top);
    }
    const box = board.getBoundingClientRect();
    return Math.max(0, box.bottom - box.top);
  }

  function applyFrameSize() {
    const width = frame.clientWidth;
    if (!(width > 0)) return;
    const scale =
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--detail-slider-scale")) || 1;
    const portrait = portraitScreenHeight();
    const natural = portrait > 0 ? portrait * scale : width * 1.2;
    const view = slideViewHeight();
    const height = view > 0 ? Math.min(natural, view) : natural;
    frame.style.height = `${height}px`;
  }

  function limits() {
    return { min: Math.min(0, frame.clientWidth - track.scrollWidth), max: 0 };
  }

  function fits() {
    return track.scrollWidth <= frame.clientWidth + 1;
  }

  function nativeSlide() {
    return window.matchMedia("(max-width: 700px)").matches;
  }

  function paint(value) {
    if (nativeSlide()) {
      track.style.transform = "";
      return;
    }
    const { min, max } = limits();
    state.offset = Math.min(max, Math.max(min, value));
    track.style.transform = `translate3d(${state.offset}px, 0, 0)`;
    syncPrev();
  }

  function stopMotion() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    state.velocity = 0;
  }

  function slideViewBox() {
    const narrow = window.matchMedia("(max-width: 900px)").matches;
    const board = frame.closest(".work-board");
    const view = narrow ? sheet : board;
    return view ? view.getBoundingClientRect() : null;
  }

  function placeButtons() {
    const layer = (prev && prev.parentElement) || (button && button.parentElement);
    if (!layer) return;
    const frameBox = frame.getBoundingClientRect();
    const origin = layer.getBoundingClientRect();
    const viewBox = slideViewBox();
    const size = 32;
    const gap = 20;
    const mobile = window.matchMedia("(max-width: 700px)").matches;
    const onScreen =
      viewBox &&
      frameBox.height > 1 &&
      frameBox.bottom > viewBox.top + 0.5 &&
      frameBox.top < viewBox.bottom - 0.5;
    const top = frameBox.top + frameBox.height / 2 - size / 2 - origin.top;
    const prevLeft = mobile ? frameBox.left + 12 : frameBox.left - gap - size;
    const nextLeft = mobile ? frameBox.right - 12 - size : frameBox.right + gap;
    if (prev) {
      prev.style.left = `${prevLeft - origin.left}px`;
      prev.style.top = `${top}px`;
      prev.classList.toggle("is-out", !onScreen);
    }
    if (button) {
      button.style.left = `${nextLeft - origin.left}px`;
      button.style.top = `${top}px`;
      button.classList.toggle("is-out", !onScreen);
    }
  }

  function syncPrev() {
    if (!prev) return;
    const show = nativeSlide() ? !fits() && frame.scrollLeft > 0.5 : !fits() && state.offset < -0.5;
    if (Boolean(prev._shown) === show) return;
    prev._shown = show;
    if (show) {
      if (prev._hideTimer) {
        window.clearTimeout(prev._hideTimer);
        prev._hideTimer = 0;
      }
      placeButtons();
      prev.hidden = false;
      prev.offsetHeight;
      prev.classList.add("is-on");
      return;
    }
    prev.classList.remove("is-on");
    prev._hideTimer = window.setTimeout(() => {
      prev._hideTimer = 0;
      if (!prev._shown) prev.hidden = true;
    }, 200);
  }

  function sync() {
    if (button) button.hidden = fits();
    if (nativeSlide()) {
      track.style.transform = "";
      syncPrev();
      return;
    }
    paint(fits() ? 0 : state.offset);
    syncPrev();
  }

  function glide() {
    let last = 0;
    const step = (now) => {
      const dt = Math.min(32, last ? now - last : 16);
      last = now;
      state.velocity *= Math.pow(0.85, dt / 16);
      const { min, max } = limits();
      const next = state.offset + state.velocity * dt;
      paint(next);
      if (next <= min || next >= max || Math.abs(state.velocity) < 0.02) {
        state.raf = 0;
        state.velocity = 0;
        return;
      }
      state.raf = requestAnimationFrame(step);
    };
    state.raf = requestAnimationFrame(step);
  }

  function animateTo(target) {
    stopMotion();
    const from = state.offset;
    if (reduced || Math.abs(target - from) < 1) {
      paint(target);
      return;
    }
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / SLIDE_MOVE_MS);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      paint(from + (target - from) * eased);
      if (t < 1) state.raf = requestAnimationFrame(tick);
      else state.raf = 0;
    };
    state.raf = requestAnimationFrame(tick);
  }

  frame.addEventListener(
    "wheel",
    (event) => {
      if (nativeSlide()) return;
      if (fits() || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      stopMotion();
      const delta = event.deltaMode === 1 ? event.deltaX * 16 : event.deltaX;
      paint(state.offset - delta);
    },
    { passive: false }
  );

  frame.addEventListener("pointerdown", (event) => {
    if (nativeSlide()) return;
    if (event.button !== 0 || fits()) return;
    stopMotion();
    state.dragging = true;
    state.pointerId = event.pointerId;
    state.lastX = event.clientX;
    state.lastTime = performance.now();
    state.velocity = 0;
    frame.classList.add("is-dragging");
    frame.setPointerCapture(event.pointerId);
  });

  frame.addEventListener("pointermove", (event) => {
    if (!state.dragging || event.pointerId !== state.pointerId) return;
    const now = performance.now();
    const dx = event.clientX - state.lastX;
    const dt = Math.max(1, now - state.lastTime);
    state.velocity = Math.max(-1.2, Math.min(1.2, dx / dt));
    state.lastX = event.clientX;
    state.lastTime = now;
    paint(state.offset + dx);
  });

  const endDrag = (event) => {
    if (!state.dragging || event.pointerId !== state.pointerId) return;
    state.dragging = false;
    frame.classList.remove("is-dragging");
    if (!reduced && Math.abs(state.velocity) > 0.05) glide();
  };
  frame.addEventListener("pointerup", endDrag);
  frame.addEventListener("pointercancel", endDrag);
  frame.addEventListener(
    "scroll",
    () => {
      if (nativeSlide()) syncPrev();
    },
    { passive: true }
  );

  function bindNativeAxisLock() {
    let active = null;

    function release() {
      if (!active) return;
      if (active.sheet) active.sheet.style.overflowY = "";
      frame.style.overflowX = "";
      active = null;
    }

    frame.addEventListener(
      "touchstart",
      (event) => {
        if (!nativeSlide() || event.touches.length !== 1) {
          release();
          return;
        }
        const touch = event.touches[0];
        const sheet = frame.closest(".work-sheet");
        active = {
          id: touch.identifier,
          x: touch.clientX,
          y: touch.clientY,
          sheet,
          top: sheet ? sheet.scrollTop : 0,
          left: frame.scrollLeft,
          axis: "",
        };
      },
      { passive: true }
    );

    frame.addEventListener(
      "touchmove",
      (event) => {
        if (!active || !nativeSlide()) {
          release();
          return;
        }
        const touch = [...event.touches].find((item) => item.identifier === active.id);
        if (!touch) return;
        const dx = touch.clientX - active.x;
        const dy = touch.clientY - active.y;
        if (!active.axis) {
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
          active.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
          if (active.axis === "x") {
            if (active.sheet) {
              active.sheet.scrollTop = active.top;
              active.sheet.style.overflowY = "hidden";
            }
          } else {
            frame.scrollLeft = active.left;
            frame.style.overflowX = "hidden";
          }
        }
        if (active.axis === "x" && active.sheet) active.sheet.scrollTop = active.top;
        else if (active.axis === "y") frame.scrollLeft = active.left;
      },
      { passive: true }
    );

    frame.addEventListener(
      "touchend",
      (event) => {
        if (!active) return;
        if ([...event.changedTouches].some((item) => item.identifier === active.id)) release();
      },
      { passive: true }
    );
    frame.addEventListener("touchcancel", release, { passive: true });
  }

  bindNativeAxisLock();

  function step(direction) {
    if (fits()) return;
    if (nativeSlide()) {
      frame.scrollBy({
        left: direction > 0 ? frame.clientWidth : -frame.clientWidth,
        behavior: reduced ? "auto" : "smooth",
      });
      return;
    }
    const { min } = limits();
    if (direction > 0) {
      if (state.offset <= min + 1) {
        animateTo(0);
        return;
      }
      animateTo(Math.max(min, state.offset - frame.clientWidth));
      return;
    }
    animateTo(Math.min(0, state.offset + frame.clientWidth));
  }

  slide._slideStep = step;

  if (button) button.addEventListener("click", () => step(1));
  if (prev) prev.addEventListener("click", () => step(-1));

  function layout() {
    const width = frame.clientWidth;
    const view = slideViewHeight();
    if (Math.abs(width - lastWidth) >= 0.5 || Math.abs(view - lastView) >= 0.5) {
      lastWidth = width;
      lastView = view;
      applyFrameSize();
    }
    placeButtons();
    sync();
  }

  const boardScroller = frame.closest(".work-board");
  if (boardScroller) boardScroller.addEventListener("scroll", placeButtons, { passive: true });
  if (sheet) sheet.addEventListener("scroll", placeButtons, { passive: true });
  if (sheet) {
    sheet.addEventListener("transitionend", (event) => {
      if (event.target === sheet && event.propertyName === "transform") placeButtons();
    });
  }

  if (window.ResizeObserver) {
    const observer = new ResizeObserver(layout);
    observer.observe(frame);
    const board = frame.closest(".work-board");
    if (board) observer.observe(board);
  }
  const refresh = () => {
    lastWidth = -1;
    layout();
  };
  track.querySelectorAll("img").forEach((img) => {
    if (!img.complete) img.addEventListener("load", refresh, { once: true });
  });
  const portrait = frame.closest(".work-board")?.querySelector(".work-photo");
  if (portrait && !portrait.complete) portrait.addEventListener("load", refresh, { once: true });
  layout();
}

function bindSlides(root) {
  clearSlideControls();
  root.querySelectorAll(".work-slide").forEach(setupSlide);
}

const LEAFLET_DEFAULT_WIDTHS = [148, 150, 150, 148];

function leafletWidths(values) {
  const source = Array.isArray(values) ? values : [];
  return LEAFLET_DEFAULT_WIDTHS.map((fallback, index) => {
    const number = Number(source[index]);
    return number > 0 ? number : fallback;
  });
}

function leafletSlice(url, total, start, size) {
  if (!url || !(size > 0) || !(total > 0)) return "";
  const scale = (total / size) * 100;
  const pos = total - size > 0.0001 ? (start / (total - size)) * 100 : 0;
  const safe = escapeHtml(url).replaceAll("'", "%27");
  return `background-image:url('${safe}');background-size:${scale}% 100%;background-position:${pos}% 50%`;
}

function leafletPanel(className, box, front, back, shade) {
  const bookShade = shade === "book" ? '<div class="leaflet-shade leaflet-shade-book"></div>' : "";
  const gateShade = shade === "gate" ? '<div class="leaflet-shade leaflet-shade-gate"></div>' : "";
  return `
    <div class="leaflet-panel ${className}" style="${box}">
      <div class="leaflet-face leaflet-front" style="${front}"></div>
      <div class="leaflet-face leaflet-back" style="${back}">${bookShade}</div>
      ${gateShade}
    </div>`;
}

function leafletFlatPhoto(image, alt, fallbackAspect) {
  const width = Number(image.width) || 0;
  const height = Number(image.height) || 0;
  const known = width > 0 && height > 0;
  const aspect = known ? `${width} / ${height}` : fallbackAspect;
  const size = known ? ` width="${width}" height="${height}"` : "";
  return `<img class="leaflet-flat-photo" src="${escapeHtml(image.src)}" alt="${escapeHtml(alt)}"${size} style="aspect-ratio: ${aspect}" loading="lazy">`;
}

// closedGate: 4면 대문접지. 3단·병풍은 fold 값으로 여기에 더합니다.
function leafletHtml(item) {
  const outside = item.outside;
  const inside = item.inside;
  if (!outside || !outside.src || !inside || !inside.src) return "";
  const widths = leafletWidths(item.widths);
  const [w1, w2, w3, w4] = widths;
  const sum = w1 + w2 + w3 + w4;
  const insideWidth = Number(inside.width) || 0;
  const insideHeight = Number(inside.height) || 0;
  const aspect = insideWidth > 0 && insideHeight > 0 ? `${insideWidth} / ${insideHeight}` : `${sum} / 210`;
  const left = ((w1 + w2) / sum) * 100;
  const right = ((w3 + w4) / sum) * 100;
  const p1 = (w1 / (w1 + w2)) * 100;
  const p2 = (w2 / (w1 + w2)) * 100;
  const p3 = (w3 / (w3 + w4)) * 100;
  const p4 = (w4 / (w3 + w4)) * 100;
  const insideStart = [0, w1, w1 + w2, w1 + w2 + w3];
  const outsideStart = [0, w4, w4 + w3, w4 + w3 + w2];
  const outsideSize = [w4, w3, w2, w1];
  const fronts = widths.map((size, index) => leafletSlice(inside.src, sum, insideStart[index], size));
  const backs = [3, 2, 1, 0].map((panel) => leafletSlice(outside.src, sum, outsideStart[panel], outsideSize[panel]));
  return `
    <div class="leaflet-scroll" data-widths="${widths.join(",")}" data-progress="0" style="--leaflet-aspect: ${aspect}" role="img" aria-label="리플렛, 대문접지">
      <div class="leaflet-sticky">
        <div class="leaflet-flat">
          ${leafletFlatPhoto(inside, "안쪽면", aspect)}
          ${leafletFlatPhoto(outside, "바깥면", aspect)}
        </div>
        <div class="leaflet-scene">
          <div class="leaflet-book">
            <div class="leaflet-half leaflet-half-right" style="left:${left}%;width:${right}%">
              ${leafletPanel("leaflet-p3", `left:0;width:${p3}%`, fronts[2], backs[2], "gate")}
              ${leafletPanel("leaflet-p4", `left:${p3}%;width:${p4}%`, fronts[3], backs[3], "book")}
            </div>
            <div class="leaflet-half leaflet-half-left" style="left:0;width:${left}%">
              ${leafletPanel("leaflet-p2", `left:${p1}%;width:${p2}%`, fronts[1], backs[1], "gate")}
              ${leafletPanel("leaflet-p1", `left:0;width:${p1}%`, fronts[0], backs[0], "")}
            </div>
          </div>
        </div>
      </div>
    </div>`;
}

function leafletAspectRatio(section) {
  const raw = getComputedStyle(section).getPropertyValue("--leaflet-aspect");
  const parts = String(raw || "").split("/");
  const width = parseFloat(parts[0]);
  const height = parseFloat(parts[1]);
  if (width > 0 && height > 0) return height / width;
  return 210 / 596;
}

function leafletPaperSize(areaWidth, viewHeight, aspect) {
  let width = areaWidth;
  let height = width * aspect;
  const limit = viewHeight * 0.85;
  if (height > limit && aspect > 0) {
    height = limit;
    width = height / aspect;
  }
  return { width, height };
}

function leafletFold(progress) {
  const value = Math.min(1, Math.max(0, progress));
  if (value <= 0.45) return { book: 1 - value / 0.45, gate: 1 };
  if (value < 0.55) return { book: 0, gate: 1 };
  return { book: 0, gate: (1 - value) / 0.45 };
}

function leafletFoldProgress(raw) {
  if (raw <= 0.15) return 0;
  if (raw >= 0.85) return 1;
  return (raw - 0.15) / 0.7;
}

function leafletScroller(section) {
  let node = section.parentElement;
  while (node && node !== document.documentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === "auto" || overflow === "scroll") return node;
    node = node.parentElement;
  }
  return document.scrollingElement || document.documentElement;
}

function leafletSnapMetrics(section, scroller) {
  const paper = section.querySelector(".leaflet-sticky");
  const paperHeight = paper ? paper.offsetHeight : 0;
  const view = scroller.clientHeight;
  const pin = Math.max(0, (view - paperHeight) / 2);
  const sectionRect = section.getBoundingClientRect();
  const scrollerRect = scroller.getBoundingClientRect();
  const pinTop = sectionRect.top - scrollerRect.top + scroller.scrollTop;
  const travel = Math.max(0, section.offsetHeight - paperHeight);
  return { start: pinTop - pin, travel, pin, paperHeight, view };
}

function leafletRawProgress(section, scroller) {
  const info = leafletSnapMetrics(section, scroller);
  if (!(info.view > 0) || !(info.travel > 0)) return 0;
  return Math.min(1, Math.max(0, (scroller.scrollTop - info.start) / info.travel));
}

function fitMobileLeafletEnd(section) {
  const inner = section.closest(".work-board-inner");
  const sheet = section.closest(".work-sheet");
  if (!inner || !sheet) return;
  const mark = `${section.offsetHeight}:${sheet.clientHeight}`;
  if (section.dataset.endFit === mark) return;
  if (inner.style.paddingBottom !== "0px") inner.style.paddingBottom = "0px";
  const info = leafletSnapMetrics(section, sheet);
  const overshoot = sheet.scrollHeight - sheet.clientHeight - (info.start + info.travel);
  const pad = overshoot < -1 ? `${Math.round(-overshoot)}px` : "0px";
  if (inner.style.paddingBottom !== pad) inner.style.paddingBottom = pad;
  section.dataset.endFit = `${section.offsetHeight}:${sheet.clientHeight}`;
}

function leafletSceneOf(section) {
  const stage = section._leafletStage;
  if (stage) {
    const scene = stage.querySelector(".leaflet-scene");
    if (scene) return scene;
  }
  return section.querySelector(".leaflet-scene");
}

function leafletSpreadBox() {
  const style = getComputedStyle(document.documentElement);
  const start = parseFloat(style.getPropertyValue("--detail-grid-x"));
  const end = parseFloat(style.getPropertyValue("--detail-grid-end"));
  if (Number.isFinite(start) && end > start + 1) return { left: start, width: end - start };
  return null;
}

function leafletPort(sheet) {
  const layer = sheet.parentElement;
  let port =
    (layer && layer.querySelector(":scope > .leaflet-port")) ||
    sheet.querySelector(":scope > .leaflet-port");
  if (!port) {
    port = document.createElement("div");
    port.className = "leaflet-port";
    port.addEventListener(
      "wheel",
      (event) => {
        const scene = event.target.closest && event.target.closest(".leaflet-scene");
        const owner = scene && scene._leafletSection;
        const scroller = owner ? leafletScroller(owner) : null;
        if (!scroller) return;
        event.preventDefault();
        scroller.scrollTop += wheelPixels(event);
      },
      { passive: false }
    );
    sheet.insertBefore(port, sheet.querySelector(".work-close"));
  }
  return port;
}

function leafletMount(section) {
  const sheet = section.closest(".work-sheet");
  const scene = leafletSceneOf(section);
  if (!sheet || !scene) return null;
  const port = leafletPort(sheet);
  let stage = section._leafletStage;
  if (!stage || !stage.isConnected) {
    stage = document.createElement("div");
    stage.className = "leaflet-stage";
    section._leafletStage = stage;
    port.appendChild(stage);
  }
  if (scene.parentElement !== stage) stage.appendChild(scene);
  scene._leafletSection = section;
  return stage;
}

function leafletUnmount(section) {
  const stage = section._leafletStage;
  const scene = stage && stage.querySelector(".leaflet-scene");
  const sticky = section.querySelector(".leaflet-sticky");
  if (scene && sticky) sticky.appendChild(scene);
  if (stage) stage.remove();
  section._leafletStage = null;
}

function clearLeafletStages() {
  document.querySelectorAll(".leaflet-stage").forEach((node) => node.remove());
}

function placeLeafletPort(port, section) {
  const sheet = section.closest(".work-sheet");
  const board = section.closest(".work-board");
  if (!sheet || !board) return;
  const mobile = mobileLayout();
  const host = mobile ? sheet.parentElement || sheet : sheet;
  if (port.parentElement !== host) {
    if (host === sheet) host.insertBefore(port, sheet.querySelector(".work-close"));
    else host.appendChild(port);
  }
  port.style.zIndex = mobile ? "26" : "";
  const layer = sheet.parentElement;
  if (layer) {
    layer.querySelectorAll(":scope > .leaflet-port").forEach((node) => {
      if (node !== port) node.remove();
    });
  }
  sheet.querySelectorAll(":scope > .leaflet-port").forEach((node) => {
    if (node !== port) node.remove();
  });
  const narrow = window.matchMedia("(max-width: 900px)").matches;
  const sheetRect = sheet.getBoundingClientRect();
  port.style.left = "0px";
  port.style.width = `${sheet.clientWidth}px`;
  if (narrow) {
    port.style.top = "0px";
    port.style.height = `${sheet.clientHeight}px`;
    return;
  }
  const boardRect = board.getBoundingClientRect();
  port.style.top = `${boardRect.top - sheetRect.top}px`;
  port.style.height = `${board.clientHeight}px`;
}

function placeLeafletStage(stage, section, spread, paperHeight) {
  const port = stage.parentElement;
  const sticky = section.querySelector(".leaflet-sticky");
  if (!port || !sticky) return;
  placeLeafletPort(port, section);
  const portRect = port.getBoundingClientRect();
  const stickyRect = sticky.getBoundingClientRect();
  stage.style.left = `${spread.left - portRect.left}px`;
  stage.style.top = `${stickyRect.top - portRect.top}px`;
  stage.style.width = `${spread.width}px`;
  stage.style.height = `${paperHeight}px`;
}

function leafletFoldPoints(width, widths, progress) {
  const [w1, w2, w3, w4] = widths;
  const sum = w1 + w2 + w3 + w4;
  const p1 = (width * w1) / sum;
  const p2 = (width * w2) / sum;
  const p3 = (width * w3) / sum;
  const p4 = (width * w4) / sum;
  const fold = leafletFold(progress);
  const bookAngle = fold.book * 180;
  const gateAngle = fold.gate * 180;
  const cosB = Math.cos((bookAngle * Math.PI) / 180);
  const cosG = Math.cos((gateAngle * Math.PI) / 180);
  const points = [0, (-p2 - p1 * cosG) * cosB, -p2 * cosB, p3, p3 + p4 * cosG];
  return {
    min: Math.min(...points),
    max: Math.max(...points),
    p1,
    p2,
    fold,
    bookAngle,
    gateAngle,
  };
}

function leafletMobileScale(openWidth, widths, progress, openHeight, view) {
  const box = leafletFoldPoints(openWidth, widths, progress);
  const span = Math.max(1, box.max - box.min);
  let scale = openWidth / span;
  if (view > 0 && openHeight > 0 && openHeight * scale > view * 0.85) {
    scale = (view * 0.85) / openHeight;
  }
  return scale;
}

function leafletVisualSize(openWidth, openHeight, widths, progress, view) {
  const box = leafletFoldPoints(openWidth, widths, progress);
  const scale = leafletMobileScale(openWidth, widths, progress, openHeight, view);
  return {
    width: (box.max - box.min) * scale,
    height: openHeight * scale,
  };
}

function leafletMobileFit(section, paper, scale) {
  const sticky = section.querySelector(".leaflet-sticky");
  const scene = section.querySelector(".leaflet-scene");
  if (!sticky || !scene) return;
  let fit = section.querySelector(".leaflet-fit");
  if (!fit) {
    fit = document.createElement("div");
    fit.className = "leaflet-fit";
    sticky.appendChild(fit);
  }
  if (scene.parentElement !== fit) fit.appendChild(scene);
  fit.style.width = `${paper.width}px`;
  fit.style.height = `${paper.height}px`;
  fit.style.transformOrigin = "center center";
  fit.style.transform = `scale(${scale})`;
}

function leafletClearMobileFit(section) {
  const fit = section.querySelector(".leaflet-fit");
  if (!fit) return;
  const scene = fit.querySelector(".leaflet-scene");
  const sticky = section.querySelector(".leaflet-sticky");
  if (scene && sticky) sticky.appendChild(scene);
  fit.remove();
}

function paintLeaflet(section, width, widths, progress) {
  const box = leafletFoldPoints(width, widths, progress);
  const { min, max, p1, p2, fold, bookAngle, gateAngle } = box;
  const shift = width / 2 - (p1 + p2 + (min + max) / 2);
  const scene = leafletSceneOf(section);
  if (!scene) return;
  const book = scene.querySelector(".leaflet-book");
  const left = scene.querySelector(".leaflet-half-left");
  const flapLeft = scene.querySelector(".leaflet-p1");
  const flapRight = scene.querySelector(".leaflet-p4");
  if (!book || !left || !flapLeft || !flapRight) return;
  const bookLift = fold.book > 0.001 ? 3 : 0;
  const gateLift = fold.gate > 0.001 ? 1 : 0;
  book.style.transform = `translate3d(${shift}px, 0, 0)`;
  const stage = scene.parentElement;
  if (stage && stage.classList.contains("leaflet-stage")) stage.style.transform = "";
  left.style.transform = `translateZ(${bookLift}px) rotateY(${bookAngle}deg)`;
  flapLeft.style.transform = `translateZ(${gateLift}px) rotateY(${gateAngle}deg)`;
  flapRight.style.transform = `translateZ(${gateLift}px) rotateY(${-gateAngle}deg)`;
  const gateShade = String(fold.gate * 0.1);
  const bookShade = String(fold.book * 0.1);
  scene.querySelectorAll(".leaflet-shade-gate").forEach((node) => {
    node.style.opacity = gateShade;
  });
  scene.querySelectorAll(".leaflet-shade-book").forEach((node) => {
    node.style.opacity = bookShade;
  });
}

function layoutLeaflet(section) {
  if (section.closest("[hidden]")) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    leafletClearMobileFit(section);
    leafletUnmount(section);
    return;
  }
  const scroller = leafletScroller(section);
  const view = scroller.clientHeight;
  const column = section.clientWidth;
  if (!(view > 0) || !(column > 0)) return;
  const box = section.getBoundingClientRect();
  const spread = mobileLayout()
    ? { left: 20, width: Math.max(0, window.innerWidth - 40) }
    : leafletSpreadBox() || { left: box.left, width: column };
  const paper = leafletPaperSize(spread.width, view, leafletAspectRatio(section));
  const widths = leafletWidths(String(section.dataset.widths || "").split(","));
  const mobile = mobileLayout();
  const foldedScale = mobile ? leafletMobileScale(paper.width, widths, 0, paper.height, view) : 1;
  const slotHeight = paper.height * foldedScale;
  const pin = Math.max(0, (view - slotHeight) / 2);
  section.style.setProperty("--leaflet-scroll", `${view * (mobile ? 1 : 2)}px`);
  section.style.setProperty("--leaflet-paper", `${slotHeight}px`);
  section.style.setProperty("--leaflet-pin", `${pin}px`);
  const inner = section.closest(".work-board-inner");
  if (inner) {
    const narrow = window.matchMedia("(max-width: 900px)").matches;
    if (!narrow) {
      if (inner.style.paddingBottom) inner.style.paddingBottom = "";
    } else if (mobileLayout()) {
      fitMobileLeafletEnd(section);
    } else {
      const gap = parseFloat(getComputedStyle(inner).rowGap || getComputedStyle(inner).gap) || 40;
      const room = Math.max(gap, pin);
      if (inner.style.paddingBottom !== `${room}px`) inner.style.paddingBottom = `${room}px`;
    }
  }
  if (mobileLayout()) {
    leafletUnmount(section);
    const sheet = section.closest(".work-sheet");
    const layer = sheet && sheet.parentElement;
    [layer, sheet].forEach((host) => {
      if (!host) return;
      host.querySelectorAll(":scope > .leaflet-port").forEach((node) => node.remove());
    });
    const scene = section.querySelector(".leaflet-scene");
    const book = scene && scene.querySelector(".leaflet-book");
    if (book) {
      book.style.width = `${paper.width}px`;
      book.style.height = `${paper.height}px`;
    }
    const raw = leafletRawProgress(section, scroller);
    const progress = leafletFoldProgress(raw);
    const scale = leafletMobileScale(paper.width, widths, progress, paper.height, view);
    leafletMobileFit(section, paper, scale);
    const sizeText = (value) => {
      const drawn = leafletVisualSize(paper.width, paper.height, widths, value, view);
      return `${Math.round(drawn.width)}x${Math.round(drawn.height)}`;
    };
    section.dataset.raw = raw.toFixed(4);
    section.dataset.progress = progress.toFixed(4);
    section.dataset.paperWidth = String(Math.round(paper.width));
    section.dataset.paperHeight = String(Math.round(paper.height));
    section.dataset.folded = sizeText(0);
    section.dataset.half = sizeText(0.5);
    section.dataset.open = sizeText(1);
    if (scene) paintLeaflet(section, paper.width, widths, progress);
    return;
  }
  leafletClearMobileFit(section);
  const stage = leafletMount(section);
  if (!stage) return;
  placeLeafletStage(stage, section, spread, paper.height);
  const scene = leafletSceneOf(section);
  const book = scene && scene.querySelector(".leaflet-book");
  if (!book) return;
  book.style.width = `${paper.width}px`;
  book.style.height = `${paper.height}px`;
  const raw = leafletRawProgress(section, scroller);
  const progress = leafletFoldProgress(raw);
  section.dataset.raw = raw.toFixed(4);
  section.dataset.progress = progress.toFixed(4);
  section.dataset.paperWidth = String(Math.round(paper.width));
  section.dataset.paperHeight = String(Math.round(paper.height));
  paintLeaflet(section, paper.width, widths, progress);
}

let leafletListening = false;

function layoutLeaflets() {
  document.querySelectorAll(".leaflet-scroll").forEach(layoutLeaflet);
}

function bindLeaflets(root) {
  if (!leafletListening) {
    leafletListening = true;
    document.addEventListener("scroll", layoutLeaflets, true);
    window.addEventListener("resize", layoutLeaflets);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.addEventListener) reduced.addEventListener("change", layoutLeaflets);
    const board = root && root.classList.contains("work-board") ? root : null;
    if (board && window.ResizeObserver && !board.dataset.leafletObserve) {
      board.dataset.leafletObserve = "1";
      const observer = new ResizeObserver(() => layoutLeaflets());
      observer.observe(board);
    }
  }
  layoutLeaflets();
  requestAnimationFrame(layoutLeaflets);
}

function mediaHtml(project) {
  const items = Array.isArray(project.detailMedia) ? project.detailMedia : [];
  const list = items.length
    ? items
    : project.image && project.image.src
      ? [{ type: "image", image: project.image }]
      : [];
  return list
    .map((item) => {
      if (!item) return "";
      if (item.type === "slide") return slideHtml(item.images || [], project.title, item.gap);
      if (item.type === "leaflet") return leafletHtml(item);
      return photoTag(item.image, "work-photo", false, project.title);
    })
    .filter(Boolean)
    .join("");
}

const PAGE_TITLE = document.title;

function fillWork(project) {
  restoreWorkPin();
  const title = tidyBreaks(project.title);
  const subtitleText = tidyBreaks(project.subtitle);
  const subtitle = subtitleText
    ? `<p class="work-subtitle">${escapeHtml(subtitleText)}</p>`
    : "";
  WORK_COPY.innerHTML = `
    <div class="work-title-col">
      <div class="work-head">
        <h2 class="work-title" id="work-title">${escapeHtml(title)}</h2>
        ${subtitle}
      </div>
      ${descriptionHtml(project.description)}
    </div>
    ${metaHtml(project)}
  `;
  clearLeafletStages();
  const media = mediaHtml(project);
  WORK_BOARD.innerHTML = media ? `<div class="work-board-inner">${media}</div>` : "";
  bindSlides(WORK_BOARD);
  bindLeaflets(WORK_BOARD);
  WORK_BOARD.querySelectorAll(".work-photo, .work-slide-photo").forEach((img) => {
    if (img.complete) sharpenDetailImage(img);
    else img.addEventListener("load", () => sharpenDetailImage(img), { once: true });
  });
  resetWorkScroll();
}

function resetWorkScroll() {
  WORK_BOARD.scrollTop = 0;
  WORK_COPY.scrollTop = 0;
  const sheet = document.querySelector(".work-sheet");
  if (sheet) {
    sheet.scrollTop = 0;
    sheet.style.scrollSnapType = "";
  }
  const titleCol = WORK_COPY.querySelector(".work-title-col");
  if (titleCol) titleCol.scrollTop = 0;
}

function openWork(id) {
  const project = projects.find((item) => item.id === id);
  if (!project) {
    if (workIdFromHash()) {
      history.replaceState({ work: null }, "", `${location.pathname}${location.search}`);
    }
    closeWork({ animate: false });
    return;
  }

  fillWork(project);
  document.title = oneLine(project.title) ? `${oneLine(project.title)} — Design:D` : PAGE_TITLE;
  const main = document.querySelector("main");
  const already = document.body.classList.contains("is-work-open");
  if (!already) {
    workScroll = main.scrollTop;
    workReturnFocus = document.activeElement;
    document.body.classList.add("is-work-open");
    main.inert = true;
    chooseMobileHover();
  }

  workCloseToken += 1;
  WORK_LAYER.hidden = false;
  WORK_LAYER.classList.remove("is-closing");
  WORK_LAYER.classList.remove("is-open");
  void WORK_LAYER.offsetWidth;
  resetWorkScroll();
  WORK_LAYER.classList.add("is-open");
  openWorkId = id;
  if (!mobileLayout()) WORK_CLOSE.focus({ preventScroll: true });
  resetWorkScroll();
  enterPopupLogo();
  syncDetailColumns();
}

function closeWork({ animate = true } = {}) {
  const main = document.querySelector("main");
  if (WORK_LAYER.hidden && !document.body.classList.contains("is-work-open")) {
    openWorkId = "";
    return;
  }

  document.title = PAGE_TITLE;
  leavePopupLogo({ immediate: !animate });

  const token = ++workCloseToken;
  let finished = false;
  const finish = () => {
    if (finished || token !== workCloseToken) return;
    finished = true;
    clearLeafletStages();
    WORK_LAYER.hidden = true;
    WORK_LAYER.classList.remove("is-open", "is-closing");
    document.body.classList.remove("is-work-open");
    main.inert = false;
    main.scrollTop = workScroll;
    chooseMobileHover();
    openWorkId = "";
    const back = workReturnFocus;
    workReturnFocus = null;
    if (back && document.contains(back) && typeof back.focus === "function") back.focus({ preventScroll: true });
  };

  if (!animate) {
    finish();
    return;
  }

  WORK_LAYER.classList.remove("is-open");
  WORK_LAYER.classList.add("is-closing");
  const sheet = WORK_LAYER.querySelector(".work-sheet");
  const onEnd = (event) => {
    if (event.target !== sheet || event.propertyName !== "transform") return;
    sheet.removeEventListener("transitionend", onEnd);
    finish();
  };
  sheet.addEventListener("transitionend", onEnd);
  window.setTimeout(finish, 450);
}

function requestCloseWork() {
  if (workIdFromHash()) {
    history.back();
    return;
  }
  closeWork();
}

function syncWorkFromLocation() {
  const id = workIdFromHash();
  if (id) openWork(id);
  else if (mobileLayout()) closeWork({ animate: false });
  else closeWork();
}

function workFocusables() {
  const selector = "button:not([disabled]), a[href]";
  const dialog = WORK_LAYER.querySelector(".work-sheet");
  const header = document.querySelector(".header");
  const visible = (element) => {
    if (!element || element.closest("[hidden]")) return false;
    if (getComputedStyle(element).visibility === "hidden") return false;
    return element.getClientRects().length > 0;
  };
  const dialogItems = [...dialog.querySelectorAll(selector)].filter(visible);
  const close = dialogItems.filter((element) => element.classList.contains("work-close"));
  const slides = dialogItems.filter((element) => !element.classList.contains("work-close"));
  const bar = [...header.querySelectorAll(selector)].filter(visible);
  const email = document.querySelector(".email");
  if (email && !header.contains(email) && visible(email)) bar.push(email);
  const kakao = document.querySelector(".kakao");
  if (kakao && visible(kakao)) bar.push(kakao);
  return [...close, ...slides, ...bar];
}

function visibleWorkSlide() {
  const slides = [...document.querySelectorAll(".work-slide")].filter((slide) => !slide.closest("[hidden]"));
  let best = null;
  let bestArea = 0;
  slides.forEach((slide) => {
    const box = slide.getBoundingClientRect();
    const scroller = slide.closest(".work-board") || slide.closest(".work-sheet");
    const view = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
    const height = Math.max(0, Math.min(box.bottom, view.bottom) - Math.max(box.top, view.top));
    const width = Math.max(0, Math.min(box.right, view.right) - Math.max(box.left, view.left));
    const area = height * width;
    if (area > bestArea) {
      best = slide;
      bestArea = area;
    }
  });
  return best;
}

function onWorkKeydown(event) {
  if (!document.body.classList.contains("is-work-open")) return;
  if (event.key === "Escape") {
    event.preventDefault();
    requestCloseWork();
    return;
  }
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    const target = event.target;
    if (target && (target.closest("input, textarea, select") || target.isContentEditable)) return;
    const focused = target && target.closest && target.closest(".work-slide");
    const slide = focused || visibleWorkSlide();
    if (!slide || typeof slide._slideStep !== "function") return;
    event.preventDefault();
    slide._slideStep(event.key === "ArrowRight" ? 1 : -1);
    return;
  }
  if (event.key !== "Tab") return;
  const items = workFocusables();
  if (!items.length) return;
  const index = items.indexOf(document.activeElement);
  event.preventDefault();
  const next = event.shiftKey
    ? index <= 0
      ? items.length - 1
      : index - 1
    : index === -1 || index === items.length - 1
      ? 0
      : index + 1;
    items[next].focus({ preventScroll: true });
}


let workDownOutside = false;

function workEventOutside(event) {
  if (event.button !== 0 && event.pointerType !== "touch") return false;
  const sheet = WORK_LAYER.querySelector(".work-sheet");
  const target = event.target;
  if (!sheet || !target || !target.closest) return false;
  if (sheet.contains(target)) return false;
  if (target.closest(".filter, .email")) return false;
  return true;
}

function onWorkPointerDown(event) {
  if (!document.body.classList.contains("is-work-open")) return;
  workDownOutside = workEventOutside(event);
}

function onWorkPointerUp(event) {
  if (!document.body.classList.contains("is-work-open")) {
    workDownOutside = false;
    return;
  }
  const downOutside = workDownOutside;
  workDownOutside = false;
  if (downOutside && workEventOutside(event)) requestCloseWork();
}

function bindWork() {
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  if (workIdFromHash()) {
    const id = workIdFromHash();
    history.replaceState({ work: null }, "", `${location.pathname}${location.search}`);
    history.pushState({ work: id }, "", `#work=${encodeURIComponent(id)}`);
  }

  window.addEventListener("popstate", syncWorkFromLocation);
  document.addEventListener("keydown", onWorkKeydown);
  document.addEventListener("pointerdown", onWorkPointerDown);
  document.addEventListener("pointerup", onWorkPointerUp);
  document.addEventListener("pointercancel", () => {
    workDownOutside = false;
  });
  document.addEventListener("wheel", onWorkTextWheel, { passive: false });
  WORK_CLOSE.addEventListener("click", requestCloseWork);
  window.addEventListener("designd:open-project", (event) => {
    const id = event.detail && event.detail.id;
    if (!id) return;
    history.pushState({ work: id }, "", `#work=${encodeURIComponent(id)}`);
    openWork(id);
  });
}

bindFilters();
bindKakao();
bindGrid();
bindMobileHover();
bindLogo();
bindTopFade();
bindWork();
syncScrollbarGutter();
syncHeaderOffset();
syncFilterScale();
syncTopFadeShape();

if (window.ResizeObserver) {
  const header = document.querySelector(".header");
  const headerObserver = new ResizeObserver(() => {
    syncHeaderOffset();
    syncTopFadeShape();
    syncMobileHover();
  });
  headerObserver.observe(header);
  const gridObserver = new ResizeObserver(() => {
    syncScrollbarGutter();
    if (GRID.clientWidth !== laidOutWidth || gridColumnCount() !== laidOutColumns) {
      layoutGrid();
    }
    syncFilterScale();
    syncTopFadeShape();
  });
  gridObserver.observe(GRID);
}

window.addEventListener("resize", () => {
  syncScrollbarGutter();
  layoutGrid();
  syncFilterScale();
  syncTopFadeShape();
  syncHeaderOffset();
  syncMobileHover();
});
if (document.fonts && document.fonts.ready) {
  const refitMobileDetail = () => {
    layoutGrid();
    syncFilterScale();
    syncTopFadeShape();
    syncMobileHover();
    if (mobileLayout() && document.body.classList.contains("is-work-open")) placeMobileWorkPin();
  };
  document.fonts.ready.then(refitMobileDetail);
  document.fonts.addEventListener("loadingdone", refitMobileDetail);
}

loadProjects().then((list) => {
  projects = list;
  renderProjects(projects);
  applyFilter();
  syncFilterScale();
  syncTopFadeShape();
  syncWorkFromLocation();
});
