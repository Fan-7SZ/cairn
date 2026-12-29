import {
  CellCode,
  Diagram,
  Dialogue,
  FileContent,
  GuideCell,
  GuideRow,
  GuideTable,
  InlineCode,
  Screenshot,
  SiteLink,
  Strong,
  Subheading,
  Text,
  Tip,
} from "../components/guide-text.tsx";
import type { Guide } from "../components/guide-view.tsx";
import {
  ConversationNote,
  ConversationStep,
  ConversationSteps,
  ConversationText,
  ConversationTurn,
} from "../ui/conversation.tsx";
import { caseImages, zhImages } from "./images.ts";

// 终端命令几张表的列宽, 上下对齐; 中间一列占剩下的, 窗口窄时先窄它
const COMMAND_WIDTHS = [260, undefined, 128];

/** 使用文档的中文正文 */
export const zhCN: Guide = {
  title: "cairn",
  intro: (
    <>
      <Text>
        cairn
        是一套面向软件开发的项目管理工具。它把计划、进度和文档放在一起，让每个想法都按同一套流程走到发布。你可以在网页上使用，也可以用终端命令；搭配
        Claude Code、Codex、DeepSeek Harness 或 Antigravity 时，cairn 自带的 skill 会让 agent
        也按这套流程工作。
      </Text>
      <Tip title="cairn 不是 harness">
        agent 仍然在你熟悉的工具里运行，cairn 负责流程和记录。没有 agent 也一样能用。
      </Tip>
    </>
  ),
  chapters: [
    {
      id: "from-idea-to-release",
      title: "从想法到发布",
      body: (
        <>
          <Text>
            在 cairn 里，每件要做的事都是一张<Strong>卡片</Strong>
            。它会依次经过登记、梳理、挑选、技术讨论、实现与验证、确认，最后随版本发布，途中产生的讨论、验收标准和核对记录都保存在卡片里。
          </Text>
          <Diagram image={zhImages.flow} alt="从登记到发布的流程" />
        </>
      ),
      sections: [
        {
          id: "decide-what-to-build",
          title: "决定做什么",
          body: (
            <>
              <Text>
                当你想做一个功能，或者有一件事需要处理时，在网页上新建一张卡片就可以了。新卡片会先进入
                <Strong>收件箱</Strong>。确定要做的，选好类型后点「接收」，它会进入
                <Strong>待办池</Strong>；不需要的可以直接删除。
              </Text>
              <Text>
                收件箱里的卡片还没有经过你的判断：随手记下的想法、agent
                发现的问题都先放在这里，类型也可以之后再选。待办池里的是你看过、确定要做的，在「卡片」一页能找到，接下来可以开始梳理。从收件箱删除的卡片不留记录；接收之后不想做了，可以「废弃」它，原因会保留下来。
              </Text>
              <Tip title="用终端或对话添加卡片">
                在终端里运行 <InlineCode>cairn box add "标题"</InlineCode>，或者在对话里让 agent
                替你添加。agent 在工作中发现的其他问题，经你同意后也会记到收件箱。
              </Tip>
              <Text>
                开发之前，先把想法谈具体，这一步叫<Strong>梳理</Strong>
                ：要做成什么样，有哪些情况要考虑，做到什么程度算完成。在 agent 里使用{" "}
                <InlineCode>cairn-refine</InlineCode> 这个
                skill，它会先了解项目的现状，再一轮一轮地向你提问，直到你们对这个功能的预期一致。这套提问方法参考并引用了
                Matt Pocock 的{" "}
                <SiteLink href="https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me">
                  grill-me
                </SiteLink>
                。
              </Text>
              <Text>
                谈定的结果会写成<Strong>验收标准</Strong>
                ，开发完成后就照它逐条确认。讨论的过程保存在卡片的<Strong>讨论记录</Strong>
                里，之后可以作为上下文提供给其他会话，也方便查阅。都写好后点「标为可以开工」，这张卡片就可以安排开发了。
              </Text>
              <Screenshot image={zhImages.criteria} alt="梳理中的卡片，写好了验收标准" />
              <Tip title="自己梳理">
                不使用 agent 时，在卡片上点「开始梳理」，自己填写验收标准。
              </Tip>
            </>
          ),
        },
        {
          id: "explore",
          title: "探索",
          body: (
            <>
              <Text>
                当你还不确定要做什么时，可以新建一张 <Strong>Spike</Strong> 类型的卡片，先进行
                <Strong>探索</Strong>
                。比如有几种方案需要比较，不确定技术上能不能实现，或者只是有一个想法，希望对话更自由一些，同时保留讨论纪要和产出。
              </Text>
              <Text>
                Spike 不需要梳理。在待办池里点「开始探索」，然后在 agent 里使用{" "}
                <InlineCode>cairn-spike</InlineCode> 这个
                skill。你可以让它查资料、比较方案，或者写一小段代码试一试。讨论纪要写在讨论记录里，调研结果、设计文档等产出列在卡片的「资料」中。
              </Text>
              <Screenshot image={zhImages.spike} alt="探索中的 Spike，保存了讨论记录和产出" />
              <Text>探索结束后，写下结论并完成卡片。需要开发的内容，再新建对应的卡片。</Text>
            </>
          ),
        },
        {
          id: "pick-a-version",
          title: "挑选版本",
          body: (
            <>
              <Text>
                卡片可以开工之后，要先放进一个版本，才会开始开发，这一步叫<Strong>挑选</Strong>。
                <Strong>版本</Strong>
                是计划一起发布的一组卡片，它们为同一个目标服务。在卡片上点「挑进版本」，选择一个已有的版本，或者当场新建。暂时不打算做的，留在「可以开工」就好，以后随时可以挑选。
              </Text>
              <Screenshot image={zhImages.pick} alt="为卡片选择版本" />
              <Text>
                版本号基于{" "}
                <SiteLink href="https://github.com/romversioning/romver">RomVer</SiteLink>，格式是{" "}
                <InlineCode>X.Y.Z</InlineCode>。新建版本时选择类型，发布时按类型递增：
              </Text>
              <GuideTable columns={["类型", "适用于", "版本号的变化"]}>
                <GuideRow>
                  <GuideCell>X 大改版</GuideCell>
                  <GuideCell>产品的核心形态发生变化</GuideCell>
                  <GuideCell>0.2.1 → 1.0.0</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>Y 新功能</GuideCell>
                  <GuideCell>新功能，或对现有功能的改动</GuideCell>
                  <GuideCell>0.2.1 → 0.3.0</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>Z 修复</GuideCell>
                  <GuideCell>修复问题，或用户察觉不到的改进</GuideCell>
                  <GuideCell>0.2.1 → 0.2.2</GuideCell>
                </GuideRow>
              </GuideTable>
              <Text>
                修复版本不放 Story。版本号在发布时生成，在此之前用 V1、V2
                这样的编号称呼；第一次发布时可以设定起始版本号。
              </Text>
              <Text>
                每个版本都可以写明<Strong>目标</Strong>和<Strong>怎样算达成</Strong>
                。目标用一句话说明这个版本要实现什么，怎样算达成则列出具体的标准，发布前会逐条核对。你可以在版本页填写，也可以在
                agent 里说「定义 V1」，和它一起商定目标，以及这个版本做什么、不做什么。
              </Text>
              <Text>
                计划版本时，可以先定目标，再挑选符合目标的卡片，这种方式适合新功能；也可以先有卡片，再决定放进哪个版本，适合修复和零散的改动。几个版本可以同时进行，互不等待，哪个先完成就先发布。例如开发新功能期间需要修复一个紧急的
                Bug，可以为它新建一个修复版本，单独发布。
              </Text>
              <Tip title="把几个版本一起发布">
                在版本页选择「合并到其他版本」，卡片会移到目标版本，原来的版本不再保留。目标、怎样算达成和检查点不会自动合并，可以先在
                agent 里说「把 V2 并进 V1」，由它整理好内容，再由你完成合并。
              </Tip>
            </>
          ),
        },
        {
          id: "develop",
          title: "开发",
          body: (
            <>
              <Text>
                当卡片被挑选进版本后，你就可以对它展开<Strong>技术讨论</Strong>
                了。这个阶段针对梳理时明确下来的功能细节，讨论具体怎么实现，比如使用什么框架、代码架构、函数命名、如何测试等。你可以在
                agent 的会话里调用 <InlineCode>cairn-plan</InlineCode> 这个
                skill，开始某张卡片的技术讨论。这个流程同样使用了 Matt Pocock 的{" "}
                <SiteLink href="https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me">
                  grill-me
                </SiteLink>{" "}
                来提问，讨论的内容也会写进讨论记录。
              </Text>
              <Text>
                讨论确定后，卡片的实现工作会拆成一个或多个 <Strong>Task</Strong>，每个 Task
                可以单独实现和验证。agent 会根据讨论的细节，为每个 Task 生成一份
                <Strong>交接单</Strong>（<InlineCode>handoff.md</InlineCode>
                ），写明改动范围、做法和验证方式，作为代码编写参考。
              </Text>
              <Screenshot image={zhImages.tasks} alt="卡片下的三个 Task" />
              <Text>
                在<Strong>实现</Strong>阶段，cairn 的代码编写遵循{" "}
                <InlineCode>cairn-implement</InlineCode> 这个
                skill。你可以在一个独立的会话里调用它，开始某个 Task 的实现；也可以在{" "}
                <InlineCode>cairn-plan</InlineCode> 的会话里，批量指定不同 Task
                的实现方式并派发。具体的派发方式取决于你使用的 harness，cairn 的 skill 会针对不同的
                harness 写明对应的做法。
              </Text>
              <Text>
                Task 在实现过程中会编写<Strong>实施文档</Strong>，记录实际的改动，完成后进行
                <Strong>验证</Strong>。cairn 的验证行为由 <InlineCode>cairn-verify</InlineCode> 这个
                skill 定义：由没有参与编写的一方按验证方式逐条检查，并留下<Strong>核对记录</Strong>
                。在 <InlineCode>cairn-plan</InlineCode> 的会话里派发的
                Task，实现完成后会自动进行验证；你也可以在一个独立的会话里调用这个 skill，开始某个
                Task 的验证。通过后 Task
                完成，没有通过则退回修改。开发中发现遗漏时，可以在同一张卡片下添加新的 Task。
              </Text>
              <Tip title="自己开发">
                你也可以不使用 agent，自己编写代码。在卡片下添加
                Task，随着开发在网页上更新它的进度即可，交接单和实施文档都可以不写。如果想让 agent
                来验证，则需要写好实施文档。
              </Tip>
            </>
          ),
        },
        {
          id: "validate",
          title: "确认卡片",
          body: (
            <>
              <Text>
                一张卡片下的 Task 全部完成后，就可以对这张卡片进行<Strong>确认</Strong>
                ：对照梳理时写下的验收标准，检查它是否符合预期。在卡片上点「进入确认」，或者在{" "}
                <InlineCode>cairn-plan</InlineCode> 的会话里让 agent 进入确认，它会使用{" "}
                <InlineCode>cairn-verify</InlineCode> 这个
                skill，先检查它能检查的部分，再把需要你亲自操作的列出来。符合预期后点「完成」，这张卡片就结束了；如果还有问题，可以退回到开发中继续修改，或者退回到技术讨论，重新考虑做法。
              </Text>
              <Screenshot image={zhImages.confirm} alt="确认中的卡片，等你操作剩下的条目" />
              <Tip title="推迟或废弃卡片">
                计划有变时，可以<Strong>推迟</Strong>或<Strong>废弃</Strong>
                一张卡片。推迟会把它移出当前版本，已有的 Task
                和代码都会保留；废弃则表示不再继续，之前的代码改动需要先撤销。
              </Tip>
            </>
          ),
        },
        {
          id: "release",
          title: "发布版本",
          body: (
            <>
              <Text>
                当你觉得一个版本实现得差不多时，就可以准备<Strong>发布</Strong>
                这个版本了。你可以对照版本的目标和「怎样算达成」进行判断，并逐项完成
                <Strong>检查点</Strong>，例如跑完测试、备份数据。你也可以使用{" "}
                <InlineCode>cairn-version-check</InlineCode> 这个 skill，将这些工作委派给 agent。
              </Text>
              <Screenshot image={zhImages.version} alt="版本页上的怎样算达成和检查点" />
              <Text>
                如果一切顺利，接下来填写版本说明，就可以发布版本了。cairn
                会收集这个版本里完成的卡片，生成一份<Strong>变更记录</Strong>（
                <InlineCode>release.md</InlineCode>），并自动计算版本号。
              </Text>
              <Tip title="部署和上架">部署、上架和 git 标签仍然按你项目原有的方式进行。</Tip>
            </>
          ),
        },
      ],
    },
    {
      id: "working-with-agents",
      title: "搭配 agent 使用",
      body: (
        <>
          <Text>
            cairn 通过一系列 skill 来明确 agent
            的行为：每个阶段要做什么、产出什么，以及哪些事情需要由你决定。不同的 harness
            有各自的会话方式和术语，例如怎样开启会话、怎样派出子 agent、怎样向你提问，因此 cairn
            为不同的平台准备了对应的 skill 描述。
          </Text>
          <Text>
            新建项目时选择 agent 所在的平台，cairn 就会把对应的 skill
            放进项目文件夹。之后在这个文件夹里启动 agent，直接说「梳理 C12」，或者按它的方式调用
            skill 即可，例如在 Claude Code 里输入 <InlineCode>/cairn-refine C12</InlineCode>。每个
            skill 的用途列在「参考」里。
          </Text>
        </>
      ),
      sections: [
        {
          id: "organize-sessions",
          title: "安排会话",
          body: (
            <>
              <Text>
                会话怎么划分比较自由。你可以为不同的阶段分别开启会话，也可以在一个主会话里依次调用不同的
                skill，从梳理一直进行到确认，实现和验证由它派出子 agent
                完成。需要分开的只有编写和验证：写代码的会话不验证自己的代码，由子 agent
                或另一个会话来进行。
              </Text>
              <Text>
                下图是分成两个会话的例子，一个用来梳理，另一个用来技术讨论，并安排后面的实现、验证和确认。
              </Text>
              <Diagram image={zhImages.sessions} alt="一张卡片的两个会话，以及派出的子 agent" />
            </>
          ),
        },
        {
          id: "continue-in-a-new-session",
          title: "在新会话里继续",
          body: (
            <Text>
              讨论记录、交接单和核对记录都保存在卡片里，不依赖某一次对话。会话变长时，可以新开一个，对同一张卡片调用同样的
              skill，agent 会读取卡片，从上次的进度继续。
            </Text>
          ),
        },
        {
          id: "several-cards-at-once",
          title: "同时开发几张卡片",
          body: (
            <Text>
              几张卡片都进入开发后，可以使用 <InlineCode>cairn-dispatch</InlineCode> 这个
              skill，把它们放在一起实施。它会先检查这些卡片的 Task
              之间有没有冲突，和你商定实施计划，再统一派发实现和验证，最后合并代码。
            </Text>
          ),
        },
        {
          id: "steps-you-decide",
          title: "由你决定的步骤",
          body: (
            <Text>
              默认情况下，新建版本、挑进版本、完成卡片、勾选检查点和发布都由你来操作，agent
              会在这些地方停下来等你。推迟、废弃和退回卡片前，它会先征得你的同意。你可以在「设置」的「agent
              权限」里调整。
            </Text>
          ),
        },
      ],
    },
    {
      id: "complete-example",
      title: "一个完整的例子",
      body: (
        <Text>
          下面用一个小项目把上面的流程走一遍：给一个纯 HTML 的个人博客加上深色模式。整个过程使用
          Claude Code 完成，截图和对话都来自实际运行，对话有删节，并译成了中文。
        </Text>
      ),
      sections: [
        {
          id: "create-and-refine",
          title: "新建和梳理",
          body: (
            <>
              <Text>
                在网页上新建一张 Story
                卡片，写下想要什么：夜里阅读太亮，希望跟随系统设置，也能手动切换。
              </Text>
              <Screenshot image={caseImages.newCard} alt="新建卡片，填写标题、类型和描述" />
              <Text>
                在 Claude Code 里输入 <InlineCode>/cairn-refine C1</InlineCode>，agent
                会先查看博客的页面和样式，再开始提问。第一轮有六个问题，涉及怎样切换、是否记住选择、深色的配色等，每个问题都附上推荐的做法，回答时只需要说明不同意的地方：
              </Text>
              <Dialogue>
                <ConversationTurn speaker="You">
                  <ConversationText>
                    <CellCode>/cairn-refine C1</CellCode>
                  </ConversationText>
                </ConversationTurn>
                <ConversationTurn speaker="Agent">
                  <ConversationSteps>
                    <ConversationStep tool="Skill">cairn-guide</ConversationStep>
                    <ConversationStep tool="Bash">cairn card show C1</ConversationStep>
                  </ConversationSteps>
                  <ConversationText>
                    收件箱和待办池里没有重复的卡片。C1
                    在待办池里，可以开始梳理，我把它推进到梳理中。
                  </ConversationText>
                  <ConversationSteps>
                    <ConversationStep tool="Bash">cairn card refine C1</ConversationStep>
                    <ConversationStep tool="Read">css/style.css</ConversationStep>
                    <ConversationStep tool="Read">index.html</ConversationStep>
                  </ConversationSteps>
                  <ConversationText>C1 已经在梳理中，下面是第一轮问题。……</ConversationText>
                  <ConversationText>
                    Q2 -
                    切换控件：「让读者手动切换」需要一个控件。做成两档（浅色、深色）……还是三档（自动、浅色、深色），让读者手动切换之后还能回到「跟随系统」？
                  </ConversationText>
                  <ConversationNote>➡️ 两档：能满足写下的需求……控件也更简单</ConversationNote>
                </ConversationTurn>
                <ConversationTurn speaker="You">
                  <ConversationText>
                    Q2：做成三档，自动、浅色、深色。我希望读者可以回到跟随系统。其他都按你推荐的来。
                  </ConversationText>
                </ConversationTurn>
                <ConversationTurn speaker="Agent">
                  <ConversationText>Q2 的回答带出了三个新问题。……</ConversationText>
                  <ConversationText>
                    Q7 -
                    三档怎么呈现：用一个按钮，每点一次换到下一档……还是把三个选项同时列出来……让读者直接选？
                  </ConversationText>
                  <ConversationNote>
                    ➡️ 页头里放一个按钮，依次切换（自动 → 浅色 → 深色 → 自动）……
                  </ConversationNote>
                </ConversationTurn>
                <ConversationTurn speaker="You">
                  <ConversationText>三个都同意，写验收标准吧。</ConversationText>
                </ConversationTurn>
                <ConversationTurn speaker="Agent">
                  <ConversationSteps>
                    <ConversationStep tool="Write">palette.md</ConversationStep>
                    <ConversationStep tool="Bash">cairn lint C1</ConversationStep>
                  </ConversationSteps>
                  <ConversationText>
                    都定下来了，格式检查也通过了。……要把它标为可以开工吗（
                    <CellCode>cairn card ready C1</CellCode>）？
                  </ConversationText>
                </ConversationTurn>
              </Dialogue>
              <Text>讨论的结果写成了八条验收标准，深色的配色单独存成一份文档。</Text>
              <Screenshot image={caseImages.refine} alt="梳理后的卡片，写好了八条验收标准" />
            </>
          ),
        },
        {
          id: "create-a-version",
          title: "新建版本",
          body: (
            <>
              <Text>
                将卡片标为可以开工，再挑进版本。项目里还没有版本，所以直接新建一个，类型选择
                Y，目标是让夜间阅读更舒适。
              </Text>
              <Screenshot image={caseImages.version} alt="新建版本，并把卡片挑进去" />
            </>
          ),
        },
        {
          id: "split-and-implement",
          title: "拆分和实现",
          body: (
            <>
              <Text>
                新开一个会话，输入 <InlineCode>/cairn-plan C1</InlineCode>
                。这一轮讨论怎么实现，比如主题怎样应用到样式上、脚本放在哪里、选择保存在什么地方。agent
                建议只拆一个 Task，这里改成了两个：
              </Text>
              <Dialogue>
                <ConversationTurn speaker="You">
                  <ConversationText>
                    <CellCode>/cairn-plan C1</CellCode>
                  </ConversationText>
                </ConversationTurn>
                <ConversationTurn speaker="Agent">
                  <ConversationSteps>
                    <ConversationStep tool="Skill">cairn-guide</ConversationStep>
                    <ConversationStep tool="Bash">cairn card show C1</ConversationStep>
                    <ConversationStep tool="Read">discussion.md</ConversationStep>
                  </ConversationSteps>
                  <ConversationText>……下面把实现细节定下来。……</ConversationText>
                  <ConversationText>Q7 - 怎么拆 Task：只拆一个，不拆成几个……</ConversationText>
                  <ConversationNote>➡️ 好，只拆一个 Task。</ConversationNote>
                </ConversationTurn>
                <ConversationTurn speaker="You">
                  <ConversationText>
                    Q7：拆成两个。先做深色的配色和跟随系统，再做页头里的切换按钮，这样我可以单独检查配色。其他都按你推荐的来。写好
                    Task 和交接单，把卡片推进到开发中。
                  </ConversationText>
                </ConversationTurn>
                <ConversationTurn speaker="Agent">
                  <ConversationSteps>
                    <ConversationStep tool="Bash">
                      cairn task add C1 "Dark palette and system-driven theme" …
                    </ConversationStep>
                    <ConversationStep tool="Bash">
                      cairn task add C1 "Theme toggle button in the header" -b T1 …
                    </ConversationStep>
                    <ConversationStep tool="Bash">cairn card dev C1</ConversationStep>
                  </ConversationSteps>
                  <ConversationText>
                    T1 和 T2 怎么实现？我建议都派给子 agent……先做 T1，完成之后再做
                    T2。每个做完之后，由另一个子 agent 验证……
                  </ConversationText>
                </ConversationTurn>
                <ConversationTurn speaker="You">
                  <ConversationText>可以，就这样。……</ConversationText>
                </ConversationTurn>
                <ConversationTurn speaker="Agent">
                  <ConversationSteps>
                    <ConversationStep tool="Agent">
                      Implement T1 dark-mode theme task
                    </ConversationStep>
                    <ConversationStep tool="Agent">Verify T1 dark-mode theme task</ConversationStep>
                    <ConversationStep tool="Agent">
                      Implement T2 theme toggle button task
                    </ConversationStep>
                  </ConversationSteps>
                  <ConversationText>
                    T1 通过了独立验证，已经完成……T2 正在后台实现。
                  </ConversationText>
                </ConversationTurn>
              </Dialogue>
              <Text>
                每个 Task 由一个子 agent 编写，再由另一个子 agent 在浏览器里逐条验证，两个 Task
                一共用了十分钟左右。
              </Text>
              <Screenshot image={caseImages.tasks} alt="T1 正在验证，T2 等待开始" />
            </>
          ),
        },
        {
          id: "move-back-and-fix",
          title: "退回修改",
          body: (
            <>
              <Text>
                两个 Task 完成后，在同一个会话里让 agent
                开始确认。它对照八条验收标准检查了一遍，全部通过。不过打开页面会看到，切换按钮还是浏览器默认的样式，在深色背景上很刺眼，也紧挨着旁边的链接。验收标准里没有写到按钮的样式，所以
                agent 没有指出来。
              </Text>
              <Screenshot image={caseImages.button} alt="切换按钮是默认样式，紧挨着 About" />
              <Text>把这个问题告诉 agent：</Text>
              <Dialogue>
                <ConversationTurn speaker="You">
                  <ConversationText>
                    我自己看了一遍页面。切换按钮还是默认的白色按钮，在深色模式下太亮，也紧挨着 About
                    链接。把 C1
                    退回到开发中修一下：让它和页头里的其他链接样子一致，间距也一样。还是照之前的方式派出去。
                  </ConversationText>
                </ConversationTurn>
                <ConversationTurn speaker="Agent">
                  <ConversationSteps>
                    <ConversationStep tool="Bash">
                      cairn card back C1 -m "Validating found the header toggle button …" …
                    </ConversationStep>
                    <ConversationStep tool="Bash">
                      cairn task add C1 "Style the theme toggle button to match header nav links" …
                    </ConversationStep>
                    <ConversationStep tool="Agent">
                      Implement T3 theme-toggle button styling fix
                    </ConversationStep>
                  </ConversationSteps>
                  <ConversationText>
                    C1 已经退回到开发中。我加了 T3……并派给了子 agent，和 T1、T2 的方式一样。
                  </ConversationText>
                </ConversationTurn>
              </Dialogue>
              <Text>第三个 Task 修改并验证之后，agent 又核对了一轮。</Text>
              <Screenshot
                image={caseImages.tasksDone}
                alt="三个 Task 都已完成，卡片有两轮核对记录"
              />
              <Text>再看一遍页面，没有问题，就可以在网页上完成这张卡片了。</Text>
              <Screenshot image={caseImages.result} alt="完成后的页面，浅色和深色" />
            </>
          ),
        },
        {
          id: "release-0-1-0",
          title: "发布 0.1.0",
          body: (
            <>
              <Text>
                最后输入 <InlineCode>/cairn-version-check V1</InlineCode>，agent
                对照版本的目标和「怎样算达成」核对，结果通过，并留下一个需要人来完成的检查点：
              </Text>
              <Dialogue>
                <ConversationTurn speaker="You">
                  <ConversationText>
                    <CellCode>/cairn-version-check V1</CellCode>
                  </ConversationText>
                </ConversationTurn>
                <ConversationTurn speaker="Agent">
                  <ConversationSteps>
                    <ConversationStep tool="Skill">cairn-guide</ConversationStep>
                    <ConversationStep tool="Bash">cairn version show V1</ConversationStep>
                    <ConversationStep tool="Bash">cairn version verify V1</ConversationStep>
                  </ConversationSteps>
                  <ConversationText>
                    ……检查点：还有一项没勾，「Look through every page on a
                    phone」。这一项要用真机看，得由你来做，我没法代替。……
                  </ConversationText>
                </ConversationTurn>
              </Dialogue>
              <Text>
                勾选检查点后，在网页上点「Release」。这是第一次发布，cairn
                会先询问起始版本号，这里使用默认的 0.1.0，再填写版本说明，版本就发布了。
              </Text>
              <Screenshot image={caseImages.released} alt="发布后的版本，包含版本说明和变更记录" />
              <Text>
                生成的 <InlineCode>release.md</InlineCode> 列出了这个版本完成的内容：
              </Text>
              <FileContent name="release.md">{`# 0.1.0

Comfortable reading at night

## Story

- C1 Add dark mode
  - T1 Dark palette and system-driven theme
  - T2 Theme toggle button in the header
  - T3 Style the theme toggle button to match header nav links`}</FileContent>
            </>
          ),
        },
      ],
    },
    {
      id: "reference",
      title: "参考",
      body: null,
      sections: [
        {
          id: "card-types",
          title: "卡片类型",
          body: (
            <GuideTable columns={["类型", "用于"]}>
              <GuideRow>
                <GuideCell>Story</GuideCell>
                <GuideCell>新功能，或对现有功能的改动</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>Bug</GuideCell>
                <GuideCell>修复与设计不符的行为</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>技术债</GuideCell>
                <GuideCell>不影响使用的代码改进</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>Spike</GuideCell>
                <GuideCell>研究一个问题，得出结论</GuideCell>
              </GuideRow>
            </GuideTable>
          ),
        },
        {
          id: "card-states",
          title: "卡片状态",
          body: (
            <GuideTable columns={["状态", "下一步"]}>
              <GuideRow>
                <GuideCell>收件箱</GuideCell>
                <GuideCell>接收或删除</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>待办池</GuideCell>
                <GuideCell>开始梳理；Spike 开始探索</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>梳理中</GuideCell>
                <GuideCell>确定验收标准，标为可以开工</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>可以开工</GuideCell>
                <GuideCell>挑进版本</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>探索中</GuideCell>
                <GuideCell>得出结论，完成</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>技术讨论</GuideCell>
                <GuideCell>拆分 Task，写好交接单，进入开发</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>开发中</GuideCell>
                <GuideCell>完成所有 Task，进入确认</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>确认中</GuideCell>
                <GuideCell>对照验收标准核对，完成或退回</GuideCell>
              </GuideRow>
            </GuideTable>
          ),
        },
        {
          id: "versions",
          title: "版本",
          body: (
            <>
              <GuideTable columns={["内容", "说明", "示例"]}>
                <GuideRow>
                  <GuideCell>目标</GuideCell>
                  <GuideCell>这个版本要实现什么</GuideCell>
                  <GuideCell>新用户能自己完成注册</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>怎样算达成</GuideCell>
                  <GuideCell>发布前逐条核对的标准</GuideCell>
                  <GuideCell>从首页到注册成功，不需要看帮助</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>检查点</GuideCell>
                  <GuideCell>发布前要完成的事项</GuideCell>
                  <GuideCell>备份线上数据</GuideCell>
                </GuideRow>
              </GuideTable>
              <Text>
                版本号在发布时生成，例如
                0.2.0，按版本类型递增。构建号来自你自己的打包流程，需要时可以记录在版本里。
              </Text>
            </>
          ),
        },
        {
          id: "skills",
          title: "Skill",
          body: (
            <>
              <GuideTable columns={["Skill", "用于", "产出"]}>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-refine</CellCode>
                  </GuideCell>
                  <GuideCell>梳理一张卡片</GuideCell>
                  <GuideCell>验收标准</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-spike</CellCode>
                  </GuideCell>
                  <GuideCell>探索一个 Spike</GuideCell>
                  <GuideCell>结论，以及后续的卡片</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-plan</CellCode>
                  </GuideCell>
                  <GuideCell>对一张卡片进行技术讨论，并安排实现</GuideCell>
                  <GuideCell>Task 和交接单</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-dispatch</CellCode>
                  </GuideCell>
                  <GuideCell>同时开发几张卡片</GuideCell>
                  <GuideCell>实施计划</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-implement</CellCode>
                  </GuideCell>
                  <GuideCell>实现一个 Task</GuideCell>
                  <GuideCell>代码和实施文档</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-verify</CellCode>
                  </GuideCell>
                  <GuideCell>验证一个 Task，或者确认一张卡片</GuideCell>
                  <GuideCell>核对记录</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-version-check</CellCode>
                  </GuideCell>
                  <GuideCell>发布前核对一个版本</GuideCell>
                  <GuideCell>核对记录</GuideCell>
                </GuideRow>
              </GuideTable>
              <Text>
                另有 <InlineCode>cairn-guide</InlineCode>，说明 cairn 的命令和规则，由 agent
                自动加载，不需要你调用。
              </Text>
            </>
          ),
        },
        {
          id: "terminal-commands",
          title: "终端命令",
          body: (
            <>
              <Text>
                网页上的大部分操作在终端里也能做。下面是常用的命令，尖括号里换成编号，例如
                C12、T3、V1。有些命令还需要用 <InlineCode>-m</InlineCode>{" "}
                写上结论或原因，用法可以在命令后面加 <InlineCode>--help</InlineCode> 查看。
              </Text>
              <Subheading>项目和设置</Subheading>
              <GuideTable columns={["命令", "作用", "谁能执行"]} widths={COMMAND_WIDTHS}>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn init</CellCode>
                  </GuideCell>
                  <GuideCell>在当前文件夹新建项目</GuideCell>
                  <GuideCell>仅你</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn web</CellCode>
                  </GuideCell>
                  <GuideCell>启动网页并打开浏览器</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn project show</CellCode>
                  </GuideCell>
                  <GuideCell>查看项目的描述和文档</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn project set</CellCode>
                  </GuideCell>
                  <GuideCell>修改项目的名称或描述</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn config</CellCode>
                  </GuideCell>
                  <GuideCell>设置 agent 权限、语言和平台</GuideCell>
                  <GuideCell>仅你</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn skill sync</CellCode>
                  </GuideCell>
                  <GuideCell>升级 cairn 之后，更新项目里的 skill</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn lint <编号>"}</CellCode>
                  </GuideCell>
                  <GuideCell>检查卡片、Task 或版本的数据文件</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
              </GuideTable>
              <Subheading>卡片</Subheading>
              <GuideTable columns={["命令", "作用", "谁能执行"]} widths={COMMAND_WIDTHS}>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn box ls</CellCode>
                  </GuideCell>
                  <GuideCell>列出收件箱里的卡片</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn box add "标题"</CellCode>
                  </GuideCell>
                  <GuideCell>添加一张卡片到收件箱</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn box triage</CellCode>
                  </GuideCell>
                  <GuideCell>逐张查看收件箱，接收进待办池</GuideCell>
                  <GuideCell>仅你</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn box accept <卡片>"}</CellCode>
                  </GuideCell>
                  <GuideCell>接收到待办池</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn pool ls</CellCode>
                  </GuideCell>
                  <GuideCell>列出待办池里的卡片和状态</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card show <卡片>"}</CellCode>
                  </GuideCell>
                  <GuideCell>查看一张卡片的全部内容</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card refine <卡片>"}</CellCode>
                  </GuideCell>
                  <GuideCell>开始梳理</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card ready <卡片>"}</CellCode>
                  </GuideCell>
                  <GuideCell>标为可以开工</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card pick <卡片>"}</CellCode>
                  </GuideCell>
                  <GuideCell>挑进版本，或者开始探索 Spike</GuideCell>
                  <GuideCell>仅你</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card dev <卡片>"}</CellCode>
                  </GuideCell>
                  <GuideCell>开始开发</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card validate <卡片>"}</CellCode>
                  </GuideCell>
                  <GuideCell>开始确认</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card done <卡片>"}</CellCode>
                  </GuideCell>
                  <GuideCell>完成卡片</GuideCell>
                  <GuideCell>仅你</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card back <卡片>"}</CellCode>
                  </GuideCell>
                  <GuideCell>退回前面的状态</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card delay <卡片>"}</CellCode>
                  </GuideCell>
                  <GuideCell>推迟，移出当前版本</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card drop <卡片>"}</CellCode>
                  </GuideCell>
                  <GuideCell>废弃</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card edit <卡片>"}</CellCode>
                  </GuideCell>
                  <GuideCell>编辑标题、描述、资料和验收标准</GuideCell>
                  <GuideCell>仅你</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn epic ls</CellCode>
                  </GuideCell>
                  <GuideCell>列出全部分组</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
              </GuideTable>
              <Subheading>Task</Subheading>
              <GuideTable columns={["命令", "作用", "谁能执行"]} widths={COMMAND_WIDTHS}>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn task ls</CellCode>
                  </GuideCell>
                  <GuideCell>按状态列出 Task</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task show <Task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>查看一个 Task 的全部内容</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{'cairn task add <卡片> "标题"'}</CellCode>
                  </GuideCell>
                  <GuideCell>给卡片添加一个 Task</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task start <Task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>开始实现</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task verify <Task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>开始验证</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task done <Task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>完成 Task</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task back <Task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>退回修改</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task drop <Task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>废弃</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task edit <Task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>编辑标题、描述、资料和验证方式</GuideCell>
                  <GuideCell>仅你</GuideCell>
                </GuideRow>
              </GuideTable>
              <Subheading>版本</Subheading>
              <GuideTable columns={["命令", "作用", "谁能执行"]} widths={COMMAND_WIDTHS}>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn version ls</CellCode>
                  </GuideCell>
                  <GuideCell>列出未发布的版本</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn version show <版本>"}</CellCode>
                  </GuideCell>
                  <GuideCell>查看一个版本的全部内容</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn version new</CellCode>
                  </GuideCell>
                  <GuideCell>新建版本</GuideCell>
                  <GuideCell>仅你</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn version edit <版本>"}</CellCode>
                  </GuideCell>
                  <GuideCell>编辑目标、怎样算达成和资料</GuideCell>
                  <GuideCell>仅你</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn version verify <版本>"}</CellCode>
                  </GuideCell>
                  <GuideCell>确认版本已达成目标</GuideCell>
                  <GuideCell>你和 agent</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn version check <版本>"}</CellCode>
                  </GuideCell>
                  <GuideCell>勾选检查点</GuideCell>
                  <GuideCell>仅你</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn version merge <版本>"}</CellCode>
                  </GuideCell>
                  <GuideCell>合并到另一个版本</GuideCell>
                  <GuideCell>仅你</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn version release <版本>"}</CellCode>
                  </GuideCell>
                  <GuideCell>发布版本</GuideCell>
                  <GuideCell>仅你</GuideCell>
                </GuideRow>
              </GuideTable>
              <Text>
                「仅你」表示默认不允许 agent 执行。除 <InlineCode>cairn init</InlineCode> 和{" "}
                <InlineCode>cairn config</InlineCode> 之外，都可以在「设置」的「agent
                权限」里调整。接收、推迟、废弃和退回卡片，以及废弃 Task 前，agent
                会先征得你的同意。全部命令和参数见 <InlineCode>cairn --help</InlineCode>
                ，每条命令后面也可以加 <InlineCode>--help</InlineCode>。
              </Text>
            </>
          ),
        },
        {
          id: "languages",
          title: "语言",
          body: (
            <Text>
              「输出语言」控制网页和终端显示的语言，对所有项目生效。「项目语言」控制 cairn
              写入项目的文件所用的语言，例如 skill 和交接单，每个项目单独设置。
            </Text>
          ),
        },
      ],
    },
  ],
};
