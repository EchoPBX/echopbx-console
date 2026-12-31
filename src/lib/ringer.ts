let shared: AudioContext | undefined

function audio(): AudioContext | undefined {
  if (shared) return shared
  try { shared = window.AudioContext ? new window.AudioContext() : undefined } catch { /* no audio output */ }
  return shared
}

/** A browser that has had no click on the page yet keeps Web Audio silent. */
export function soundBlocked(): boolean {
  return audio()?.state === 'suspended'
}

export async function unlockSound(): Promise<void> {
  await audio()?.resume()
}

/** Plays two tones every `every` ms until stopped. Made with Web Audio, so there is no sound file to load. */
function loop(every: number, bursts: number[], length: number, volume: number): () => void {
  const context = audio()
  if (!context) return () => undefined
  let nodes: OscillatorNode[] = []
  const play = () => {
    void context.resume()
    nodes = []
    for (const offset of bursts) {
      const gain = context.createGain()
      gain.gain.value = volume
      gain.connect(context.destination)
      for (const frequency of [440, 480]) {
        const oscillator = context.createOscillator()
        oscillator.frequency.value = frequency
        oscillator.connect(gain)
        oscillator.start(context.currentTime + offset)
        oscillator.stop(context.currentTime + offset + length)
        nodes.push(oscillator)
      }
    }
  }
  play()
  const timer = window.setInterval(play, every)
  return () => {
    window.clearInterval(timer)
    nodes.forEach(node => { try { node.stop() } catch { /* already stopped */ } })
  }
}

/** An incoming call. */
export const startRinging = () => loop(3000, [0, 0.6], 0.4, 0.12)
/** The other end of a placed call is ringing. */
export const startRingback = () => loop(5000, [0], 1.5, 0.05)
