function normalizeSkill(skill) {
  return String(skill || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizeSkillList(skills = []) {
  const seen = new Set();
  const normalized = [];

  for (const rawSkill of skills) {
    const cleaned = String(rawSkill || '').trim();
    const key = normalizeSkill(cleaned);
    if (key && !seen.has(key)) {
      seen.add(key);
      normalized.push(cleaned);
    }
  }

  return normalized;
}

/**
 * Computes overlap score strictly as (matchingSkills / candidatePrimarySkills) * 100.
 * Secondary skills are tracked separately as a tie-breaker bonus without altering
 * the primary overlap percentage formula.
 */
function calculateSkillOverlap(candidatePrimarySkills = [], interviewerStacks = [], candidateSecondarySkills = []) {
  const primaryList = normalizeSkillList(candidatePrimarySkills);
  const secondaryList = normalizeSkillList(candidateSecondarySkills);
  const interviewerMap = new Map(
    normalizeSkillList(interviewerStacks).map((skill) => [normalizeSkill(skill), skill])
  );

  const matchingSkills = [];
  const missingSkills = [];

  for (const skill of primaryList) {
    if (interviewerMap.has(normalizeSkill(skill))) {
      matchingSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  const secondaryMatches = secondaryList.filter((skill) =>
    interviewerMap.has(normalizeSkill(skill))
  );

  const denominator = primaryList.length;
  const matchPercentage =
    denominator === 0 ? 0 : Math.round((matchingSkills.length / denominator) * 100);

  return {
    matchingSkills,
    missingSkills,
    secondaryMatches,
    matchedCount: matchingSkills.length,
    totalRequired: denominator,
    matchPercentage,
  };
}

module.exports = {
  normalizeSkill,
  normalizeSkillList,
  calculateSkillOverlap,
};
