// Example scene: one chat turn on Amazon Bedrock AgentCore, as a 4-frame Morph build on the
// 1920x1080 slide canvas. It uses the moves from reference/morph.md:
//   hold    the user, the edge (API Gateway, Lambda) and the runtime stay put in every frame
//   carry   the prompt travels into the runtime (frame 2), above the edge so it crosses nothing;
//           the tool result comes up from the Gateway (frame 4)
//   source  the answer waits under the agent box (frame 3), then flies to the user (frame 4); it's
//           drawn under the box in both frames, so it never jumps over it
//   state   the agent's state line is its own part on top of the box: the state crossfades while the
//           box holds, so the answer waiting under the box never shows through
//   state   AgentCore Gateway waits faded from the first frame (the stage is laid out at once) and
//           lights up, with its tools, when the agent calls one (frame 3)
//   enter   the model and the ops services appear when the story needs them
//   leave   the prompt is used up by frame 4
//
// Frames 5–7 build on the same turn instead of starting a new example (reference/morph.md, "Build on
// one example"). The deck shows them as a second scene (deck.scene with range: [5, 7]), with its own
// title and steps; because it's the same spec, its pieces keep their names and morph across the
// boundary:
//   zoom    the runtime box grows into the stage (same part, new size: Morph resizes it) while the
//           rest of the overview leaves; the agent box moves into the corner (frame 5)
//   enter   the turn is laid out on a time axis: round 1's model call and tool call (frame 6), then
//           round 2's model call and the answer (frame 7), each bar as long as it takes
//   carry   the prompt, the tool result and the answer are the same chips as in frames 1–4
// The values are the illustrative p50s the latency slide charts next (model 1.6 s of about 2.2 s).
// Render the frames on their own with: node bin/draw.mjs skills/slides/examples/chat-turn.mjs
export const options = { frames: 7, locales: ["en", "ko"] };

export default function (d, kit) {
  return kit.frame >= 4 ? inside(d, kit) : overview(d, kit);
}

// Frames 1–4: one chat turn across the services.
function overview(d, { t, frame, box, C, FADED }) {
  const ROW = 470; // centre line of the request path
  const STATE = [t("waiting for a prompt", "프롬프트 대기"), t("reasoning", "추론 중"), t("calling a tool", "도구 호출"), t("writing the answer", "답변 작성")];
  const chip = (name, cx, cy, label, color, o = {}) => {
    d.part(name, { hidden: o.hidden });
    return d.chip(cx, cy, o.w ?? 170, 44, label, { fill: "#ffffff", stroke: color, labelColor: color });
  };
  const AT_USER = [160, 350];

  // The stage: what every frame shares.
  d.part("user");
  const user = d.iconAt("Res_User_48_Light", 160, ROW, { title: t("User", "사용자"), sub: t("web chat", "웹 채팅") });

  d.part("edge");
  const api = d.iconAt("Arch_Amazon-API-Gateway_64", 390, ROW, { title: ["Amazon", "API Gateway"] });
  const fn = d.iconAt("Arch_AWS-Lambda_64", 590, ROW, { title: "AWS Lambda", sub: "chat-handler" });
  d.connect(user, api);
  d.connect(api, fn);

  d.part("runtime");
  const rt = d.group(720, 330, 430, 290, { icon: "Arch_Amazon-Bedrock-AgentCore_32", title: "AgentCore Runtime" });
  const AGENT = [760, ROW - 40, 350, 80];
  d.connect(fn, box(...AGENT));

  // The answer is drawn before the agent box in frames 3 and 4: hidden under it, then flying out from
  // under it, so the stacking order never changes.
  if (frame === 2) chip("answer", 935, ROW - 18, t("answer", "답변"), C.green, { hidden: true });
  if (frame === 3) chip("answer", ...AT_USER, t("answer", "답변"), C.green);

  d.part("agent");
  const agent = d.rect(...AGENT, { fill: "#ffffff" });
  d.text(935, ROW - 32, "Strands agent", { size: 22, align: "center" });
  d.part("state");
  d.text(935, ROW + 4, STATE[frame], { size: 20, color: C.sub, align: "center" });

  if (frame === 0) chip("prompt", ...AT_USER, t("prompt", "프롬프트"), C.accent);
  if (frame === 1 || frame === 2) chip("prompt", 845, 396, t("prompt", "프롬프트"), C.accent);

  if (frame >= 1) {
    d.part("model");
    const br = d.iconAt("Arch_Amazon-Bedrock_64", 1660, ROW, { title: "Amazon Bedrock", sub: "Anthropic Claude" });
    d.connect(agent, br);
    d.note(1400, ROW - 34, t("reason · pick a tool", "추론 · 도구 선택"), { align: "center" });
  }

  d.part("tools");
  const live = frame >= 2;
  const gw = d.group(720, 680, 430, 160, { icon: "Arch_Amazon-Bedrock-AgentCore_32", title: "AgentCore Gateway", opacity: live ? 100 : FADED });
  if (live) {
    d.icon("Res_AWS-Lambda_Lambda-Function_48", 795, 730, { size: 48, title: "orders-api" });
    d.icon("Res_Amazon-API-Gateway_Endpoint_48", 905, 730, { size: 48, title: t("catalog", "카탈로그") });
    d.connect(agent, gw, { x: 935 });
    d.note(947, 640, "MCP");
  }
  // The tool result appears at the Gateway's edge (frame 3), then is carried up to the agent (frame 4).
  if (frame === 2) chip("result", 1072, 650, t("orders: 3", "주문 3건"), C.orange, { w: 150 });
  if (frame === 3) chip("result", 1035, 568, t("orders: 3", "주문 3건"), C.orange, { w: 150 });

  if (frame === 3) {
    d.part("ops");
    const mem = d.icon("Arch_Amazon-Bedrock-AgentCore_64", 1340, 690, { size: 48, title: ["AgentCore", "Memory"] });
    const obs = d.icon("Arch_Amazon-Bedrock-AgentCore_64", 1520, 690, { size: 48, title: ["AgentCore", "Observability"] });
    d.secondary([[rt.r + 4, 590], [mem.cx, 590], [mem.cx, mem.y - 4]], { start: true });
    d.secondary([[rt.r + 4, 555], [obs.cx, 555], [obs.cx, obs.y - 4]]);
  }
}

