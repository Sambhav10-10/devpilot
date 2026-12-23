function findingsMatch(knownIssue, finding, lineTolerance) {
  return knownIssue.file === finding.file &&
    knownIssue.category === finding.category &&
    Math.abs(knownIssue.line - finding.line) <= lineTolerance;
}

export function scoreFindings(knownIssues, findings, lineTolerance = 3) {
  const matchedIssueByFinding = new Array(findings.length).fill(-1);

  function assignIssue(issueIndex, visitedFindings) {
    for (let findingIndex = 0; findingIndex < findings.length; findingIndex += 1) {
      if (
        visitedFindings[findingIndex] ||
        !findingsMatch(knownIssues[issueIndex], findings[findingIndex], lineTolerance)
      ) {
        continue;
      }

      visitedFindings[findingIndex] = true;
      if (
        matchedIssueByFinding[findingIndex] === -1 ||
        assignIssue(matchedIssueByFinding[findingIndex], visitedFindings)
      ) {
        matchedIssueByFinding[findingIndex] = issueIndex;
        return true;
      }
    }

    return false;
  }

  let truePositives = 0;
  for (let issueIndex = 0; issueIndex < knownIssues.length; issueIndex += 1) {
    if (assignIssue(issueIndex, new Array(findings.length).fill(false))) {
      truePositives += 1;
    }
  }

  const falsePositives = findings.length - truePositives;
  const falseNegatives = knownIssues.length - truePositives;

  return {
    knownIssueCount: knownIssues.length,
    findingCount: findings.length,
    truePositives,
    falsePositives,
    falseNegatives,
    recall: knownIssues.length === 0 ? null : truePositives / knownIssues.length,
    noiseRate: findings.length === 0 ? 0 : falsePositives / findings.length
  };
}
