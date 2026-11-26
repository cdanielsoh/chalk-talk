// Example deck spec: a short chapter on how a chat turn runs on AgentCore, with a section divider, a
// 4-frame Morph scene and a results slide. No template, so python-pptx's blank deck is used.
//   node bin/slides.mjs outline skills/slides/examples/deck.mjs     the story, before drawing
//   node bin/slides.mjs skills/slides/examples/deck.mjs --motion    -> examples/out/agentcore-turn.pptx
//   node bin/slides.mjs skills/slides/examples/deck.mjs --locale ko
export const brief = {
  title: "Chat agents on AgentCore",
  audience: "engineers new to AgentCore",
  ask: "run the chat agent on AgentCore Runtime",
  length: 6,
};

export const options = { out: "out/agentcore-turn.{locale}.pptx", eaFont: "Apple SD Gothic Neo" };

export default function (deck, { t }) {
  deck.section(t("How a chat turn runs", "채팅 한 턴이 도는 방식"));
  deck.scene("chat-turn.mjs", {
    title: t("One chat turn on AgentCore", "AgentCore에서의 채팅 한 턴"),
    steps: [t("① Request", "① 요청"), t("② Reason", "② 추론"), t("③ Act", "③ 도구 호출"), t("④ Answer", "④ 답변")],
    frames: [
      t("The prompt comes in through API Gateway and Lambda", "프롬프트가 API Gateway와 Lambda를 거쳐 들어옵니다"),
      t("The agent gets its own runtime session and reasons with the model", "에이전트가 자기 런타임 세션에서 모델과 추론합니다"),
      t("It calls a tool through Gateway; the result comes from the tool", "Gateway로 도구를 부르고, 결과는 도구에서 나옵니다"),
      t("The answer goes back to the user; memory and traces are kept", "답변이 사용자에게 돌아가고, 메모리와 트레이스가 남습니다"),
    ],
    takeaway: t("The runtime holds the loop; tools and memory are services it calls", "런타임은 루프만 맡고, 도구와 메모리는 호출하는 서비스입니다"),
    source: t("Example architecture", "예시 아키텍처"),
  });
  deck.slide({
    title: t("Most of a turn is the model call", "한 턴의 대부분은 모델 호출입니다"),
    draw: "latency.mjs",
    charts: [{
      name: "latency", slot: "chart", format: "0.00",
      categories: [t("Sign-in", "로그인"), t("Model", "모델"), t("Tools", "도구"), t("Memory", "메모리")],
      series: [
        { name: "p50", values: [0.04, 1.6, 0.5, 0.08], color: "74C0FC" },
        { name: "p90", values: [0.09, 3.1, 1.2, 0.15], color: "1971C2" },
      ],
    }],
    takeaway: t("Cut model time first: a smaller model or fewer rounds", "모델 시간을 먼저 줄입니다: 더 작은 모델이나 더 적은 라운드"),
    limit: t("Limit: illustrative numbers, not a benchmark", "한계: 예시 수치이며 벤치마크가 아닙니다"),
    source: t("Illustrative numbers for this example", "이 예시를 위한 수치"),
  });
}