// Frames 5–7: the same turn inside the runtime, on a time axis.
function inside(d, { t, frame, C }) {
  const z = frame - 4; // 0: zoom, 1: round 1, 2: round 2
  const X0 = 640, X1 = 1700, TOTAL = 2.2; // seconds, illustrative p50s
  const x = (sec) => X0 + ((X1 - X0) * sec) / TOTAL;
  const chip = (name, cx, label, color, w = 170) => {
    d.part(name);
    d.chip(cx, 512, w, 44, label, { fill: "#ffffff", stroke: color, labelColor: color });
  };
  const bar = (name, from, to, label, color, fill) => {
    d.part(name);
    d.rect(x(from), 590, x(to) - x(from), 64, { stroke: color, fill, label, labelColor: color, labelSize: 20 });
  };

  d.part("runtime");
  d.group(160, 300, 1600, 520, { icon: "Arch_Amazon-Bedrock-AgentCore_32", title: "AgentCore Runtime" });

  d.part("axis");
  d.line([[X0, 690], [X1, 690]], { color: C.muted, width: 2 });
  for (const [sec, label] of [[0, "0"], [0.8, "0.8"], [1.3, "1.3"], [2.1, "2.1"]]) {
    d.line([[x(sec), 690], [x(sec), 702]], { color: C.muted, width: 2 }); // below the axis, touching it
    d.text(x(sec), 708, t(`${label} s`, `${label}초`), { size: 20, color: C.sub, align: "center" });
  }

  if (z >= 1) {
    bar("call1", 0, 0.8, [t("Model call 1", "모델 호출 1"), t("picks a tool", "도구 선택")], C.purple, "#f3d9fa");
    bar("tool", 0.8, 1.3, "orders-api", C.orange, "#fff4e6");
  }
  if (z >= 2) {
    bar("call2", 1.3, 2.1, [t("Model call 2", "모델 호출 2"), t("writes the answer", "답변 작성")], C.purple, "#f3d9fa");
    d.part("rest");
    d.rect(x(2.1), 590, x(2.2) - x(2.1), 64, { stroke: C.muted, fill: "#f1f3f5" });
    d.text(X1, 760, t("sign-in and memory: 0.1 s", "로그인과 메모리 0.1초"), { size: 20, color: C.sub, align: "right" });
  }

  d.part("agent");
  d.rect(220, 380, 320, 84, { fill: "#ffffff" });
  d.text(380, 388, "Strands agent", { size: 22, align: "center" });
  d.part("state");
  const STATE = [t("the same turn, timed", "같은 턴을 시간 순으로"), t("round 1 of 2", "두 번 중 첫 번째"), t("round 2 of 2", "두 번 중 두 번째")];
  d.text(380, 424, STATE[z], { size: 20, color: C.sub, align: "center" });

  chip("prompt", x(0) + 85, t("prompt", "프롬프트"), C.accent);
  if (z >= 1) chip("result", (x(0.8) + x(1.3)) / 2, t("orders: 3", "주문 3건"), C.orange, 150);
  if (z >= 2) {
    chip("answer", x(2.1) - 85, t("answer", "답변"), C.green);
    d.part("share");
    d.rect(220, 560, 320, 110, { stroke: C.purple, fill: "#ffffff" });
    d.text(380, 576, t("model calls", "모델 호출"), { size: 20, color: C.purple, align: "center" });
    d.text(380, 610, t("1.6 s of 2.2 s", "2.2초 중 1.6초"), { size: 26, color: C.purple, align: "center", bold: true });
  }
}
