import fs from "node:fs";
import path from "node:path";

const fixturePath = path.join(process.cwd(), "tests", "cya-fixtures.json");
const fixtures = JSON.parse(fs.readFileSync(fixturePath, "utf8"));

const expectedFixtureCount = 12;
const requiredScorecardIds = new Set([
  "hourly_rate",
  "minimum_hours",
  "valuation_coverage",
  "deposit_payment",
  "estimate_vs_guarantee",
  "guarantee_detected",
  "next_action",
]);

const failures = [];

if (fixtures.length !== expectedFixtureCount) {
  failures.push(`Expected ${expectedFixtureCount} fixtures, found ${fixtures.length}`);
}

for (const fixture of fixtures) {
  if (!fixture.id || !fixture.description || !fixture.transcript || !fixture.expected) {
    failures.push(`${fixture.id ?? "unknown"} is missing required fixture fields`);
    continue;
  }

  if (fixture.transcript.length < 80) {
    failures.push(`${fixture.id} transcript is too short to be useful`);
  }

  if (!["protected", "needs_follow_up", "high_risk"].includes(fixture.expected.overallStatus)) {
    failures.push(`${fixture.id} has invalid overallStatus ${fixture.expected.overallStatus}`);
  }

  const expectedScorecard = fixture.expected.scorecard ?? {};
  if (Object.keys(expectedScorecard).length === 0) {
    failures.push(`${fixture.id} must assert at least one scorecard item`);
  }

  for (const [id, status] of Object.entries(expectedScorecard)) {
    if (!["covered", "missing", "unclear", "not_applicable"].includes(status)) {
      failures.push(`${fixture.id} has invalid status ${status} for ${id}`);
    }
    if (requiredScorecardIds.has(id) && status === "covered" && !hasAnchorFor(id, fixture.transcript)) {
      failures.push(`${fixture.id} expects ${id} covered, but transcript lacks an obvious anchor`);
    }
  }

  if (fixture.id === "customer-asks-guarantee-rep-says-no") {
    const status = expectedScorecard.guarantee_detected;
    if (status === "covered") {
      failures.push(`${fixture.id} must not treat customer guarantee question as rep guarantee`);
    }
  }

  if (fixture.id === "deposit-without-card-details" && /\b\d{12,19}\b/.test(fixture.transcript)) {
    failures.push(`${fixture.id} should not contain full card numbers`);
  }
}

if (failures.length > 0) {
  console.error("CYA fixture validation failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log(`Validated ${fixtures.length} CYA fixtures.`);

function hasAnchorFor(id, transcript) {
  const value = transcript.toLowerCase();
  const anchors = {
    hourly_rate: ["per hour", "hourly", "rate is", "rate for"],
    minimum_hours: ["minimum"],
    valuation_coverage: ["coverage", "valuation", "60 cents", "sixty cents"],
    deposit_payment: ["deposit", "payment", "card"],
    estimate_vs_guarantee: ["estimate", "guarantee", "guaranteed"],
    guarantee_detected: ["guarantee", "guaranteed"],
    next_action: ["next action", "send", "sign", "confirm", "review"],
  };

  return (anchors[id] ?? []).some((anchor) => value.includes(anchor));
}
