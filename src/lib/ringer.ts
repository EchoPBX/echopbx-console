/**
 * A looping two-tone ring made with Web Audio, so there is no sound file to load.
 * A browser that has had no click on the page yet may keep it silent.
 */
export function startRinging(): () => void {
  const AudioContextClass = window.AudioContext
  if (!AudioContextClass) return () => undefined
  let context: AudioContext
  try { context = new AudioContextClass() } catch { return () => undefined }
  const ring = () => {
    void context.resume()
    for (const offset of [0, 0.6]) {
      const gain = context.createGain()
      gain.gain.value = 0.12
      gain.connect(context.destination)
      for (const frequency of [440, 480]) {
        const oscillator = context.createOscillator()
        oscillator.frequency.value = frequency
        oscillator.connect(gain)
        oscillator.start(context.currentTime + offset)
        oscillator.stop(context.currentTime + offset + 0.4)
      }
    }
  }
  ring()
  const timer = window.setInterval(ring, 3000)
  return () => { window.clearInterval(timer); void context.close() }
}
