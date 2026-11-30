export const movementLabels = { push: 'Push', pull: 'Pull', core: 'Core', legs: 'Cames' };
export const equipmentLabels = {
  bands: 'Bandes elàstiques',
  'dumbbell-5': 'Manuelles de 5 kg',
  'dumbbell-12': 'Manuelles de 12 kg',
  'pull-up-bar': 'Barra de dominades',
  bench: 'Banc o cadira estable',
};
export const catalogEquipmentLabels = {
  bands: 'Resistance bands',
  'dumbbell-5': '5 kg dumbbells',
  'dumbbell-12': '12 kg dumbbells',
  'pull-up-bar': 'Pull-up bar',
  bench: 'Bench or stable chair',
};
export const energyLevels = {
  low: { label: 'Baixa', work: 20, rounds: 2 },
  medium: { label: 'Mitjana', work: 30, rounds: 3 },
  high: { label: 'Alta', work: 40, rounds: 4 },
};

const timedExercises = {
  plank: { seconds: 60, sides: 1 },
  'side-plank': { seconds: 30, sides: 2 },
};

export function exerciseTarget({ id, movement }) {
  const timed = timedExercises[id];
  if (timed) return `${timed.seconds} segons${timed.sides === 2 ? ' per costat' : ''}`;
  if (id === 'pull-up' || id === 'chin-up' || id === 'slow-push-up') return '5 repeticions';
  return movement === 'core' ? '10 repeticions' : '15 repeticions';
}

export function planWorkout(exercises, { minutes, movements, energy, equipment }) {
  const profile = energyLevels[energy];
  const rest = 60 - profile.work;
  const budget = minutes * 60;
  const groups = movements.map((movement) => exercises.flatMap((exercise) => {
    if (exercise.movement !== movement) return [];
    const available = exercise.equipment.find((option) => equipment.includes(option));
    return !exercise.equipment.length || available ? [{ ...exercise, equipment: available ?? null }] : [];
  }));
  const coreIndex = movements.indexOf('core');
  const core = groups[coreIndex] ?? [];
  // Prefer two repetition-based exercises. If the available core exercises
  // are timed, count their full duration when planning the circuit.
  core.sort((a, b) => Number(Object.hasOwn(timedExercises, a.id)) - Number(Object.hasOwn(timedExercises, b.id)));
  const coreTarget = Math.min(2, core.length);

  function buildCircuit(rounds) {
    const sequence = [];
    let roundSeconds = 0;
    const roundBudget = budget / rounds;

    function addExercise(exercise) {
      if (!exercise) return;
      const timed = timedExercises[exercise.id];
      const seconds = (timed ? timed.seconds * timed.sides : profile.work) + rest;
      if (roundSeconds + seconds > roundBudget) return;
      sequence.push(exercise);
      roundSeconds += seconds;
    }

    for (const group of groups) addExercise(group[0]);
    addExercise(core[1]);
    // Allow a fifth exercise only to keep all four groups and the core pair.
    for (let index = 1; sequence.length < 4 && groups.some((group) => index < group.length); index += 1) {
      for (const [groupIndex, group] of groups.entries()) {
        if (groupIndex !== coreIndex) addExercise(group[index]);
        if (sequence.length === 4) break;
      }
    }
    return { sequence, roundSeconds };
  }

  let plan = { sequence: [], missing: movements, rounds: 0, minutes: 0, work: profile.work, rest };
  let bestCoreCount = 0;
  for (let rounds = profile.rounds; rounds >= 1; rounds -= 1) {
    if (rounds === 1 && plan.rounds) break;
    const { sequence, roundSeconds } = buildCircuit(rounds);
    const missing = movements.filter((movement) => !sequence.some((exercise) => exercise.movement === movement));
    const coreCount = sequence.filter((exercise) => exercise.movement === 'core').length;
    if (missing.length > plan.missing.length ||
        (missing.length === plan.missing.length && coreCount <= bestCoreCount)) continue;
    plan = { ...plan, sequence, missing, rounds, minutes: Math.ceil(rounds * roundSeconds / 60) };
    bestCoreCount = coreCount;
    if (missing.length === 0 && coreCount === coreTarget) break;
  }
  return plan;
}
