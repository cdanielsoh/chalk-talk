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
// Render the frames on their own with: node bin/draw.mjs skills/slides/examples/chat-turn.mjs
export const options = { frames: 4, locales: ["en", "ko"] };

export default function (d, { t, frame, box, C, FADED }) {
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
