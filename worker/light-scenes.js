const presets = [
  { id: 'normal', title: 'Normal', brightness: 100, temperature: 0.18, tone: 'Blanc càlid' },
  { id: 'vespre', title: 'Vespre', brightness: 60, temperature: 0.18, tone: 'Blanc càlid' },
  { id: 'peli', title: 'Peli', brightness: 5, temperature: 0, tone: 'Blanc molt càlid' },
  { id: 'cita', title: 'Cita', brightness: 30, temperature: 0, tone: 'Blanc molt càlid', colorPreset: { hue: 330, saturation: 0.55, tone: 'Rosa magenta' } },
  { id: 'matins', title: 'Matins', brightness: 10, temperature: 0.18, tone: 'Blanc càlid' },
];

function readValues(entry) {
  if (!entry) return {};
  try {
    return JSON.parse(entry.values) ?? {};
  } catch {
    return {};
  }
}

function integerControl(functions, code) {
  for (const candidate of [`${code}_v2`, code]) {
    const entry = functions.find((item) => item?.code === candidate && item.type === 'Integer');
    if (!entry) continue;
    const { min, max, step = 1 } = readValues(entry);
    if ([min, max, step].every(Number.isSafeInteger) && min >= 0 && max > min && step > 0 && step <= max - min) {
      return { code: candidate, min, max, step };
    }
  }
  return null;
}

function integerCommand({ code, min, max, step }, target) {
  const steps = Math.max(0, Math.min(Math.floor((max - min) / step), Math.round((target - min) / step)));
  return { code, value: min + steps * step };
}

export function lightScenes(functions, switchCode) {
  if (!Array.isArray(functions)) return [];
  const mode = functions.find((item) => item?.code === 'work_mode' && item.type === 'Enum');
  const { range } = readValues(mode);
  const modes = Array.isArray(range) ? range : [];
  const brightness = integerControl(functions, 'bright_value');
  const temperature = integerControl(functions, 'temp_value');
  const color = ['colour_data_v2', 'colour_data'].find((code) =>
    functions.some((item) => item?.code === code && String(item.type).toLowerCase() === 'json'));
  const colorMode = ['colour', 'color'].find((candidate) => modes.includes(candidate));
  const canDimWhite = brightness && (!mode || modes.includes('white'));
  const turnOn = { code: switchCode, value: true };

  return presets.flatMap(({ id, title, brightness: level, temperature: warmth, tone, colorPreset }) => {
    if (colorPreset && color && colorMode) {
      const scale = color === 'colour_data_v2' ? 1000 : 255;
      return [{
        id, title, detail: `${colorPreset.tone} · ${level} %`,
        commands: [
          turnOn,
          { code: 'work_mode', value: colorMode },
          { code: color, value: { h: colorPreset.hue, s: Math.round(scale * colorPreset.saturation), v: Math.round(scale * level / 100) } },
        ],
      }];
    }
    if (!canDimWhite) return [];
    return [{
      id, title, detail: temperature ? `${tone} · ${level} %` : `Brillantor · ${level} %`,
      commands: [
        turnOn,
        ...(mode ? [{ code: 'work_mode', value: 'white' }] : []),
        ...(temperature ? [integerCommand(temperature, temperature.min + (temperature.max - temperature.min) * warmth)] : []),
        integerCommand(brightness, brightness.max * level / 100),
      ],
    }];
  });
}
