// Example spec: a chat agent on Amazon Bedrock AgentCore, drawn on a 1920x1080 slide canvas.
// Shows the request path on one centre line, service groups, connect() for straight arrows,
// explicit points for the secondary flows, parts for a Morph build, and English/Korean labels.
//   node bin/draw.mjs skills/draw/examples/agent-on-agentcore.mjs --out skills/draw/examples/out
export const options = { locales: ["en", "ko"] }; // preset "deck" (the default)

export default function (d, { t }) {
  // ── base: frames and the user ───────────────────────────────────────────────
  d.awsCloud(250, 190, 1570, 660);
  d.region(274, 232, 1522, 600);
  const ROW = 420; // centre line of the request path
  const user = d.iconAt("Res_User_48_Light", 160, ROW, { title: t("User", "사용자"), sub: t("web chat", "웹 채팅") });

  // ── request: API Gateway (Cognito sign-in) to the chat handler ──────────────
  d.part("request");
  const api = d.iconAt("Arch_Amazon-API-Gateway_64", 390, ROW, { title: ["Amazon", "API Gateway"], sub: "REST · SSE" });
  const cognito = d.icon("Arch_Amazon-Cognito_64", 390, 590, { title: "Amazon Cognito", sub: "user pool" });
  const fn = d.iconAt("Arch_AWS-Lambda_64", 590, ROW, { title: "AWS Lambda", sub: "chat-handler" });
  d.connect(user, api);
  d.connect(api, fn);
  d.connect(api, cognito, { secondary: true });
  d.note(402, 545, t("verify token", "토큰 검증"));

  // ── agent: the runtime and the model ────────────────────────────────────────
  d.part("agent");
  const rt = d.group(720, 290, 380, 290, { icon: "Arch_Amazon-Bedrock-AgentCore_32", title: "AgentCore Runtime" });
  d.note(rt.x + 20, rt.y + 48, t("one microVM per session", "세션마다 microVM 하나"));
  const agent = d.rect(760, ROW - 36, 300, 72, { label: ["Strands agent", t("tool loop", "도구 루프")] });
  d.connect(fn, agent);
  d.note(678, ROW - 32, t("prompt", "프롬프트"), { align: "center" });
  const br = d.iconAt("Arch_Amazon-Bedrock_64", 1660, ROW, { title: "Amazon Bedrock", sub: "Anthropic Claude" });
  d.connect(agent, br);
  d.note(1380, ROW - 32, t("reason · pick tools", "추론 · 도구 선택"), { align: "center" });

  // ── tools: Gateway and its targets, under the runtime ───────────────────────
  d.part("tools");
  const gw = d.group(720, 640, 380, 170, { icon: "Arch_Amazon-Bedrock-AgentCore_32", title: "AgentCore Gateway" });
  d.icon("Res_AWS-Lambda_Lambda-Function_48", 830, 690, { size: 48, title: "AWS Lambda", sub: "orders-api" });
  d.icon("Res_Amazon-API-Gateway_Endpoint_48", 990, 690, { size: 48, title: t("Catalog API", "카탈로그 API"), sub: "OpenAPI" });
  d.connect(agent, gw);
  d.note(926, 600, "MCP");

  // ── ops: memory and traces, the secondary flows ─────────────────────────────
  d.part("ops");
  const mem = d.icon("Arch_Amazon-Bedrock-AgentCore_64", 1290, 650, { size: 48, title: ["AgentCore", "Memory"] });
  const obs = d.icon("Arch_Amazon-Bedrock-AgentCore_64", 1470, 650, { size: 48, title: ["AgentCore", "Observability"] });
  const cw = d.icon("Arch_Amazon-CloudWatch_64", 1660, 650, { size: 48, title: "Amazon CloudWatch", sub: t("traces · metrics", "트레이스 · 지표") });
  d.secondary([[rt.r + 4, 540], [mem.cx, 540], [mem.cx, mem.y - 4]], { start: true });
  d.note(mem.cx + 12, 580, t("history", "대화 기록"));
  d.secondary([[rt.r + 4, 500], [obs.cx, 500], [obs.cx, obs.y - 4]]);
  d.note(obs.cx + 12, 580, "OTEL");
  d.connect(obs, cw, { secondary: true });

  d.legend(250, 885, [
    { kind: "flow", text: t("A chat turn", "채팅 한 턴") },
    { kind: "secondary", text: t("Sign-in · memory · traces", "로그인 · 메모리 · 트레이스") },
  ]);
}
