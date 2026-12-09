export const keys = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
  ['*', ''], ['0', '+'], ['#', ''],
]

export function playKeypadTone(digit: string): void {
  const frequencies: Record<string, [number, number]> = {
    '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
    '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
    '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
    '*': [941, 1209], '0': [941, 1336], '#': [941, 1477],
  }
  if (!frequencies[digit]) return
  const AudioContextClass = window.AudioContext
  if (!AudioContextClass) return
  try {
    const context = new AudioContextClass()
    void context.resume()
    const gain = context.createGain()
    gain.gain.value = 0.08
    gain.connect(context.destination)
    for (const frequency of frequencies[digit]) {
      const oscillator = context.createOscillator()
      oscillator.frequency.value = frequency
      oscillator.connect(gain)
      oscillator.start()
      oscillator.stop(context.currentTime + 0.12)
    }
    window.setTimeout(() => { void context.close() }, 200)
  } catch { /* local feedback must never prevent network DTMF from being sent */ }
}
