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
import { caseImages, enImages } from "./images.ts";

// 终端命令几张表的列宽, 上下对齐
const COMMAND_WIDTHS = [276, 314, 128];

/** 使用文档的英文正文 */
export const en: Guide = {
  title: "cairn",
  intro: (
    <>
      <Text>
        cairn is a project management tool for software development. It keeps plans, progress and
        documents in one place, and takes every idea through the same process until it is released.
        You can use it in the browser or from the terminal. When you work with Claude Code, Codex,
        DeepSeek Harness or Antigravity, the skills that come with cairn have your agent follow the
        same process.
      </Text>
      <Tip title="cairn is not a harness">
        Your agent still runs in the tool you already use, while cairn takes care of the process and
        the records. It works just as well without an agent.
      </Tip>
    </>
  ),
  chapters: [
    {
      id: "from-idea-to-release",
      title: "From idea to release",
      body: (
        <>
          <Text>
            In cairn, every piece of work is a <Strong>card</Strong>. A card is recorded, refined,
            picked into a version, discussed, implemented and verified, validated, and finally
            released with its version. The discussions, acceptance criteria and check records
            produced along the way are all kept with the card.
          </Text>
          <Diagram image={enImages.flow} alt="The process from recording a card to releasing it" />
        </>
      ),
      sections: [
        {
          id: "decide-what-to-build",
          title: "Decide what to build",
          body: (
            <>
              <Text>
                When you want to build a feature or have something to take care of, create a card in
                the browser. New cards go to the <Strong>inbox</Strong> first. For the ones you want
                to do, choose a type and click "Accept" to move them into the <Strong>pool</Strong>.
                The ones you don't need can simply be removed.
              </Text>
              <Text>
                Cards in the inbox are still waiting for your decision. Quick ideas and problems
                found by the agent all land here first, and you can choose the type later. Cards in
                the pool are the ones you have looked at and decided to do. You can find them on the
                "Cards" page and start refining them. A card removed from the inbox leaves no
                record. If you change your mind after accepting a card, you can drop it, and the
                reason is kept.
              </Text>
              <Tip title="Add cards from the terminal or a conversation">
                Run <InlineCode>cairn box add "title"</InlineCode> in the terminal, or ask your
                agent to add the card for you. Other problems the agent finds while working also go
                to the inbox, once you agree.
              </Tip>
              <Text>
                Before development starts, the idea needs to be made concrete. This step is called{" "}
                <Strong>refining</Strong>: what the result should look like, which situations to
                consider, and what counts as done. Use the <InlineCode>cairn-refine</InlineCode>{" "}
                skill in your agent. It looks at the current state of the project first, then asks
                you questions round by round until you both expect the same thing from the feature.
                This way of asking is based on{" "}
                <SiteLink href="https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me">
                  grill-me
                </SiteLink>{" "}
                by Matt Pocock.
              </Text>
              <Text>
                What you agree on is written down as <Strong>acceptance criteria</Strong>, and the
                finished work is checked against them one by one. The discussion itself is kept in
                the card's <Strong>discussion notes</Strong>, where you can look it up later or give
                it to another session as context. When everything is written down, click "Mark as
                ready", and the card can be scheduled for development.
              </Text>
              <Screenshot
                image={enImages.criteria}
                alt="A card in Refining with its acceptance criteria"
              />
              <Tip title="Refine a card yourself">
                Without an agent, click "Start refining" on the card and fill in the acceptance
                criteria yourself.
              </Tip>
            </>
          ),
        },
        {
          id: "explore",
          title: "Explore",
          body: (
            <>
              <Text>
                When you are not sure what to build yet, create a card of type{" "}
                <Strong>Spike</Strong> and start by <Strong>exploring</Strong>. You may have several
                approaches to compare, or not know whether something is technically possible. Or you
                may only have an idea, and want a more open conversation that still keeps its notes
                and results.
              </Text>
              <Text>
                A Spike doesn't need refining. Click "Start exploring" in the pool, then use the{" "}
                <InlineCode>cairn-spike</InlineCode> skill in your agent. You can have it look
                things up, compare approaches, or write a small piece of code to try something out.
                The conversation is summarized in the discussion notes, and results such as research
                and design documents are listed under "Materials" on the card.
              </Text>
              <Screenshot
                image={enImages.spike}
                alt="A Spike in Exploring with its discussion notes and results"
              />
              <Text>
                When you finish exploring, write down the conclusion and finish the card. Create new
                cards for anything that needs to be developed.
              </Text>
            </>
          ),
        },
        {
          id: "pick-a-version",
          title: "Pick a version",
          body: (
            <>
              <Text>
                Once a card is ready, it has to go into a version before development starts. This
                step is called <Strong>picking</Strong>. A <Strong>version</Strong> is a group of
                cards planned to be released together, all serving the same goal. Click "Pick into
                version" on the card, then choose an existing version or create one on the spot.
                Cards you don't plan to do for now can stay in Ready and be picked at any time.
              </Text>
              <Screenshot image={enImages.pick} alt="Choosing a version for a card" />
              <Text>
                Version numbers are based on{" "}
                <SiteLink href="https://github.com/romversioning/romver">RomVer</SiteLink> and take
                the form <InlineCode>X.Y.Z</InlineCode>. You choose a type when you create a
                version, and the number increases by that type on release:
              </Text>
              <GuideTable columns={["Type", "Used for", "Version number"]}>
                <GuideRow>
                  <GuideCell>X Major</GuideCell>
                  <GuideCell>The core shape of the product changes</GuideCell>
                  <GuideCell>0.2.1 → 1.0.0</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>Y Minor</GuideCell>
                  <GuideCell>New features, or changes to existing ones</GuideCell>
                  <GuideCell>0.2.1 → 0.3.0</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>Z Patch</GuideCell>
                  <GuideCell>Fixes, or improvements users don't notice</GuideCell>
                  <GuideCell>0.2.1 → 0.2.2</GuideCell>
                </GuideRow>
              </GuideTable>
              <Text>
                Patch versions take no Stories. The version number is generated on release. Until
                then, a version goes by an ID such as V1 or V2. You can set the starting version
                number with your first release.
              </Text>
              <Text>
                Every version can have a <Strong>goal</Strong> and <Strong>success criteria</Strong>
                . The goal says in one sentence what the version should achieve, and the success
                criteria list specific conditions that are checked one by one before release. You
                can fill them in on the version page, or say "define V1" in your agent and settle
                the goal together, along with what is in the version and what is not.
              </Text>
              <Text>
                When planning a version, you can set the goal first and then pick the cards that fit
                it, which works well for new features. You can also start from the cards and decide
                which version they go into, which suits fixes and small changes. Several versions
                can be in progress at the same time without waiting for each other, and whichever is
                finished first is released first. If an urgent bug comes up while you are developing
                a new feature, for example, you can create a patch version for it and release it
                separately.
              </Text>
              <Tip title="Release several versions together">
                Choose "Merge into another version" on the version page. The cards move to the
                target version, and the original version is gone. Goals, success criteria and
                checkpoints are not merged automatically. You can say "merge V2 into V1" in your
                agent first to have it bring the content together, and then complete the merge
                yourself.
              </Tip>
            </>
          ),
        },
        {
          id: "develop",
          title: "Develop",
          body: (
            <>
              <Text>
                Once a card has been picked into a version, you can start its{" "}
                <Strong>tech discussion</Strong>. This stage takes the details settled during
                refining and works out how to implement them: which framework to use, how to
                structure the code, how to name functions, how to test, and so on. Call the{" "}
                <InlineCode>cairn-plan</InlineCode> skill in an agent session to start the tech
                discussion of a card. It also asks its questions with{" "}
                <SiteLink href="https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me">
                  grill-me
                </SiteLink>{" "}
                by Matt Pocock, and the conversation goes into the discussion notes as well.
              </Text>
              <Text>
                After the discussion, the work on the card is split into one or more{" "}
                <Strong>tasks</Strong>, each of which can be implemented and verified on its own.
                Based on the details you discussed, the agent writes a <Strong>handoff</Strong> (
                <InlineCode>handoff.md</InlineCode>) for each task, with the scope of the change,
                the approach and the verification steps, as a reference for writing the code.
              </Text>
              <Screenshot image={enImages.tasks} alt="Three tasks on a card" />
              <Text>
                During <Strong>implementation</Strong>, code is written following the{" "}
                <InlineCode>cairn-implement</InlineCode> skill. You can call it in a separate
                session to implement one task, or stay in the <InlineCode>cairn-plan</InlineCode>{" "}
                session, decide how each task should be implemented, and dispatch several at once.
                How tasks are dispatched depends on your harness, and cairn's skills describe what
                to do in each of them.
              </Text>
              <Text>
                While a task is being implemented, the actual changes are written down in its{" "}
                <Strong>implementation notes</Strong>. When it is finished, it goes through{" "}
                <Strong>verification</Strong>, which is defined by the{" "}
                <InlineCode>cairn-verify</InlineCode> skill: someone who did not write the code goes
                through the verification steps one by one and leaves a <Strong>check record</Strong>
                . Tasks dispatched from a <InlineCode>cairn-plan</InlineCode> session are verified
                automatically once they are implemented. You can also call the skill in a separate
                session to verify a task. If the task passes, it is done. If not, it goes back for
                changes. When you find something missing during development, you can add new tasks
                to the same card.
              </Text>
              <Tip title="Develop it yourself">
                You can also write the code yourself, without an agent. Add tasks to the card and
                update their progress in the browser as you go. The handoff and implementation notes
                are optional. If you want an agent to verify the work, the implementation notes are
                required.
              </Tip>
            </>
          ),
        },
        {
          id: "validate",
          title: "Validate",
          body: (
            <>
              <Text>
                When all the tasks on a card are done, the card is ready for{" "}
                <Strong>validation</Strong>: checking it against the acceptance criteria written
                during refining, to see whether it does what you expected. Click "Start validating"
                on the card, or ask the agent to start validating in the{" "}
                <InlineCode>cairn-plan</InlineCode> session. It uses the{" "}
                <InlineCode>cairn-verify</InlineCode> skill to check what it can by itself, then
                lists what you need to try by hand. If everything is as expected, click "Finish" and
                the card is done. If there are still problems, you can move the card back to
                Developing to fix them, or back to Discussing to reconsider the approach.
              </Text>
              <Screenshot
                image={enImages.confirm}
                alt="A card in Validating, waiting for you to check the rest"
              />
              <Tip title="Delay or drop a card">
                When plans change, you can <Strong>delay</Strong> or <Strong>drop</Strong> a card.
                Delaying takes it out of the current version and keeps its tasks and code. Dropping
                means it won't be continued, and its code changes need to be withdrawn first.
              </Tip>
            </>
          ),
        },
        {
          id: "release",
          title: "Release",
          body: (
            <>
              <Text>
                When you feel a version is about complete, you can get ready to{" "}
                <Strong>release</Strong> it. Judge it against its goal and success criteria, and go
                through the <Strong>checkpoints</Strong>, such as running all the tests or backing
                up data. You can also hand this work to an agent with the{" "}
                <InlineCode>cairn-version-check</InlineCode> skill.
              </Text>
              <Screenshot
                image={enImages.version}
                alt="Success criteria and checkpoints on the version page"
              />
              <Text>
                If all goes well, write the release notes and release the version. cairn gathers the
                cards finished in this version into a <Strong>changelog</Strong> (
                <InlineCode>release.md</InlineCode>) and works out the version number.
              </Text>
              <Tip title="Deployment and publishing">
                Deployment, store submissions and git tags still work the way they already do in
                your project.
              </Tip>
            </>
          ),
        },
      ],
    },
    {
      id: "working-with-agents",
      title: "Working with agents",
      body: (
        <>
          <Text>
            cairn uses a set of skills to define how agents work: what to do and what to produce at
            each stage, and which decisions are left to you. Each harness has its own way of
            handling sessions and its own terms, such as how to start a session, how to dispatch a
            subagent, or how to ask you a question, so cairn provides skills written for each
            platform.
          </Text>
          <Text>
            When you create a project, choose the platform your agent runs on, and cairn puts the
            matching skills into the project folder. After that, start your agent in this folder and
            say "refine C12", or call the skill the way your agent does it, such as typing{" "}
            <InlineCode>/cairn-refine C12</InlineCode> in Claude Code. What each skill is for is
            listed under "Reference".
          </Text>
        </>
      ),
      sections: [
        {
          id: "organize-sessions",
          title: "Organize sessions",
          body: (
            <>
              <Text>
                How you divide the work into sessions is up to you. You can start a separate session
                for each stage, or call one skill after another in a main session, from refining all
                the way to validation, with subagents doing the implementation and verification. The
                only things that have to be kept apart are writing and verifying: the session that
                writes the code does not verify it, and a subagent or another session does that
                instead.
              </Text>
              <Text>
                The diagram below shows one card split across two sessions. One is for refining. The
                other is for the tech discussion, and also arranges the implementation, verification
                and validation that follow.
              </Text>
              <Diagram
                image={enImages.sessions}
                alt="Two sessions on one card, and the subagents they dispatch"
              />
            </>
          ),
        },
        {
          id: "continue-in-a-new-session",
          title: "Continue in a new session",
          body: (
            <Text>
              Discussion notes, handoffs and check records are all kept with the card and don't
              depend on any one conversation. When a session gets long, start a new one and call the
              same skill on the same card. The agent reads the card and continues from where it was.
            </Text>
          ),
        },
        {
          id: "several-cards-at-once",
          title: "Develop several cards at once",
          body: (
            <Text>
              When several cards are in Developing, you can use the{" "}
              <InlineCode>cairn-dispatch</InlineCode> skill to implement them together. It first
              checks whether their tasks conflict, settles a plan with you, then dispatches the
              implementation and verification, and merges the code at the end.
            </Text>
          ),
        },
        {
          id: "steps-you-decide",
          title: "Steps you decide",
          body: (
            <Text>
              By default, creating versions, picking cards into versions, finishing cards, ticking
              checkpoints and releasing are all done by you, and the agent stops and waits for you
              there. Before it delays, drops or moves back a card, it asks for your approval. You
              can change this under "Agent permissions" in "Settings".
            </Text>
          ),
        },
      ],
    },
    {
      id: "complete-example",
      title: "A complete example",
      body: (
        <Text>
          This section walks through the whole process with a small project: adding dark mode to a
          personal blog written in plain HTML. All of it was done with Claude Code. The screenshots
          and conversations come from the actual run, and the conversations are shortened.
        </Text>
      ),
      sections: [
        {
          id: "create-and-refine",
          title: "Create and refine a card",
          body: (
            <>
              <Text>
                Create a Story in the browser and write down what you want: reading at night is too
                bright, so the blog should follow the system setting and let readers switch by hand.
              </Text>
              <Screenshot
                image={caseImages.newCard}
                alt="Creating a card with a title, type and description"
              />
              <Text>
                Type <InlineCode>/cairn-refine C1</InlineCode> in Claude Code. The agent looks at
                the blog's pages and styles first, then starts asking. The first round has six
                questions, covering how to switch, whether to remember the choice, the dark colors
                and more. Each question comes with a recommendation, so you only need to answer
                where you disagree:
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
                    No duplicates in the pool or box. C1 is in Pool and ready to start refining, so
                    I'll move it into Refining state.
                  </ConversationText>
                  <ConversationSteps>
                    <ConversationStep tool="Bash">cairn card refine C1</ConversationStep>
                    <ConversationStep tool="Read">css/style.css</ConversationStep>
                    <ConversationStep tool="Read">index.html</ConversationStep>
                  </ConversationSteps>
                  <ConversationText>C1 is now in Refining. Here's round 1 …</ConversationText>
                  <ConversationText>
                    Q2 - Toggle control: "Let readers switch by hand" needs a UI control. Should it
                    be a two-state toggle (light/dark) … or a three-state control (auto/light/dark)
                    so a reader can go back to "follow system" after overriding it?
                  </ConversationText>
                  <ConversationNote>
                    ➡️ Two-state toggle: it covers the stated need … with a simpler control
                  </ConversationNote>
                </ConversationTurn>
                <ConversationTurn speaker="You">
                  <ConversationText>
                    Q2: make it three states, Auto, Light and Dark. I want readers to be able to go
                    back to following the system. Everything else as you recommend.
                  </ConversationText>
                </ConversationTurn>
                <ConversationTurn speaker="Agent">
                  <ConversationText>
                    Q2's answer opens three new, previously-blocked questions. …
                  </ConversationText>
                  <ConversationText>
                    Q7 - Three-state control's presentation: … should it be a single button that
                    cycles through the three states on each click … or a small control that shows
                    all three options at once … so a reader can jump straight to any state?
                  </ConversationText>
                  <ConversationNote>
                    ➡️ A single cycling icon button in the header (Auto → Light → Dark → Auto) …
                  </ConversationNote>
                </ConversationTurn>
                <ConversationTurn speaker="You">
                  <ConversationText>
                    Agree on all three. Write the acceptance criteria.
                  </ConversationText>
                </ConversationTurn>
                <ConversationTurn speaker="Agent">
                  <ConversationSteps>
                    <ConversationStep tool="Write">palette.md</ConversationStep>
                    <ConversationStep tool="Bash">cairn lint C1</ConversationStep>
                  </ConversationSteps>
                  <ConversationText>
                    All settled and lint is clean. … Shall I move it to Ready (
                    <CellCode>cairn card ready C1</CellCode>)?
                  </ConversationText>
                </ConversationTurn>
              </Dialogue>
              <Text>
                The result is written up as eight acceptance criteria, with the dark colors saved in
                a separate document.
              </Text>
              <Screenshot
                image={caseImages.refine}
                alt="The refined card with eight acceptance criteria"
              />
            </>
          ),
        },
        {
          id: "create-a-version",
          title: "Create a version",
          body: (
            <>
              <Text>
                Mark the card as ready, then pick it into a version. The project has no versions
                yet, so create one here, with type Y and the goal of making the blog comfortable to
                read at night.
              </Text>
              <Screenshot
                image={caseImages.version}
                alt="Creating a version and picking the card into it"
              />
            </>
          ),
        },
        {
          id: "split-and-implement",
          title: "Split and implement",
          body: (
            <>
              <Text>
                Start a new session and type <InlineCode>/cairn-plan C1</InlineCode>. This round is
                about how to implement it, such as how the theme is applied to the styles, where the
                script goes, and where the choice is stored. The agent suggests a single task, which
                is changed to two here:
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
                  <ConversationText>
                    … Now I'll pin down the implementation details. …
                  </ConversationText>
                  <ConversationText>Q7 - Task split: One task, not several …</ConversationText>
                  <ConversationNote>➡️ Yes, a single task.</ConversationNote>
                </ConversationTurn>
                <ConversationTurn speaker="You">
                  <ConversationText>
                    Q7: split it in two. First the dark colors and following the system, then the
                    switch in the header, so I can check the colors on their own. Everything else as
                    you recommend. Write the tasks and handoffs, and move the card to developing.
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
                    How should T1 and T2 be implemented? My recommendation: dispatch both to
                    sub-agents … T1 first, then T2 once T1 is done. Each gets checked afterward by a
                    different sub-agent …
                  </ConversationText>
                </ConversationTurn>
                <ConversationTurn speaker="You">
                  <ConversationText>Yes, go with that. …</ConversationText>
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
                    T1 passed independent verification and is Done … T2's implementation is now
                    running in the background.
                  </ConversationText>
                </ConversationTurn>
              </Dialogue>
              <Text>
                Each task is written by one subagent and then verified step by step in the browser
                by another. The two tasks take about ten minutes in total.
              </Text>
              <Screenshot image={caseImages.tasks} alt="T1 being verified, T2 waiting to start" />
            </>
          ),
        },
        {
          id: "move-back-and-fix",
          title: "Move back and fix",
          body: (
            <>
              <Text>
                When both tasks are done, ask the agent in the same session to start validating. It
                checks the card against the eight acceptance criteria, and they all pass. But when
                you open the page, the switch still has the browser's default style: it is glaring
                on the dark background and sits right against the link next to it. The acceptance
                criteria say nothing about how the button should look, so the agent did not point it
                out.
              </Text>
              <Screenshot
                image={caseImages.button}
                alt="The switch in its default style, right next to About"
              />
              <Text>Tell the agent about it:</Text>
              <Dialogue>
                <ConversationTurn speaker="You">
                  <ConversationText>
                    I looked at the pages myself. The switch is still a default white button, too
                    bright in dark mode, and it touches the About link. Move C1 back to developing
                    and fix it: make it look like the other header links, with the same spacing.
                    Dispatch it the same way as before.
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
                    C1 is back in Developing. I added T3 … and dispatched it to a sub-agent in
                    place, same as T1/T2.
                  </ConversationText>
                </ConversationTurn>
              </Dialogue>
              <Text>
                Once the third task is fixed and verified, the agent checks the card for another
                round.
              </Text>
              <Screenshot
                image={caseImages.tasksDone}
                alt="All three tasks done, with two rounds of check records on the card"
              />
              <Text>
                Look at the page again. Everything is fine now, so you can finish the card in the
                browser.
              </Text>
              <Screenshot image={caseImages.result} alt="The finished page in light and dark" />
            </>
          ),
        },
        {
          id: "release-0-1-0",
          title: "Release 0.1.0",
          body: (
            <>
              <Text>
                Finally, type <InlineCode>/cairn-version-check V1</InlineCode>. The agent checks the
                version against its goal and success criteria. It passes, with one checkpoint left
                for a person:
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
                    … Checkpoint: One unticked item, "Look through every page on a phone" — that
                    needs a real device, so it's yours to do, not something I can check for you. …
                  </ConversationText>
                </ConversationTurn>
              </Dialogue>
              <Text>
                After ticking the checkpoint, click "Release" in the browser. This is the first
                release, so cairn asks for the starting version number. Keep the default, 0.1.0,
                write the release notes, and the version is released.
              </Text>
              <Screenshot
                image={caseImages.released}
                alt="The released version with its release notes and changelog"
              />
              <Text>
                The generated <InlineCode>release.md</InlineCode> lists what was finished in this
                version:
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
      title: "Reference",
      body: null,
      sections: [
        {
          id: "card-types",
          title: "Card types",
          body: (
            <GuideTable columns={["Type", "Used for"]}>
              <GuideRow>
                <GuideCell>Story</GuideCell>
                <GuideCell>New features, or changes to existing ones</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>Bug</GuideCell>
                <GuideCell>Fixing behavior that doesn't match the design</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>Tech Debt</GuideCell>
                <GuideCell>Code improvements that don't affect how the product is used</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>Spike</GuideCell>
                <GuideCell>Looking into a question and reaching a conclusion</GuideCell>
              </GuideRow>
            </GuideTable>
          ),
        },
        {
          id: "card-states",
          title: "Card states",
          body: (
            <GuideTable columns={["State", "Next step"]}>
              <GuideRow>
                <GuideCell>Inbox</GuideCell>
                <GuideCell>Accept or remove</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>In Pool</GuideCell>
                <GuideCell>Start refining, or start exploring for a Spike</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>Refining</GuideCell>
                <GuideCell>Settle the acceptance criteria and mark as ready</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>Ready</GuideCell>
                <GuideCell>Pick into a version</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>Exploring</GuideCell>
                <GuideCell>Reach a conclusion and finish</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>Discussing</GuideCell>
                <GuideCell>Split into tasks, write the handoffs and start developing</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>Developing</GuideCell>
                <GuideCell>Finish all tasks and start validating</GuideCell>
              </GuideRow>
              <GuideRow>
                <GuideCell>Validating</GuideCell>
                <GuideCell>
                  Check against the acceptance criteria, then finish or move back
                </GuideCell>
              </GuideRow>
            </GuideTable>
          ),
        },
        {
          id: "versions",
          title: "Versions",
          body: (
            <>
              <GuideTable columns={["Item", "Description", "Example"]}>
                <GuideRow>
                  <GuideCell>Goal</GuideCell>
                  <GuideCell>What this version should achieve</GuideCell>
                  <GuideCell>New users can sign up on their own</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>Success criteria</GuideCell>
                  <GuideCell>Conditions checked one by one before release</GuideCell>
                  <GuideCell>
                    From the home page to a finished sign-up without reading help
                  </GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>Checkpoints</GuideCell>
                  <GuideCell>Things to complete before release</GuideCell>
                  <GuideCell>Back up production data</GuideCell>
                </GuideRow>
              </GuideTable>
              <Text>
                The version number is generated on release, such as 0.2.0, and increases by version
                type. The build number comes from your own build process and can be recorded on the
                version when you need it.
              </Text>
            </>
          ),
        },
        {
          id: "skills",
          title: "Skills",
          body: (
            <>
              <GuideTable columns={["Skill", "Used for", "Output"]}>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-refine</CellCode>
                  </GuideCell>
                  <GuideCell>Refining a card</GuideCell>
                  <GuideCell>Acceptance criteria</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-spike</CellCode>
                  </GuideCell>
                  <GuideCell>Exploring a Spike</GuideCell>
                  <GuideCell>A conclusion and follow-up cards</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-plan</CellCode>
                  </GuideCell>
                  <GuideCell>
                    Holding the tech discussion of a card and arranging its implementation
                  </GuideCell>
                  <GuideCell>Tasks and handoffs</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-dispatch</CellCode>
                  </GuideCell>
                  <GuideCell>Developing several cards at once</GuideCell>
                  <GuideCell>An implementation plan</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-implement</CellCode>
                  </GuideCell>
                  <GuideCell>Implementing a task</GuideCell>
                  <GuideCell>Code and implementation notes</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-verify</CellCode>
                  </GuideCell>
                  <GuideCell>Verifying a task or validating a card</GuideCell>
                  <GuideCell>A check record</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn-version-check</CellCode>
                  </GuideCell>
                  <GuideCell>Checking a version before release</GuideCell>
                  <GuideCell>A check record</GuideCell>
                </GuideRow>
              </GuideTable>
              <Text>
                There is also <InlineCode>cairn-guide</InlineCode>, which explains cairn's commands
                and rules. Agents load it automatically, so you don't need to call it.
              </Text>
            </>
          ),
        },
        {
          id: "terminal-commands",
          title: "Terminal commands",
          body: (
            <>
              <Text>
                Most of what you do in the browser also works from the terminal. These are the
                common commands. Replace the angle brackets with an ID such as C12, T3 or V1. Some
                commands also need a conclusion or a reason, given with <InlineCode>-m</InlineCode>.
                Add <InlineCode>--help</InlineCode> to a command to see how to use it.
              </Text>
              <Subheading>Project and settings</Subheading>
              <GuideTable
                columns={["Command", "What it does", "Who can run it"]}
                widths={COMMAND_WIDTHS}
              >
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn init</CellCode>
                  </GuideCell>
                  <GuideCell>Create a project in the current folder</GuideCell>
                  <GuideCell>Only you</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn web</CellCode>
                  </GuideCell>
                  <GuideCell>Start the web pages and open the browser</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn project show</CellCode>
                  </GuideCell>
                  <GuideCell>Show the project's description and documents</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn project set</CellCode>
                  </GuideCell>
                  <GuideCell>Change the project's name or description</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn config</CellCode>
                  </GuideCell>
                  <GuideCell>Set agent permissions, languages and platform</GuideCell>
                  <GuideCell>Only you</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn skill sync</CellCode>
                  </GuideCell>
                  <GuideCell>Update the skills in a project after upgrading cairn</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn lint <id>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Check the data files of cards, tasks or versions</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
              </GuideTable>
              <Subheading>Cards</Subheading>
              <GuideTable
                columns={["Command", "What it does", "Who can run it"]}
                widths={COMMAND_WIDTHS}
              >
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn box ls</CellCode>
                  </GuideCell>
                  <GuideCell>List cards in the inbox</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn box add "title"</CellCode>
                  </GuideCell>
                  <GuideCell>Add a card to the inbox</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn box triage</CellCode>
                  </GuideCell>
                  <GuideCell>Go through the inbox and accept cards into the pool</GuideCell>
                  <GuideCell>Only you</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn box accept <card>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Accept a card into the pool</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn pool ls</CellCode>
                  </GuideCell>
                  <GuideCell>List cards in the pool and their states</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card show <card>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Show everything on a card</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card refine <card>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Start refining</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card ready <card>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Mark as ready</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card pick <card>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Pick into a version, or start exploring a Spike</GuideCell>
                  <GuideCell>Only you</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card dev <card>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Start developing</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card validate <card>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Start validating</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card done <card>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Finish a card</GuideCell>
                  <GuideCell>Only you</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card back <card>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Move back to an earlier state</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card delay <card>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Delay, and take it out of its version</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card drop <card>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Drop a card</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn card edit <card>"}</CellCode>
                  </GuideCell>
                  <GuideCell>
                    Edit the title, description, materials and acceptance criteria
                  </GuideCell>
                  <GuideCell>Only you</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn epic ls</CellCode>
                  </GuideCell>
                  <GuideCell>List all epics</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
              </GuideTable>
              <Subheading>Tasks</Subheading>
              <GuideTable
                columns={["Command", "What it does", "Who can run it"]}
                widths={COMMAND_WIDTHS}
              >
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn task ls</CellCode>
                  </GuideCell>
                  <GuideCell>List tasks by state</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task show <task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Show everything on a task</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{'cairn task add <card> "title"'}</CellCode>
                  </GuideCell>
                  <GuideCell>Add a task to a card</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task start <task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Start implementing</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task verify <task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Start verifying</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task done <task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Finish a task</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task back <task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Move back for changes</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task drop <task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Drop a task</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn task edit <task>"}</CellCode>
                  </GuideCell>
                  <GuideCell>
                    Edit the title, description, materials and verification steps
                  </GuideCell>
                  <GuideCell>Only you</GuideCell>
                </GuideRow>
              </GuideTable>
              <Subheading>Versions</Subheading>
              <GuideTable
                columns={["Command", "What it does", "Who can run it"]}
                widths={COMMAND_WIDTHS}
              >
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn version ls</CellCode>
                  </GuideCell>
                  <GuideCell>List unreleased versions</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn version show <version>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Show everything on a version</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>cairn version new</CellCode>
                  </GuideCell>
                  <GuideCell>Create a version</GuideCell>
                  <GuideCell>Only you</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn version edit <version>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Edit the goal, success criteria and materials</GuideCell>
                  <GuideCell>Only you</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn version verify <version>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Confirm that a version has met its goal</GuideCell>
                  <GuideCell>You and agents</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn version check <version>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Tick checkpoints</GuideCell>
                  <GuideCell>Only you</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn version merge <version>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Merge into another version</GuideCell>
                  <GuideCell>Only you</GuideCell>
                </GuideRow>
                <GuideRow>
                  <GuideCell>
                    <CellCode>{"cairn version release <version>"}</CellCode>
                  </GuideCell>
                  <GuideCell>Release a version</GuideCell>
                  <GuideCell>Only you</GuideCell>
                </GuideRow>
              </GuideTable>
              <Text>
                "Only you" means agents are not allowed to run the command by default. Except for{" "}
                <InlineCode>cairn init</InlineCode> and <InlineCode>cairn config</InlineCode>, you
                can change this under "Agent permissions" in "Settings". Before accepting, delaying,
                dropping or moving back a card, or dropping a task, the agent asks for your
                approval. For all commands and options, run <InlineCode>cairn --help</InlineCode>,
                or add <InlineCode>--help</InlineCode> to any command.
              </Text>
            </>
          ),
        },
        {
          id: "languages",
          title: "Languages",
          body: (
            <Text>
              "Output language" sets the language of the web pages and the terminal, and applies to
              all projects. "Project language" sets the language of the files cairn writes into a
              project, such as skills and handoffs, and is set for each project separately.
            </Text>
          ),
        },
      ],
    },
  ],
};
