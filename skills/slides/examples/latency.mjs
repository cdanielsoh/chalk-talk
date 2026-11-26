// Example results frame: a drawn box with a title and legend around a native chart (the "chart" slot),
// and one callout. The bars stay chart data in PowerPoint; the numbers are illustrative.
export const options = { locales: ["en", "ko"] };

export default function (d, { t, C }) {
  const P50 = "#74c0fc", P90 = "#1971c2";
  d.part("frame");
  d.rect(112, 201, 1138, 619, { stroke: C.text });
  d.text(135, 224, t("Seconds per chat turn, by step", "채팅 한 턴의 단계별 시간 (초)"), { size: 24, bold: true });
  d.rect(135, 262, 22, 22, { stroke: P50, fill: P50, round: false, strokeWidth: 1 });
  d.text(165, 260, "p50", { size: 22 });
  d.rect(245, 262, 22, 22, { stroke: P90, fill: P90, round: false, strokeWidth: 1 });
  d.text(275, 260, "p90", { size: 22 });
  d.slot("chart", 127, 310, 1102, 497);

  d.part("why");
  d.rect(1293, 201, 533, 619, { stroke: C.purple, fill: "#ffffff" });
  d.text(1315, 221, t("Where the time goes", "시간이 쓰이는 곳"), { size: 24, color: C.purple, bold: true });
  let top = 289;
  for (const [head, body] of [
    [t("The model call is most of a turn", "모델 호출이 대부분"), t("1.6 s of 2.2 s at p50", "p50 2.2초 중 1.6초")],
    [t("Tools add the long tail", "긴 꼬리는 도구에서"), t("one slow API sets the p90", "느린 API 하나가 p90을 정합니다")],
    [t("Sign-in and memory are noise", "로그인과 메모리는 미미"), t("under 0.1 s each", "각각 0.1초 미만")],
  ]) {
    d.text(1315, top, head, { size: 22, bold: true });
    top = d.text(1315, top + 34, body, { size: 20, color: C.sub }).bottom + 100;
  }
}
