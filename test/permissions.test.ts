import { describe, expect, it } from "vitest";
import {
  COMMAND_GROUPS,
  CONFIGURABLE_COMMANDS,
  currentLevels,
  DEFAULTS,
  LEVELS,
  levelsOf,
  mergeOverrides,
} from "../src/domain/permissions.ts";

describe("COMMAND_GROUPS", () => {
  it("lists the configurable commands by group in the story page's order", () => {
    expect(COMMAND_GROUPS).toEqual([
      { name: "project", commands: ["project set", "project material", "project edit"] },
      { name: "box & pool", commands: ["box add", "box accept", "box triage", "pool add"] },
      {
        name: "card",
        commands: [
          "card refine",
          "card ready",
          "card pick",
          "card dev",
          "card validate",
          "card assign",
          "card done",
          "card back",
          "card delay",
          "card drop",
          "card rm",
          "card block",
          "card unblock",
          "card link",
          "card unlink",
          "card set",
          "card material",
          "card acceptance",
          "card edit",
        ],
      },
      {
        name: "epic",
        commands: ["epic add", "epic set", "epic attach", "epic detach", "epic rm"],
      },
      {
        name: "task",
        commands: [
          "task add",
          "task start",
          "task assign",
          "task verify",
          "task done",
          "task back",
          "task drop",
          "task rm",
          "task block",
          "task unblock",
          "task link",
          "task unlink",
          "task set",
          "task material",
          "task verification",
          "task impl",
          "task check",
          "task edit",
        ],
      },
      {
        name: "version",
        commands: [
          "version new",
          "version rm",
          "version merge",
          "version release",
          "version verify",
          "version unverify",
          "version reviewer",
          "version set",
          "version material",
          "version criteria",
          "version edit",
          "version check",
          "version gate",
        ],
      },
    ]);
  });

  it("flattens to CONFIGURABLE_COMMANDS in the same order", () => {
    expect(CONFIGURABLE_COMMANDS).toEqual(COMMAND_GROUPS.flatMap((group) => group.commands));
  });
});

describe("DEFAULTS", () => {
  it("denies 13 commands, asks for 8 and allows the rest", () => {
    expect(DEFAULTS).toEqual({
      "project set": "allow",
      "project material": "allow",
      "project edit": "deny",
      "box add": "allow",
      "box accept": "ask",
      "box triage": "deny",
      "pool add": "deny",
      "card refine": "allow",
      "card ready": "allow",
      "card pick": "deny",
      "card dev": "allow",
      "card validate": "allow",
      "card assign": "allow",
      "card done": "deny",
      "card back": "ask",
      "card delay": "ask",
      "card drop": "ask",
      "card rm": "ask",
      "card block": "allow",
      "card unblock": "allow",
      "card link": "allow",
      "card unlink": "allow",
      "card set": "allow",
      "card material": "allow",
      "card acceptance": "allow",
      "card edit": "deny",
      "epic add": "allow",
      "epic set": "allow",
      "epic attach": "allow",
      "epic detach": "allow",
      "epic rm": "ask",
      "task add": "allow",
      "task start": "allow",
      "task assign": "allow",
      "task verify": "allow",
      "task done": "allow",
      "task back": "allow",
      "task drop": "ask",
      "task rm": "ask",
      "task block": "allow",
      "task unblock": "allow",
      "task link": "allow",
      "task unlink": "allow",
      "task set": "allow",
      "task material": "allow",
      "task verification": "allow",
      "task impl": "allow",
      "task check": "allow",
      "task edit": "deny",
      "version new": "deny",
      "version rm": "deny",
      "version merge": "deny",
      "version release": "deny",
      "version verify": "allow",
      "version unverify": "allow",
      "version reviewer": "allow",
      "version set": "allow",
      "version material": "allow",
      "version criteria": "allow",
      "version check": "deny",
      "version gate": "allow",
      "version edit": "deny",
    });
  });

  it("keys the commands in group order", () => {
    expect(Object.keys(DEFAULTS)).toEqual(CONFIGURABLE_COMMANDS);
  });

  it("gives every command a default it can have", () => {
    expect(
      CONFIGURABLE_COMMANDS.filter((command) => !levelsOf(command).includes(DEFAULTS[command])),
    ).toEqual([]);
  });
});

describe("levelsOf", () => {
  it("gives a command you always bring up in chat only ask / deny, and the others all three", () => {
    expect(levelsOf("card pick")).toEqual(["ask", "deny"]);
    expect(levelsOf("card refine")).toEqual(["allow", "ask", "deny"]);
  });

  it("has only ask / deny for exactly the 20 commands of the story page's table", () => {
    const two = CONFIGURABLE_COMMANDS.filter((command) => levelsOf(command).length < LEVELS.length);
    expect(two).toEqual([
      "project edit",
      "box triage",
      "pool add",
      "card pick",
      "card done",
      "card back",
      "card delay",
      "card drop",
      "card rm",
      "card edit",
      "epic rm",
      "task drop",
      "task rm",
      "task edit",
      "version new",
      "version rm",
      "version merge",
      "version release",
      "version edit",
      "version check",
    ]);
    for (const command of CONFIGURABLE_COMMANDS) {
      expect(levelsOf(command)).toEqual(
        two.includes(command) ? ["ask", "deny"] : ["allow", "ask", "deny"],
      );
    }
  });
});

describe("currentLevels", () => {
  it("is DEFAULTS when nothing is overridden", () => {
    expect(currentLevels()).toEqual(DEFAULTS);
    expect(currentLevels({})).toEqual(DEFAULTS);
  });

  it("lays the overrides over DEFAULTS", () => {
    expect(currentLevels({ "card pick": "ask", "task add": "ask" })).toEqual({
      ...DEFAULTS,
      "card pick": "ask",
      "task add": "ask",
    });
  });
});

describe("mergeOverrides", () => {
  it("adds the changes to what the file already has", () => {
    expect(mergeOverrides({ "card pick": "ask" }, { "task add": "deny" })).toEqual({
      "card pick": "ask",
      "task add": "deny",
    });
  });

  it("lets a change replace the file's level", () => {
    expect(mergeOverrides({ "task add": "ask" }, { "task add": "deny" })).toEqual({
      "task add": "deny",
    });
  });

  it("drops entries equal to the default", () => {
    expect(
      mergeOverrides({ "card pick": "ask", "epic rm": "deny" }, { "card pick": "deny" }),
    ).toEqual({ "epic rm": "deny" });
    expect(mergeOverrides({}, { "task add": "allow", "box accept": "ask" })).toEqual({});
  });
});
