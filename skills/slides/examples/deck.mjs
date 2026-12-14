// Example deck spec: how a chat turn runs on AgentCore. A cover, a section divider, a 4-frame Morph
// scene and a 3-frame scene that zooms into the same turn (one spec, two ranges), a results slide
// with a native chart, an options table and a closing slide. No template, so
// python-pptx's blank deck is used.
//   node bin/slides.mjs outline skills/slides/examples/deck.mjs     the story, before drawing
//   node bin/slides.mjs skills/slides/examples/deck.mjs --motion    -> examples/out/agentcore-turn.en.pptx
//   node bin/slides.mjs skills/slides/examples/deck.mjs --locale ko
export const brief = {
  title: "Chat agents on AgentCore",
  audience: "engineers new to AgentCore",
  ask: "run the chat agent on AgentCore Runtime",
  // The claims the ask rests on, in order. Every content slide names the one it supports (point).
  argument: [
    "A chat turn on AgentCore is a loop in the runtime that calls the model, tools and memory as services",
    "Most of a turn is the model call, so that is where to cut latency",
    "AgentCore Runtime beats running the loop in Lambda on the things that decide",
  ],
  arc: "evaluation",
  config: ["AgentCore Runtime"],
  length: 12,
};

export const options = { out: "out/agentcore-turn.{locale}.pptx", eaFont: "Apple SD Gothic Neo" };

export default function (deck, { t }) {
  deck.cover(t("Chat agents on AgentCore", "AgentCore 위의 채팅 에이전트"), {
    subtitle: t("How a turn runs, where the time goes, where to run it", "한 턴이 도는 방식, 시간이 드는 곳, 실행할 곳"),
  });
  deck.section(t("How a chat turn runs", "채팅 한 턴이 도는 방식"));
  deck.scene("chat-turn.mjs", {
    point: [1, 2],
    title: t("One chat turn on AgentCore", "AgentCore에서의 채팅 한 턴"),
    steps: [t("① Request", "① 요청"), t("② Reason", "② 추론"), t("③ Act", "③ 도구 호출"), t("④ Answer", "④ 답변")],
    frames: [
      t("The prompt comes in through API Gateway and Lambda", "프롬프트가 API Gateway와 Lambda를 거쳐 들어옵니다"),
      t("The agent gets its own runtime session and reasons with the model", "에이전트가 자기 런타임 세션에서 모델과 추론합니다"),
      t("It calls a tool through Gateway, and the result comes back from the tool", "Gateway로 도구를 부르고, 결과는 도구에서 나옵니다"),
      t("The answer goes back to the user, and memory and traces are kept", "답변이 사용자에게 돌아가고, 메모리와 트레이스가 남습니다"),
    ],
    takeaway: t("The runtime holds the loop, and tools and memory are services it calls", "런타임은 루프만 맡고, 도구와 메모리는 호출하는 서비스입니다"),
    source: t("Illustrative example architecture", "예시 아키텍처"),
    range: [1, 4],
  });
  // The same spec's frames 5–7, as a second scene: it zooms into the runtime and times the same turn,
  // so the audience builds on the example they just watched (reference/morph.md, "Build on one example").
  deck.scene("chat-turn.mjs", {
    point: 2,
    title: t("Inside the runtime, the same turn timed", "런타임 안에서 본 같은 턴"),
    steps: [t("① Zoom in", "① 확대"), t("② Round 1", "② 첫 번째 호출"), t("③ Round 2", "③ 두 번째 호출")],
    frames: [
      t("We zoom into the runtime and lay the same turn out in time", "런타임 안으로 들어가 같은 턴을 시간 순으로 펼칩니다"),
      t("In round 1 the model picks a tool, and the tool answers in half a second", "첫 번째 호출에서 모델이 도구를 고르고, 도구는 0.5초 만에 답합니다"),
      t("In round 2 the model writes the answer, so two model calls fill most of the turn", "두 번째 호출에서 모델이 답변을 쓰므로, 한 턴의 대부분을 모델 호출 두 번이 차지합니다"),
    ],
    takeaway: t("The turn waits mostly on the model, not on the tools", "한 턴은 도구보다 모델을 기다리는 시간이 대부분입니다"),
    source: t("Illustrative numbers for the turn above", "앞의 턴에 대한 예시 수치"),
    range: [5, 7],
  });
  deck.slide({
    point: 2,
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
    takeaway: t("Cut model time first, with a smaller model or fewer rounds", "모델 시간을 먼저 줄입니다. 더 작은 모델이나 더 적은 라운드로 줄입니다"),
    limit: t("Limit: illustrative numbers, not a benchmark", "한계: 예시 수치이며 벤치마크가 아닙니다"),
    source: t("Illustrative numbers for one turn on AgentCore Runtime", "AgentCore Runtime 한 턴의 예시 수치"),
  });
  // The options against the criteria the decision weighs, the winner in each row marked.
  deck.slide({
    point: 3,
    title: t("Where to run the agent loop", "에이전트 루프를 어디서 돌릴지"),
    tables: [{
      name: "options", x: 160, y: 300, w: 1600, h: 420,
      header: [t("Criterion", "기준"), "AWS Lambda", "AgentCore Runtime"],
      rows: [
        [t("Longest turn", "가장 긴 턴"), t("15 minutes", "15분"), t("8 hours", "8시간")],
        [t("Session isolation", "세션 격리"), t("per invocation", "호출 단위"), t("one microVM per session", "세션마다 microVM")],
        [t("Memory and tools", "메모리와 도구"), t("build your own", "직접 구현"), t("managed services", "관리형 서비스")],
        [t("Idle cost", "유휴 비용"), t("none", "없음"), t("none (billed per use)", "사용한 만큼 과금")],
      ],
      widths: [1.1, 1, 1.2],
      mark: [[0, 2], [1, 2], [2, 2], [3, 1], [3, 2]],
    }],
    takeaway: t("AgentCore Runtime wins on every criterion that decides a chat agent", "채팅 에이전트를 가르는 기준에서는 모두 AgentCore Runtime이 앞섭니다"),
    source: t("AWS service documentation, illustrative comparison", "AWS 서비스 문서, 예시 비교"),
  });
  deck.closing(t("Thank you", "감사합니다"));
}
