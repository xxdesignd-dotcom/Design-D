// Sanity를 연결하기 전, 또는 데이터를 못 불러올 때 쓰는 임시 작품 목록입니다.
//
// 이미지 넣는 법
// 1. assets 폴더에 아래 파일 이름으로 이미지를 넣습니다.
// 2. width, height는 그 이미지 파일의 실제 가로·세로 픽셀과 같게 바꿉니다.
//    카드 높이는 이 비율로 정해지고, 파일이 없어도 이 비율의 회색 박스가 남습니다.
// 3. 호버 영상은 없어도 됩니다. GIF는 마우스를 올리면 재생됩니다.
//    mp4도 같은 방식으로 재생되고, 파일 이름에 once가 있으면 한 번만 재생됩니다.
//
// client는 카드에 마우스를 올리면 왼쪽 아래에 나오는 이름입니다.
// 클라이언트 이름을 아직 받지 못해, 임시로 작품 제목을 넣어 두었습니다.
const FALLBACK_PROJECTS = [
  {
    id: "bi-ingan",
    title: "비인간",
    subtitle: "포스터와 공간 그래픽",
    client: "비인간",
    year: 2026,
    description: [
      {
        _type: "block",
        children: [{ _type: "span", text: "첫 문단입니다.\n문단 안에서 줄을 바꾼 자리입니다." }],
      },
      {
        _type: "block",
        children: [{ _type: "span", text: "다음 문단입니다." }],
      },
    ],
    detailMedia: [
      { type: "image", image: { src: "assets/01-bi-ingan.gif", width: 458, height: 814 } },
      {
        type: "slide",
        images: [
          { src: "assets/02-nobel-lecture.gif", width: 458, height: 648 },
          { src: "assets/03-kucmc.gif", width: 458, height: 609 },
        ],
      },
    ],
    categories: ["Graphic", "Conference"],
    scope: ["A3 포스터", "현수막"],
    order: 1,
    image: { src: "assets/01-bi-ingan.jpg", width: 1200, height: 1600 },
    video: "assets/01-bi-ingan.gif",
  },
  {
    id: "nobel-lecture",
    title: "노벨상 해설강연",
    client: "노벨상 해설강연",
    categories: ["Graphic", "Conference"],
    order: 2,
    image: { src: "assets/02-nobel-lecture.jpg", width: 1600, height: 1000 },
    video: "assets/02-nobel-lecture.gif",
  },
  {
    id: "kucmc",
    title: "KUCMC",
    client: "KUCMC",
    categories: ["Editorial", "Branding"],
    order: 3,
    image: { src: "assets/03-kucmc.jpg", width: 1400, height: 1750 },
    video: "assets/03-kucmc.gif",
    detailMedia: [
      {
        type: "image",
        image: { src: "assets/03-kucmc.jpg", width: 1400, height: 1750 },
      },
      {
        type: "leaflet",
        fold: "closedGate",
        widths: [148, 150, 150, 148],
        outside: { src: "assets/leaflet-kucmc-outside.png", width: 2384, height: 840 },
        inside: { src: "assets/leaflet-kucmc-inside.png", width: 2384, height: 840 },
      },
    ],
  },
  {
    id: "green-sports-camp",
    title: "그린스포츠캠프",
    client: "그린스포츠캠프",
    categories: ["Graphic", "Illustration", "Occasions"],
    order: 4,
    image: { src: "assets/04-green-sports-camp.jpg", width: 1500, height: 1200 },
    video: "assets/04-green-sports-camp.gif",
  },
  {
    id: "nonprofit-connect",
    title: "비영리 CONNECT",
    client: "비영리 CONNECT",
    categories: ["Graphic", "Conference"],
    order: 5,
    image: { src: "assets/05-nonprofit-connect.jpg", width: 1200, height: 1500 },
    video: "assets/05-nonprofit-connect.gif",
  },
  {
    id: "ip-cluster-daejeon",
    title: "지식재산클러스터와 대전의 미래",
    client: "지식재산클러스터와 대전의 미래",
    categories: ["Graphic", "Editorial", "Conference"],
    order: 6,
    image: { src: "assets/06-ip-cluster-daejeon.jpg", width: 1800, height: 1200 },
    video: "assets/06-ip-cluster-daejeon.gif",
  },
  {
    id: "ciai",
    title: "CIAI",
    client: "CIAI",
    categories: ["Branding"],
    order: 7,
    image: { src: "assets/07-ciai.jpg", width: 1400, height: 1400 },
    video: "",
  },
  {
    id: "dreaming-peace",
    title: "Dreaming Peace",
    client: "Dreaming Peace",
    categories: ["Graphic", "Occasions"],
    order: 8,
    image: { src: "assets/08-dreaming-peace.jpg", width: 1000, height: 1400 },
    video: "",
  },
];
