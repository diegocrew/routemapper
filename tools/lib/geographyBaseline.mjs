/** A leg may drift this much, from resampling or map updates, before it counts as worse. */
const TOLERANCE_KM = 5;

/**
 * Compares the audit's findings with the reviewed list of accepted ones, leg by
 * leg: a total would let one repaired leg hide a newly broken one.
 *
 * Both arguments map a medium ("sea", "rail", "truck") to `{ "from>to": km }`.
 */
export function compareToBaseline(found, baseline) {
  const problems = [];
  const resolved = [];
  for (const [medium, legs] of Object.entries(found)) {
    const accepted = baseline[medium] ?? {};
    for (const [leg, km] of Object.entries(legs)) {
      if (accepted[leg] === undefined) problems.push(`new: ${medium} ${leg} crosses ${km} km of the wrong medium`);
      else if (km > accepted[leg] + TOLERANCE_KM) problems.push(`worse: ${medium} ${leg} went from ${accepted[leg]} to ${km} km`);
    }
    for (const leg of Object.keys(accepted)) if (legs[leg] === undefined) resolved.push(`${medium} ${leg}`);
  }
  return { problems, resolved };
}
